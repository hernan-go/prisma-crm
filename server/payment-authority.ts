import { z } from 'zod';
import { query, type Connection } from './db.js';
import { AppError } from './errors.js';
import { authenticateLockedIdentity } from './identity.js';

export interface PaymentAuthority {
  kind: 'identity' | 'legacy';
  owner: string;
  session: string;
}
export async function authorizePayment(db: Connection, actor: PaymentAuthority | undefined) {
  if (!actor) throw new AppError(403, 'Acceso no disponible.');
  if (actor.kind === 'identity' && z.uuid().safeParse(actor.owner).success) {
    const user = await authenticateLockedIdentity(db, actor.session, actor.owner, 'crm', {
      requireInstitution: true,
    });
    if (user?.id !== actor.owner) throw new AppError(403, 'Acceso no disponible.');
  } else if (actor.kind === 'legacy' && actor.owner === 'shared-admin') {
    const rows = await query<{ expires_at: number }>(
      'SELECT expires_at FROM admin_sessions WHERE token_hash=? FOR UPDATE',
      [actor.session],
      db,
    );
    if (!rows[0] || Number(rows[0].expires_at) <= Date.now())
      throw new AppError(401, 'Sesión no disponible.');
  } else throw new AppError(403, 'Acceso no disponible.');
  return actor;
}
