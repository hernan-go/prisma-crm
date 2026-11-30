import { z } from 'zod';
import type { Request } from 'express';
import { query, execute, type Connection } from './db.js';
import { AppError } from './errors.js';
import { authorizePayment, type PaymentAuthority } from './payment-authority.js';
import { receiptSchema } from './receipt-authority.js';
import { previousReceiptOperation, recordReceiptOperation } from './payment-receipts.js';

export interface ReceiptFinancialContext {
  authority: PaymentAuthority;
  operationId?: string;
  reason?: string;
}
export function receiptRequestContext(
  req: Request,
  authority: PaymentAuthority,
): ReceiptFinancialContext {
  return {
    authority,
    operationId: req.get('Idempotency-Key'),
    reason: req.get('X-Correction-Reason'),
  };
}
type Change = {
  kind: 'payment-update' | 'payment-delete' | 'membership-delete';
  id: number;
  input: unknown;
};
function activeReceiptConflict(receipts: { number: string }[]) {
  return new AppError(409, 'Anulá el recibo vigente antes de corregir o borrar el movimiento.', {
    receiptNumbers: receipts.map((receipt) => receipt.number),
  });
}
export async function receiptFinancialChange<T>(
  db: Connection,
  change: Change,
  context: ReceiptFinancialContext | undefined,
  mutate: () => Promise<T>,
): Promise<T> {
  if (!(await receiptSchema(db, false))) return mutate();
  const matches = await query<{ number: string; status: string }>(
    `SELECT CAST(number AS CHAR) number,status FROM payment_receipts WHERE ${change.kind === 'membership-delete' ? 'account_id IN (SELECT a.id FROM monthly_accounts a JOIN period_memberships m ON m.person_id=a.person_id AND m.period_id=a.period_id WHERE m.id=?)' : 'payment_id=?'} FOR UPDATE`,
    [change.id],
    db,
  );
  const [prior] = context?.operationId
    ? await query<{ operation_id: string }>(
        'SELECT operation_id FROM payment_receipt_operations WHERE operation_id IN (?,?) LIMIT 1',
        [context.operationId, context.operationId.toLowerCase()],
        db,
      )
    : [];
  if (!matches.length && !prior && !context?.operationId) return mutate();
  const authority = await authorizePayment(db, context?.authority);
  const actor = authority.owner;
  const active = matches.some((row) => row.status === 'active');
  if (!active && !context?.operationId && !context?.reason)
    throw new AppError(409, 'Ingresá el motivo de la corrección.', {
      code: 'RECEIPT_CORRECTION_REQUIRED',
    });
  if (active && !prior) throw activeReceiptConflict(matches);
  const operationId = z.string().uuid().parse(context?.operationId);
  const reason = z.string().trim().min(1).max(2000).parse(context?.reason);
  const request = { ...change, reason };
  const previous = await previousReceiptOperation<T>(db, operationId, actor, request);
  if (previous !== undefined) return previous;
  if (active) throw activeReceiptConflict(matches);
  const before =
    change.kind === 'membership-delete'
      ? await query(
          'SELECT a.id,a.person_id,a.period_id,a.amount_due FROM monthly_accounts a JOIN period_memberships m ON m.person_id=a.person_id AND m.period_id=a.period_id WHERE m.id=? FOR UPDATE',
          [change.id],
          db,
        )
      : await query(
          'SELECT p.id,p.account_id,p.date,p.amount,p.method,p.recipient,m.person_id,m.period_id FROM payments p JOIN monthly_accounts m ON m.id=p.account_id WHERE p.id=? FOR UPDATE',
          [change.id],
          db,
        );
  if (change.kind !== 'payment-update')
    for (const row of matches)
      await execute(
        `UPDATE payment_receipts SET ${change.kind === 'membership-delete' ? 'account_id' : 'payment_id'}=NULL WHERE number=?`,
        [row.number],
        db,
      );
  const result = await mutate();
  await recordReceiptOperation(db, operationId, actor, request, result, {
    reason,
    authorityKind: authority.kind,
    kind: change.kind,
    originalId: change.id,
    receiptNumbers: matches.map((r) => r.number),
    before,
  });
  return result;
}
