import type { PaymentAuthority } from './payment-authority.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { hashPassword, verifyPassword } from './auth.js';
import { execute, query, type Connection } from './db.js';
import { AppError } from './errors.js';
import { facilitatorEmail } from './facilitator-policy.js';
import {
  atomic,
  audit,
  denied,
  issue,
  mutationOperation,
  privileged,
  reinforced,
  profile,
  session,
  time,
} from './facilitator-store.js';

const password = z.string().min(12).max(128);
const id = z.uuid();
const positive = z.number().int().positive();
const loginSchema = z.strictObject({ email: facilitatorEmail, password });
const command = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('create'),
    operation: id,
    user: id.nullable(),
    name: z.string().trim().min(1).max(200),
    instructor: positive,
    email: facilitatorEmail,
    password,
  }),
  z.strictObject({ kind: z.literal('reset'), operation: id, user: id, password }),
  z.strictObject({ kind: z.literal('suspend'), operation: id, user: id, enabled: z.boolean() }),
  z.strictObject({
    kind: z.literal('assign'),
    operation: id,
    user: id,
    activity: positive,
    enabled: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('revoke'), operation: id, user: id, session: id }),
  z.strictObject({ kind: z.literal('revokeDelegation'), operation: id, user: id, delegation: id }),
]);
let active = 0;
async function bounded<T>(work: () => Promise<T>) {
  if (active >= 2) throw new AppError(429, 'Esperá un momento y volvé a intentar.');
  active++;
  try {
    return await work();
  } finally {
    active--;
  }
}
const unavailable = () => new AppError(401, 'Correo o contraseña incorrectos.');
export async function login(raw: unknown, previous: string) {
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) throw unavailable();
  const [candidate] = await query<{
    user_id: string;
    password_hash: string;
    credential_revision: number;
  }>('SELECT user_id,password_hash,credential_revision FROM facilitator_profiles WHERE email=?', [
    parsed.data.email,
  ]);
  const dummy = 'scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(128);
  const valid = await bounded(() =>
    verifyPassword(parsed.data.password, candidate?.password_hash ?? dummy),
  );
  if (!valid || !candidate) throw unavailable();
  return atomic(async (db) => {
    const p = await profile(db, candidate.user_id).catch((error: unknown) => {
      if (error instanceof AppError && error.status === 403) throw unavailable();
      throw error;
    });
    if (p.suspended || p.credential_revision !== candidate.credential_revision) throw unavailable();
    return issue(db, candidate.user_id, 'personal', p.credential_revision, previous);
  });
}
async function revokeAll(db: Connection, user: string) {
  await execute(
    "UPDATE facilitator_sessions SET revoked_at=? WHERE user_id=? AND kind='personal' AND revoked_at IS NULL",
    [await time(db), user],
    db,
  );
}
async function replace(db: Connection, user: string, hash: string) {
  await execute(
    'UPDATE facilitator_profiles SET password_hash=?,credential_revision=credential_revision+1 WHERE user_id=?',
    [hash, user],
    db,
  );
  await revokeAll(db, user);
}
export async function changePassword(token: string, raw: unknown) {
  const input = z.strictObject({ current: password, password, operation: id }).parse(raw);
  const snapshot = await atomic(async (db) => {
    const actor = await session(db, token, 'personal');
    const [row] = await query<{ password_hash: string }>(
      'SELECT password_hash FROM facilitator_profiles WHERE user_id=?',
      [actor.user_id],
      db,
    );
    return { actor, hash: row.password_hash };
  });
  const hash = await bounded(async () => {
    if (!(await verifyPassword(input.current, snapshot.hash))) throw denied();
    return hashPassword(input.password);
  });
  return atomic(async (db) => {
    const actor = await session(db, token, 'personal');
    if (actor.revision !== snapshot.actor.revision) throw denied();
    await replace(db, actor.user_id, hash);
    await audit(
      db,
      actor.user_id,
      'password.change',
      actor.user_id,
      null,
      null,
      mutationOperation(actor.user_id, 'personal', input.operation),
    );
  });
}
export async function administer(
  token: string,
  raw: unknown,
  proof: string,
  crm: PaymentAuthority,
) {
  const input = command.parse(raw);
  await atomic((db) => reinforced(db, token, proof, crm));
  const hash = 'password' in input ? await bounded(() => hashPassword(input.password)) : undefined;
  return atomic(async (db) => {
    const actor = await privileged(db, await reinforced(db, token, proof, crm));
    const user = input.user ?? randomUUID();
    if (input.kind === 'create') {
      if (!input.user) {
        await execute(
          "INSERT INTO identity_users(id,display_name,status) VALUES (?,?,'enabled')",
          [user, input.name],
          db,
        );
        await execute(
          "INSERT INTO identity_user_roles(user_id,role) VALUES (?,'facilitator')",
          [user],
          db,
        );
      } else if (
        !(
          await query(
            "SELECT id FROM identity_users WHERE id=? AND status='enabled' FOR UPDATE",
            [user],
            db,
          )
        ).length
      )
        throw denied();
      if (
        !(
          await query(
            "SELECT role FROM identity_user_roles WHERE user_id=? AND role='facilitator' FOR UPDATE",
            [user],
            db,
          )
        ).length
      )
        throw denied();
      if (
        !(
          await query(
            'SELECT id FROM instructors WHERE id=? AND active=1 FOR UPDATE',
            [input.instructor],
            db,
          )
        ).length
      )
        throw denied();
      const [link] = await query<{ user_id: string; instructor_id: number }>(
        'SELECT user_id,instructor_id FROM identity_instructor_links WHERE user_id=? OR instructor_id=? FOR UPDATE',
        [user, input.instructor],
        db,
      );
      if (link && (link.user_id !== user || link.instructor_id !== input.instructor))
        throw denied();
      await execute(
        'INSERT INTO facilitator_profiles(user_id,instructor_id,email,password_hash) VALUES (?,?,?,?)',
        [user, input.instructor, input.email, hash],
        db,
      );
    } else {
      if (
        !(
          await query(
            'SELECT user_id FROM facilitator_profiles WHERE user_id=? FOR UPDATE',
            [user],
            db,
          )
        ).length
      )
        throw denied();
      switch (input.kind) {
        case 'revokeDelegation': {
          const [row] = await query<{ activity_id: number }>(
            'SELECT activity_id FROM facilitator_delegations WHERE id=? AND user_id=? AND revoked_at IS NULL FOR UPDATE',
            [input.delegation, user],
            db,
          );
          if (!row) throw denied();
          await execute(
            'UPDATE facilitator_delegations SET revoked_at=? WHERE id=?',
            [await time(db), input.delegation],
            db,
          );
          await audit(
            db,
            actor.user_id,
            'profile.delegation.revoke',
            user,
            row.activity_id,
            input.delegation,
            mutationOperation(actor.user_id, 'admin', input.operation),
          );
          return { user };
        }
        case 'reset':
          if (!hash) throw denied();
          await replace(db, user, hash);
          break;
        case 'suspend':
          await execute(
            'UPDATE facilitator_profiles SET suspended=?,credential_revision=credential_revision+1 WHERE user_id=?',
            [input.enabled, user],
            db,
          );
          if (input.enabled) await revokeAll(db, user);
          break;
        case 'assign':
          if (input.enabled) {
            await profile(db, user);
            const [activity] = await query(
              'SELECT id FROM activities WHERE id=? AND active=1 FOR UPDATE',
              [input.activity],
              db,
            );
            if (!activity) throw denied();
          }
          await execute(
            'INSERT INTO facilitator_assignments(user_id,activity_id,enabled) VALUES (?,?,?) ON DUPLICATE KEY UPDATE revision=revision+1,enabled=?',
            [user, input.activity, input.enabled, input.enabled],
            db,
          );
          break;
        case 'revoke': {
          const result = await execute(
            "UPDATE facilitator_sessions SET revoked_at=? WHERE id=? AND user_id=? AND kind='personal' AND revoked_at IS NULL",
            [await time(db), input.session, user],
            db,
          );
          if (result.affectedRows !== 1) throw denied();
          break;
        }
      }
    }
    const event = 'enabled' in input ? input.kind + '.' + String(input.enabled) : input.kind;
    await audit(
      db,
      actor.user_id,
      'profile.' + event,
      user,
      input.kind === 'assign' ? input.activity : null,
      null,
      mutationOperation(actor.user_id, 'admin', input.operation),
    );
    return { user };
  });
}
