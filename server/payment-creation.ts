import { createHash } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { z } from 'zod';
import type { Request } from 'express';
import type { PaymentInput } from '../shared/domain.js';
import { peopleTransaction, query, execute, type Connection } from './db.js';
import { AppError } from './errors.js';
import { authenticateLockedIdentity } from './identity.js';
import { paymentInDB } from './services.js';
import { inspectPaymentSchema } from './payment-schema.js';

export interface PaymentAuthority {
  kind: 'identity' | 'legacy';
  owner: string;
  session: string;
}
export function paymentKey(req: Request) {
  const values = req.headersDistinct['idempotency-key'];
  const key = z.uuid().safeParse(values?.[0]);
  if (values?.length !== 1 || !key.success)
    throw new AppError(400, 'Se requiere una clave de operación válida.', {
      code: 'INVALID_PAYMENT_KEY',
    });
  return key.data.toLowerCase();
}
export function paymentHashV1(p: PaymentInput) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'payment-create',
        1,
        p.person_id,
        p.period_id,
        p.date,
        new Decimal(p.amount).toFixed(2),
        p.method,
        p.recipient,
        p.notes,
      ]),
    )
    .digest('hex');
}
async function authorize(db: Connection, actor: PaymentAuthority) {
  if (!actor) throw new AppError(403, 'Acceso no disponible.');
  if (actor.kind === 'identity') {
    const user = await authenticateLockedIdentity(db, actor.session, actor.owner, 'crm', {
      requireInstitution: true,
    });
    if (user?.id !== actor.owner) throw new AppError(403, 'Acceso no disponible.');
  } else {
    const rows = await query<{ expires_at: number }>(
      'SELECT expires_at FROM admin_sessions WHERE token_hash=? FOR UPDATE',
      [actor.session],
      db,
    );
    if (!rows[0] || Number(rows[0].expires_at) <= Date.now())
      throw new AppError(401, 'Sesión no disponible.');
  }
}
interface Stored {
  owner_kind: string;
  owner_ref: string;
  status: 'confirmed' | 'cancelled';
  canonical_version: number | null;
  request_hash: string | null;
  original_payment_id: number | null;
}
export async function paymentCreation(
  actor: PaymentAuthority,
  key: string,
  body?: PaymentInput,
  cancel = false,
) {
  return peopleTransaction(async (db) => {
    await authorize(db, actor);
    await inspectPaymentSchema(db, 'registered');
    const [prior] = await query<Stored>(
      'SELECT owner_kind,owner_ref,status,canonical_version,request_hash,original_payment_id FROM payment_creation_operations WHERE operation_id=? FOR UPDATE',
      [key],
      db,
    );
    const owns = prior?.owner_kind === actor.kind && prior.owner_ref === actor.owner;

    if (prior) {
      if (!owns && !body && !cancel) return undefined;
      if (!owns)
        throw new AppError(409, 'Conflicto de operación.', { code: 'PAYMENT_OPERATION_CONFLICT' });
      if (prior.status === 'cancelled') {
        if (body)
          throw new AppError(409, 'El intento fue cancelado.', {
            code: 'PAYMENT_OPERATION_CANCELLED',
          });
        return { status: 'cancelled' as const, created: false };
      }
      if (!body)
        return { status: 'confirmed' as const, id: prior.original_payment_id!, created: false };
      if (prior.canonical_version !== 1)
        throw new AppError(503, 'Versión de operación no disponible.');
      if (prior.request_hash !== paymentHashV1(body))
        throw new AppError(409, 'La clave ya corresponde a otro contenido.', {
          code: 'IDEMPOTENCY_KEY_REUSED',
        });
      return { status: 'confirmed' as const, id: prior.original_payment_id!, created: false };
    }
    if (cancel) {
      await execute(
        "INSERT INTO payment_creation_operations(operation_id,owner_kind,owner_ref,status) VALUES (?,?,?,'cancelled')",
        [key, actor.kind, actor.owner],
        db,
      );
      return { status: 'cancelled' as const, created: true };
    }
    if (!body) return undefined;
    const result = await paymentInDB(body, db).catch((error: unknown) => {
      if (error instanceof AppError && [404, 409, 422].includes(error.status))
        throw new AppError(error.status, error.message, { code: 'PAYMENT_REJECTED' });
      throw error;
    });
    await execute(
      "INSERT INTO payment_creation_operations(operation_id,owner_kind,owner_ref,status,canonical_version,request_hash,original_payment_id) VALUES (?,?,?,'confirmed',1,?,?)",
      [key, actor.kind, actor.owner, paymentHashV1(body), result.id],
      db,
    );
    return { status: 'confirmed' as const, id: result.id, created: true };
  });
}
