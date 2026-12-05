import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { execute, query, type Connection } from './db.js';
import {
  atomic,
  audit,
  denied,
  owner,
  mutationOperation,
  privileged,
  reinforced,
  profile,
  session,
  time,
} from './facilitator-store.js';
import { delegatedWindow } from './facilitator-policy.js';

const activity = z.number().int().positive();
export const delegationCommand = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('start'), user: z.uuid(), activity, operation: z.uuid() }),
  z.strictObject({ kind: z.literal('renew'), id: z.uuid(), operation: z.uuid() }),
  z.strictObject({ kind: z.literal('exit'), id: z.uuid(), operation: z.uuid() }),
]);
async function assignment(db: Connection, user: string, id: number) {
  await profile(db, user);
  const [grant] = await query<{ revision: number }>(
    'SELECT f.revision FROM facilitator_assignments f JOIN activities a ON a.id=f.activity_id AND a.active=1 WHERE f.user_id=? AND f.activity_id=? AND f.enabled=1 FOR UPDATE',
    [user, id],
    db,
  );
  if (!grant) throw denied();
  return grant.revision;
}
async function delegate(db: Connection, token: string) {
  const actor = await session(db, token, 'owner');
  if (
    actor.crm_binding ||
    !(await owner(db, actor.user_id)).can_delegate ||
    actor.verified_at === null
  )
    throw denied();
  return actor;
}
async function current(db: Connection, token: string, id: string) {
  const actor = await delegate(db, token);
  const [row] = await query<{
    user_id: string;
    activity_id: number;
    assignment_revision: number;
    expires_at: number;
  }>(
    'SELECT user_id,activity_id,assignment_revision,expires_at FROM facilitator_delegations WHERE id=? AND session_id=? AND revoked_at IS NULL FOR UPDATE',
    [id, actor.id],
    db,
  );
  if (
    !row ||
    (await assignment(db, row.user_id, row.activity_id)) !== row.assignment_revision ||
    (await time(db)) >= row.expires_at
  )
    throw denied();
  return { actor, row };
}
export function changeDelegation(token: string, raw: unknown, proof = '') {
  const command = delegationCommand.parse(raw);
  return atomic(async (db) => {
    if (command.kind === 'start') {
      await privileged(db, await reinforced(db, token, proof));
      const actor = await delegate(db, token);
      const revision = await assignment(db, command.user, command.activity);
      const window = delegatedWindow(
        await time(db),
        Number(actor.verified_at),
        Number(actor.expires_at),
      );
      if (!window) throw denied();
      const id = randomUUID();
      await execute(
        'INSERT INTO facilitator_delegations(id,session_id,user_id,activity_id,assignment_revision,expires_at) VALUES (?,?,?,?,?,?)',
        [id, actor.id, command.user, command.activity, revision, window.expiresAt],
        db,
      );
      await audit(
        db,
        actor.user_id,
        'delegation.start',
        command.user,
        command.activity,
        id,
        mutationOperation(actor.user_id, 'delegation', command.operation),
      );
      return { id, ...window };
    }
    const { actor, row } = await current(db, token, command.id);
    const now = await time(db);
    const window = delegatedWindow(now, Number(actor.verified_at), Number(actor.expires_at));
    if (!window || now >= row.expires_at) throw denied();
    if (command.kind === 'exit')
      await execute(
        'UPDATE facilitator_delegations SET revoked_at=? WHERE id=?',
        [now, command.id],
        db,
      );
    else
      await execute(
        'UPDATE facilitator_delegations SET expires_at=? WHERE id=?',
        [window.expiresAt, command.id],
        db,
      );
    await audit(
      db,
      actor.user_id,
      'delegation.' + command.kind,
      row.user_id,
      row.activity_id,
      command.id,
      mutationOperation(actor.user_id, 'delegation', command.operation),
    );
    return command.kind === 'exit' ? { closed: true } : { id: command.id, ...window };
  });
}

type Scope = {
  actor: string;
  effective: string;
  activity: number;
  delegation: string | null;
  expiresAt: number;
};
// Protected operations must use the supplied transaction for their writes and audit.
export function withActivity<T>(
  token: string,
  id: string | null,
  activityId: number,
  work: (db: Connection, scope: Scope) => Promise<T>,
  proof = '',
) {
  return atomic(async (db) => {
    if (id) {
      const { actor, row } = await current(db, token, id);
      if (row.activity_id !== activityId) throw denied();
      return work(db, {
        actor: actor.user_id,
        effective: row.user_id,
        activity: activityId,
        delegation: id,
        expiresAt: Number(row.expires_at),
      });
    }
    const actor = proof
      ? await privileged(db, await reinforced(db, token, proof))
      : await session(db, token, 'personal');
    if (proof && (await profile(db, actor.user_id)).suspended) throw denied();
    await assignment(db, actor.user_id, activityId);
    return work(db, {
      actor: actor.user_id,
      effective: actor.user_id,
      activity: activityId,
      delegation: null,
      expiresAt: proof
        ? Math.min(Number(actor.expires_at), Number(actor.verified_at) + 3600000)
        : Number(actor.expires_at),
    });
  });
}
