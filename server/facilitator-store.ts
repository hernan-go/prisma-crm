import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execute, query, transaction, type Connection } from './db.js';
import { authorizePayment, type PaymentAuthority } from './payment-authority.js';
import { AppError } from './errors.js';

export const denied = () => new AppError(403, 'Acceso no autorizado.');
export const secret = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest();

// Only short-lived bearer material is origin-bound. Tickets and operation IDs
// retain their institutional namespace across deployments.
export const facilitatorContext = new AsyncLocalStorage<{ origin: string; revision: string }>();
export function bearerDigest(value: string) {
  const context = facilitatorContext.getStore();
  return digest(
    context ? JSON.stringify(['facilitator', context.origin, context.revision, value]) : value,
  );
}

type MutationScope = 'admin' | 'personal' | 'delegation' | 'key';

// A cancellation can reserve only the operation namespace of the authenticated actor.
export function mutationOperation(actor: string, scope: MutationScope, reference: string) {
  const id = digest(JSON.stringify([actor.toLowerCase(), scope, reference.toLowerCase()]));
  id[6] = (id[6] & 0x0f) | 0x80;
  id[8] = (id[8] & 0x3f) | 0x80;
  const hex = id.subarray(0, 16).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

export async function time(db: Connection) {
  const [row] = await query<{ now: number }>(
    'SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) AS now',
    [],
    db,
  );
  return Number(row.now);
}

// All authority transitions take the institution lock before reading mutable state.
export function atomic<T>(work: (db: Connection) => Promise<T>, requireOpen = true) {
  return transaction(async (db) => {
    const [institution] = await query<{ initialized: number }>(
      'SELECT initialized FROM identity_institution WHERE id=1 FOR UPDATE',
      [],
      db,
    );
    if (!institution?.initialized) throw denied();
    const context = facilitatorContext.getStore();
    if (requireOpen || context) {
      const [state] = await query<{ enabled: number; revision: string }>(
        'SELECT enabled,CAST(revision AS CHAR) revision FROM portal_access_state WHERE id=1 FOR UPDATE',
        [],
        db,
      );
      if (
        !state ||
        (requireOpen && !state.enabled) ||
        (context && context.revision !== state.revision)
      )
        throw new AppError(503, 'Portal no disponible.');
    }
    return work(db);
  });
}

export async function audit(
  db: Connection,
  actor: string,
  event: string,
  effective = actor,
  activity: number | null = null,
  delegation: string | null = null,
  operation: string = randomUUID(),
  supervision?: { evidence: string },
) {
  await execute(
    'INSERT INTO facilitator_events(operation_id,actor_id,effective_id,activity_id,delegation_id,event,authority_method,evidence_id) VALUES (?,?,?,?,?,?,?,?)',
    [
      operation,
      actor,
      effective,
      activity,
      delegation,
      event,
      supervision ? 'human_confirmation' : null,
      supervision?.evidence ?? null,
    ],
    db,
  );
}

export async function owner(db: Connection, user: string) {
  const [row] = await query<{ revision: number; can_delegate: number }>(
    `SELECT o.revision,o.can_delegate FROM facilitator_owners o
     JOIN identity_users u ON u.id=o.user_id AND u.status='enabled'
     JOIN identity_user_roles r ON r.user_id=u.id AND r.role='admin'
     JOIN identity_institution i ON i.id=1 AND i.initialized=1 AND u.id IN (i.admin_one,i.admin_two)
     WHERE o.user_id=? FOR UPDATE`,
    [user],
    db,
  );
  if (!row) throw denied();
  return row;
}

export type Session = {
  id: string;
  user_id: string;
  kind: 'personal' | 'owner';
  revision: number;
  verified_at: number | null;
  expires_at: number;
  crm_binding: Buffer | null;
  authority_proof: Buffer | null;
};
export async function session(db: Connection, token: string, kind: Session['kind']) {
  const [s] = await query<Session>(
    'SELECT id,user_id,kind,revision,verified_at,expires_at,crm_binding,authority_proof FROM facilitator_sessions WHERE digest=? AND kind=? AND emergency_epoch=(SELECT emergency_epoch FROM portal_access_state WHERE id=1 FOR UPDATE) AND revoked_at IS NULL FOR UPDATE',
    [bearerDigest(token), kind],
    db,
  );
  if (!s) throw denied();
  if (kind === 'owner') {
    const authority = await owner(db, s.user_id);
    if (authority.revision !== s.revision) throw denied();
  } else {
    const p = await profile(db, s.user_id);
    if (p.suspended || p.credential_revision !== s.revision) throw denied();
  }
  const now = await time(db);
  if (
    now >= s.expires_at ||
    (kind === 'owner' && (s.verified_at === null || now >= Number(s.verified_at) + 3600000))
  )
    throw denied();
  return s;
}

export async function crmBinding(db: Connection, crm: PaymentAuthority, user: string) {
  await authorizePayment(db, crm);
  if (crm.kind === 'identity' && crm.owner !== user) throw denied();
  return digest(JSON.stringify([crm.kind, crm.owner, crm.session]));
}

export async function reinforced(
  db: Connection,
  token: string,
  proof: string,
  crm?: PaymentAuthority,
) {
  const actor = await session(db, token, 'owner');
  if (!proof || !actor.authority_proof?.equals(bearerDigest(proof))) throw denied();
  if (crm) {
    if (!actor.crm_binding?.equals(await crmBinding(db, crm, actor.user_id))) throw denied();
  } else if (actor.crm_binding) throw denied();
  return actor;
}

export async function privileged<T extends Pick<Session, 'id'>>(db: Connection, actor: T) {
  const live = await query(
    'SELECT d.id FROM facilitator_delegations d JOIN facilitator_assignments a ON a.user_id=d.user_id AND a.activity_id=d.activity_id AND a.enabled=1 AND a.revision=d.assignment_revision WHERE d.session_id=? AND d.revoked_at IS NULL AND d.expires_at>? FOR UPDATE',
    [actor.id, await time(db)],
    db,
  );
  if (live.length) throw denied();
  return actor;
}

export async function issue(
  db: Connection,
  user: string,
  kind: Session['kind'],
  revision: number,
  previous: string,
) {
  const now = await time(db);
  const token = secret();
  await execute(
    'UPDATE facilitator_sessions SET revoked_at=? WHERE digest=? AND kind=? AND revoked_at IS NULL',
    [now, bearerDigest(previous), kind],
    db,
  );
  await execute(
    'INSERT INTO facilitator_sessions(digest,id,user_id,kind,revision,verified_at,expires_at,emergency_epoch) VALUES (?,?,?,?,?,?,?,(SELECT emergency_epoch FROM portal_access_state WHERE id=1))',
    [
      bearerDigest(token),
      randomUUID(),
      user,
      kind,
      revision,
      kind === 'owner' ? now : null,
      now + 8 * 3600000,
    ],
    db,
  );
  await audit(db, user, kind + '.login');
  return token;
}

export async function profile(db: Connection, user: string) {
  const [row] = await query<{ credential_revision: number; suspended: number }>(
    `SELECT p.credential_revision,p.suspended FROM facilitator_profiles p
     JOIN identity_users u ON u.id=p.user_id AND u.status='enabled'
     JOIN identity_user_roles r ON r.user_id=u.id AND r.role='facilitator'
     JOIN instructors i ON i.id=p.instructor_id AND i.active=1
     WHERE p.user_id=? FOR UPDATE`,
    [user],
    db,
  );
  if (!row) throw denied();
  return row;
}

export async function logout(token: string, kind: Session['kind'], browser = '') {
  return atomic(async (db) => {
    if (kind === 'owner' && browser) {
      const now = await time(db);
      await execute(
        'UPDATE facilitator_challenges SET consumed_at=? WHERE binding=? AND consumed_at IS NULL',
        [now, bearerDigest(browser)],
        db,
      );
      await execute(
        'UPDATE facilitator_sessions SET revoked_at=? WHERE browser_binding=? AND digest<>? AND revoked_at IS NULL',
        [now, bearerDigest(browser), bearerDigest(token)],
        db,
      );
    }
    const [s] = await query<{ user_id: string }>(
      'SELECT user_id FROM facilitator_sessions WHERE digest=? AND kind=? AND revoked_at IS NULL FOR UPDATE',
      [bearerDigest(token), kind],
      db,
    );
    if (!s) return;
    await execute(
      'UPDATE facilitator_sessions SET revoked_at=? WHERE digest=?',
      [await time(db), bearerDigest(token)],
      db,
    );
    await audit(db, s.user_id, kind + '.logout');
  }, false);
}
