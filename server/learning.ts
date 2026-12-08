import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { learningBatch, learningContent, learningId, learningRequest } from '../shared/learning.js';
import { execute, query, type Connection } from './db.js';
import { AppError } from './errors.js';
import { withActivity } from './facilitator-access.js';
import {
  bearerDigest,
  atomic,
  audit,
  denied,
  digest,
  privileged,
  reinforced,
  time,
} from './facilitator-store.js';
import type { PaymentAuthority } from './payment-authority.js';

export type LearningAuthority =
  | { kind: 'facilitator'; token: string; delegation: string | null; proof?: string }
  | { kind: 'admin'; token: string; proof: string; crm: PaymentAuthority };
type Scope = {
  actor: string;
  effective: string;
  activity: number;
  delegation: string | null;
  expiresAt: number;
};
type ClassRow = {
  id: string;
  activity_id: number;
  number: number;
  revision: number;
  draft: unknown;
  version_count: number;
  published_version: number | null;
  deleted: number;
  blocked: number;
};
type Mutation = z.infer<typeof learningRequest>['mutation'];
type Result = {
  id: string;
  activity: number;
  number: number;
  revision: number;
  version: number;
  publishedVersion: number | null;
  deleted: boolean;
  blocked: boolean;
  changed: boolean;
};
const conflict = () => new AppError(409, 'El contenido cambió. Volvé a consultar su revisión.');
const decode = (value: unknown): unknown => (typeof value === 'string' ? JSON.parse(value) : value);
const contentOf = (value: unknown) => learningContent.parse(decode(value));
const encode = (value: unknown) => JSON.stringify(value);

export function authorized<T>(
  authority: LearningAuthority,
  activity: number,
  work: (db: Connection, scope: Scope) => Promise<T>,
) {
  if (authority.kind === 'facilitator')
    return withActivity(
      authority.token,
      authority.delegation,
      activity,
      async (db, scope) => {
        const result = await work(db, scope);
        if ((await time(db)) >= scope.expiresAt) throw denied();
        return result;
      },
      authority.proof,
    );
  // Closed-portal maintenance retains policy revision binding, session revocation,
  // emergency epoch, individual WebAuthn and current CRM session checks.
  return atomic(async (db) => {
    const actor = await privileged(
      db,
      await reinforced(db, authority.token, authority.proof, authority.crm),
    );
    const outcome = await work(db, {
      actor: actor.user_id,
      effective: actor.user_id,
      activity,
      delegation: null,
      expiresAt: Math.min(Number(actor.expires_at), Number(actor.verified_at) + 3600000),
    });
    // Locks prevent concurrent revocation, but time advances during the work.
    await reinforced(db, authority.token, authority.proof, authority.crm);
    if ((await time(db)) >= Math.min(Number(actor.expires_at), Number(actor.verified_at) + 3600000))
      throw denied();
    return outcome;
  }, false);
}
function context(authority: LearningAuthority, scope: Scope) {
  return digest(
    encode([
      authority.kind,
      digest(authority.token).toString('hex'),
      scope.actor,
      scope.effective,
      scope.delegation,
    ]),
  );
}
async function classRow(db: Connection, activity: number, id: string) {
  const [row] = await query<ClassRow>(
    'SELECT * FROM learning_classes WHERE id=? AND activity_id=? FOR UPDATE',
    [id, activity],
    db,
  );
  if (!row) throw denied();
  return row;
}
async function snapshot(db: Connection, row: ClassRow) {
  const content = contentOf(row.draft);
  const [last] = await query<{ content: unknown }>(
    'SELECT content FROM learning_versions WHERE class_id=? AND version=?',
    [row.id, row.version_count],
    db,
  );
  if (last && encode(contentOf(last.content)) === encode(content)) return;
  row.version_count++;
  await execute(
    'INSERT INTO learning_versions(class_id,version,content) VALUES (?,?,?)',
    [row.id, row.version_count, encode(content)],
    db,
  );
}
function result(row: ClassRow, changed: boolean): Result {
  return {
    id: row.id,
    activity: row.activity_id,
    number: row.number,
    revision: row.revision,
    version: row.version_count,
    publishedVersion: row.published_version,
    deleted: !!row.deleted,
    blocked: !!row.blocked,
    changed,
  };
}
async function mutate(
  db: Connection,
  scope: Scope,
  mutation: Mutation,
  administrative: boolean,
): Promise<Result> {
  if (['block', 'unblock'].includes(mutation.kind) && !administrative) throw denied();
  await query('SELECT id FROM activities WHERE id=? FOR UPDATE', [scope.activity], db);
  if (mutation.kind === 'create') {
    if (mutation.content.materials.some((m) => 'pdfId' in m)) throw denied();
    const [count] = await query<{ next: number }>(
      'SELECT COALESCE(MAX(number),0)+1 next FROM learning_classes WHERE activity_id=?',
      [scope.activity],
      db,
    );
    const row: ClassRow = {
      id: randomUUID(),
      activity_id: scope.activity,
      number: Number(count.next),
      revision: 1,
      draft: mutation.content,
      version_count: 0,
      published_version: null,
      deleted: 0,
      blocked: 0,
    };
    await execute(
      'INSERT INTO learning_classes(id,activity_id,number,draft) VALUES (?,?,?,?)',
      [row.id, scope.activity, row.number, encode(mutation.content)],
      db,
    );
    await snapshot(db, row);
    await execute(
      'UPDATE learning_classes SET version_count=? WHERE id=?',
      [row.version_count, row.id],
      db,
    );
    return result(row, true);
  }
  const row = await classRow(db, scope.activity, mutation.id);
  if (row.revision !== mutation.expectedRevision) throw conflict();
  if (row.deleted && !['restore', 'block', 'unblock', 'delete'].includes(mutation.kind))
    throw conflict();
  const before = encode([
    contentOf(row.draft),
    row.version_count,
    row.published_version,
    row.deleted,
    row.blocked,
  ]);
  switch (mutation.kind) {
    case 'save': {
      const ids = mutation.content.materials.flatMap((m) => ('pdfId' in m ? [m.pdfId] : []));
      if (ids.length) {
        const ready = await query<{ id: string }>(
          'SELECT id FROM learning_pdfs WHERE class_id=? AND ready=1 AND id IN (' +
            ids.map(() => '?').join(',') +
            ')',
          [row.id, ...ids],
          db,
        );
        if (ready.length !== ids.length) throw denied();
      }
      row.draft = mutation.content;
      break;
    }
    case 'checkpoint':
      await snapshot(db, row);
      break;
    case 'publish':
      if (row.blocked) throw denied();
      await snapshot(db, row);
      row.published_version = row.version_count;
      break;
    case 'withdraw':
      row.published_version = null;
      break;
    case 'delete':
      await snapshot(db, row);
      row.deleted = 1;
      row.published_version = null;
      break;
    case 'block':
      row.blocked = 1;
      row.published_version = null;
      break;
    case 'unblock':
      row.blocked = 0;
      break;
    case 'restore': {
      if (!row.deleted && mutation.version === undefined) throw conflict();
      if (mutation.version !== undefined) {
        const [version] = await query<{ content: unknown }>(
          'SELECT content FROM learning_versions WHERE class_id=? AND version=?',
          [row.id, mutation.version],
          db,
        );
        if (!version) throw denied();
        await snapshot(db, row);
        row.draft = contentOf(version.content);
      }
      await snapshot(db, row);
      row.deleted = 0;
      row.published_version = null;
      break;
    }
  }
  const changed =
    before !==
    encode([
      contentOf(row.draft),
      row.version_count,
      row.published_version,
      row.deleted,
      row.blocked,
    ]);
  if (changed) {
    row.revision++;
    await execute(
      'UPDATE learning_classes SET draft=?,revision=?,version_count=?,published_version=?,deleted=?,blocked=? WHERE id=?',
      [
        encode(contentOf(row.draft)),
        row.revision,
        row.version_count,
        row.published_version,
        row.deleted,
        row.blocked,
        row.id,
      ],
      db,
    );
  }
  return result(row, changed);
}
async function previous(
  db: Connection,
  authority: LearningAuthority,
  scope: Scope,
  operation: string,
  request?: unknown,
) {
  const [receipt] = await query<{
    context_hash: Buffer;
    request_hash: Buffer;
    result_json: unknown;
  }>(
    'SELECT context_hash,request_hash,result_json FROM learning_operations WHERE operation_id=? FOR UPDATE',
    [operation],
    db,
  );
  if (!receipt) return null;
  if (!receipt.context_hash.equals(context(authority, scope))) throw denied();
  if (request !== undefined && !receipt.request_hash.equals(digest(encode(request))))
    throw conflict();
  return decode(receipt.result_json) as Result[];
}

type Command = z.infer<typeof learningRequest> | z.infer<typeof learningBatch>;
type IntentRow = {
  owner_hash: Buffer;
  context_hash: Buffer;
  request_hash: Buffer;
  state: 'PENDING' | 'COMMITTED' | 'CANCELLED';
};

async function ownerHash(db: Connection, authority: LearningAuthority, scope: Scope) {
  // Reauthentication may rotate the bearer. Revocation epochs and assignment revisions
  // distinguish a new grant from the authority that registered the command.
  const [grant] = await query<{
    kind: string;
    revision: number;
    emergency_epoch: number;
    assignment_revision: number | null;
  }>(
    'SELECT s.kind,s.revision,s.emergency_epoch,a.revision assignment_revision FROM facilitator_sessions s LEFT JOIN facilitator_assignments a ON a.user_id=? AND a.activity_id=? WHERE s.digest=? FOR UPDATE',
    [
      scope.effective,
      authority.kind === 'admin' ? 0 : scope.activity,
      bearerDigest(authority.token),
    ],
    db,
  );
  if (!grant) throw denied();
  return digest(
    encode([
      authority.kind,
      authority.kind === 'admin' ? authority.crm.kind : null,
      scope.actor,
      scope.effective,
      scope.delegation,
      authority.kind === 'facilitator' ? scope.activity : null,
      grant.kind,
      grant.revision,
      grant.emergency_epoch,
      grant.assignment_revision,
    ]),
  );
}
async function committedReceipt(db: Connection, operation: string, row: IntentRow) {
  const [receipt] = await query<{ result_json: unknown }>(
    'SELECT result_json FROM learning_operations WHERE operation_id=? AND context_hash=? AND request_hash=? FOR UPDATE',
    [operation, row.context_hash, row.request_hash],
    db,
  );
  if (!receipt) throw conflict();
  return decode(receipt.result_json) as Result[];
}
async function ownedIntent(
  db: Connection,
  authority: LearningAuthority,
  scope: Scope,
  operation: string,
) {
  const [row] = await query<IntentRow>(
    'SELECT owner_hash,context_hash,request_hash,state FROM learning_intents WHERE operation_id=? FOR UPDATE',
    [operation],
    db,
  );
  if (!row) return null;
  if (!row.owner_hash.equals(await ownerHash(db, authority, scope))) throw denied();
  return row;
}
async function lockIntent(
  db: Connection,
  authority: LearningAuthority,
  scope: Scope,
  input: Command,
) {
  const row = await ownedIntent(db, authority, scope, input.operation);
  if (!row) return null;
  if (!row.request_hash.equals(digest(encode(input)))) throw conflict();
  return row;
}
async function execution(
  db: Connection,
  authority: LearningAuthority,
  scope: Scope,
  input: Command,
) {
  const row = await lockIntent(db, authority, scope, input);
  if (row && !row.context_hash.equals(context(authority, scope))) throw denied();
  const receipt = await previous(db, authority, scope, input.operation, input);
  if (receipt && (!row || row.state === 'COMMITTED')) return receipt;
  if (receipt || row?.state !== 'PENDING') throw conflict();
  return null;
}
async function terminal(
  db: Connection,
  operation: string,
  state: 'COMMITTED' | 'CANCELLED',
  scope: Scope,
) {
  const result = await execute(
    "UPDATE learning_intents SET state=?,receipt_id=?,terminal_at=CURRENT_TIMESTAMP(3) WHERE operation_id=? AND state='PENDING'",
    [state, state === 'COMMITTED' ? operation : null, operation],
    db,
  );
  if (result.affectedRows !== 1) throw conflict();
  if ((await time(db)) >= scope.expiresAt) throw denied();
}
async function record(
  db: Connection,
  authority: LearningAuthority,
  scope: Scope,
  operation: string,
  request: unknown,
  results: Result[],
  actions: string[],
) {
  if ((await time(db)) >= scope.expiresAt) throw denied();
  await execute(
    'INSERT INTO learning_operations(operation_id,actor_id,context_hash,request_hash,result_json) VALUES (?,?,?,?,?)',
    [operation, scope.actor, context(authority, scope), digest(encode(request)), encode(results)],
    db,
  );
  for (const [index, item] of results.entries()) {
    await execute(
      'INSERT INTO learning_events(operation_id,class_id,actor_id,effective_id,activity_id,delegation_id,action,revision,effect_json) VALUES (?,?,?,?,?,?,?,?,?)',
      [
        operation,
        item.id,
        scope.actor,
        scope.effective,
        item.activity,
        scope.delegation,
        actions[index],
        item.revision,
        encode(item),
      ],
      db,
    );
  }
  await terminal(db, operation, 'COMMITTED', scope);
}
export function mutateLearning(authority: LearningAuthority, raw: unknown) {
  const input = learningRequest.parse(raw);
  return authorized(authority, input.activity, async (db, scope) => {
    const receipt = await execution(db, authority, scope, input);
    if (receipt) return receipt[0];
    const item = await mutate(db, scope, input.mutation, authority.kind === 'admin');
    await record(db, authority, scope, input.operation, input, [item], [input.mutation.kind]);
    return item;
  });
}
export function recoverLearning(
  authority: Extract<LearningAuthority, { kind: 'admin' }>,
  raw: unknown,
) {
  if (authority.kind !== 'admin') throw denied();
  const input = learningBatch.parse(raw);
  return authorized(authority, input.items[0].activity, async (db, scope) => {
    const receipt = await execution(db, authority, scope, input);
    if (receipt) return receipt;
    const results: Result[] = [];
    for (const item of [...input.items].sort(
      (a, b) => a.activity - b.activity || a.id.localeCompare(b.id),
    ))
      results.push(
        await mutate(
          db,
          { ...scope, activity: item.activity },
          {
            kind: 'restore',
            id: item.id,
            expectedRevision: item.expectedRevision,
            version: item.version,
          },
          true,
        ),
      );
    await record(
      db,
      authority,
      scope,
      input.operation,
      input,
      results,
      results.map(() => 'restore'),
    );
    return results;
  });
}
export function resolveLearning(authority: LearningAuthority, activity: number, operation: string) {
  z.number().int().positive().parse(activity);
  operation = learningId.parse(operation);
  return authorized(authority, activity, async (db, scope) => {
    const row = await ownedIntent(db, authority, scope, operation);
    const receipt = row
      ? row.state === 'COMMITTED'
        ? await committedReceipt(db, operation, row)
        : null
      : await previous(db, authority, scope, operation);
    if (receipt?.some((item) => authority.kind !== 'admin' && item.activity !== activity))
      throw denied();
    return receipt;
  });
}
export function readLearningDraft(
  authority: LearningAuthority,
  activity: number,
  id: string,
  comparing = false,
) {
  return authorized(authority, activity, async (db) => {
    const row = await classRow(db, activity, learningId.parse(id));
    if (row.deleted && comparing) throw conflict();
    if (row.deleted) throw denied();
    return { ...result(row, false), draft: contentOf(row.draft) };
  });
}

export function readLearning(authority: LearningAuthority, activity: number, id: string) {
  z.number().int().positive().parse(activity);
  id = learningId.parse(id);
  return authorized(authority, activity, async (db) => {
    const row = await classRow(db, activity, id);
    const versions = await query<{ version: number; content: unknown }>(
      'SELECT version,content FROM learning_versions WHERE class_id=? ORDER BY version',
      [id],
      db,
    );
    return {
      ...result(row, false),
      draft: contentOf(row.draft),
      versions: versions.map((version) => ({
        version: version.version,
        content: contentOf(version.content),
      })),
    };
  });
}

// Administrative inventory may span activities. Facilitators must choose a
// currently assigned activity, including when listing deleted classes.
export function listLearning(authority: LearningAuthority, raw: unknown) {
  const input = z
    .strictObject({
      activity: z.number().int().positive().optional(),
      deleted: z.boolean(),
      after: learningId.optional(),
      limit: z.number().int().min(1).max(50).default(20),
    })
    .parse(raw);
  if (authority.kind === 'facilitator' && input.activity === undefined) throw denied();
  return authorized(authority, input.activity ?? 0, async (db) => {
    const rows = await query<ClassRow>(
      'SELECT * FROM learning_classes WHERE deleted=? AND (? IS NULL OR activity_id=?) AND (? IS NULL OR id>?) ORDER BY id LIMIT ?',
      [
        input.deleted,
        input.activity ?? null,
        input.activity ?? null,
        input.after ?? null,
        input.after ?? null,
        String(input.limit),
      ],
      db,
    );
    return rows.map((row) => ({ ...result(row, false), title: contentOf(row.draft).title }));
  });
}

export function learningVerification(authority: Extract<LearningAuthority, { kind: 'admin' }>) {
  if (authority.crm.kind !== 'identity') throw denied();
  return authorized(authority, 0, async (db, scope) => {
    const [crm] = await query<{ expires_at: number }>(
      "SELECT expires_at FROM identity_sessions WHERE token_hash=? AND user_id=? AND application='crm' FOR UPDATE",
      [authority.crm.session, scope.actor],
      db,
    );
    if (!crm) throw denied();
    return { expiresAt: Math.min(scope.expiresAt, Number(crm.expires_at)) };
  });
}
const classTarget = z.strictObject({ activity: z.number().int().positive(), id: learningId });
export function learningHistory(authority: LearningAuthority, raw: unknown) {
  const { activity, id, before } = classTarget
    .extend({ before: z.number().int().positive().optional() })
    .parse(raw);
  return authorized(authority, activity, async (db) => {
    await classRow(db, activity, id);
    return query<{ version: number }>(
      'SELECT version FROM learning_versions WHERE class_id=? AND (? IS NULL OR version<?) ORDER BY version DESC LIMIT 20',
      [id, before ?? null, before ?? null],
      db,
    );
  });
}
export function learningVersion(authority: LearningAuthority, raw: unknown) {
  const { activity, id, version } = classTarget
    .extend({ version: z.number().int().positive() })
    .parse(raw);
  return authorized(authority, activity, async (db) => {
    await classRow(db, activity, id);
    const [row] = await query<{ content: unknown }>(
      'SELECT content FROM learning_versions WHERE class_id=? AND version=?',
      [id, version],
      db,
    );
    if (!row) throw denied();
    return contentOf(row.content);
  });
}
export function inspectLearning(
  authority: Extract<LearningAuthority, { kind: 'admin' }>,
  raw: unknown,
) {
  if (authority.kind !== 'admin' || authority.crm.kind !== 'identity') throw denied();
  const operation = learningId.parse(raw);
  return authorized(authority, 0, async (db, scope) => {
    const items = await query<{
      class_id: string;
      activity_id: number;
      revision: number;
      action: string;
    }>(
      'SELECT class_id,activity_id,revision,action FROM learning_events WHERE operation_id=? ORDER BY activity_id,class_id LIMIT 20',
      [operation],
      db,
    );
    await audit(db, scope.actor, 'inspect.' + operation);
    const [intent] = await query<{ state: IntentRow['state'] }>(
      'SELECT state FROM learning_intents WHERE operation_id=?',
      [operation],
      db,
    );
    return {
      state: items.length
        ? 'confirmed'
        : intent?.state === 'CANCELLED'
          ? 'cancelled'
          : intent?.state === 'PENDING'
            ? 'pending'
            : 'unknown',
      items,
    };
  });
}

export function resolveLearningIntent(
  authority: LearningAuthority,
  raw: unknown,
  mode: 'resolve' | 'register' | 'cancel' = 'resolve',
) {
  const input =
    authority.kind === 'admin'
      ? z.union([learningRequest, learningBatch]).parse(raw)
      : learningRequest.parse(raw);
  if (
    'mutation' in input &&
    ['block', 'unblock'].includes(input.mutation.kind) &&
    authority.kind !== 'admin'
  )
    throw denied();
  const activities =
    'items' in input ? [...new Set(input.items.map((item) => item.activity))] : [input.activity];
  return authorized(authority, activities[0], async (db, scope) => {
    const row = await lockIntent(db, authority, scope, input);
    const confirmed = (results: Result[]) => ({
      state: 'confirmed' as const,
      result: 'items' in input ? results : results[0],
    });
    if (!row) {
      // Historical receipts remain bound to their original session.
      const receipt = await previous(db, authority, scope, input.operation, input);
      if (receipt) return confirmed(receipt);
      if (mode === 'register') {
        if (
          'mutation' in input &&
          authority.kind === 'admin' &&
          !['block', 'unblock', 'delete', 'restore', 'checkpoint'].includes(input.mutation.kind)
        )
          throw denied();
        const targets =
          'items' in input
            ? input.items
            : input.mutation.kind === 'create'
              ? []
              : [{ ...input.mutation, activity: input.activity }];
        for (const target of targets) await classRow(db, target.activity, target.id);
        await execute(
          'INSERT INTO learning_intents(operation_id,actor_id,effective_id,delegation_id,authority_kind,activity_scope,owner_hash,context_hash,request_hash) VALUES (?,?,?,?,?,?,?,?,?)',
          [
            input.operation,
            scope.actor,
            scope.effective,
            scope.delegation,
            authority.kind,
            encode(activities),
            await ownerHash(db, authority, scope),
            context(authority, scope),
            digest(encode(input)),
          ],
          db,
        );
        if ((await time(db)) >= scope.expiresAt) throw denied();
        return { state: 'pending', executable: true };
      }
    } else {
      if (row.state === 'COMMITTED') {
        return confirmed(await committedReceipt(db, input.operation, row));
      }
      if (row.state === 'CANCELLED') return { state: 'cancelled' };
      if (mode === 'cancel') {
        await terminal(db, input.operation, 'CANCELLED', scope);
        return { state: 'cancelled' };
      }
      if (mode === 'register')
        return { state: 'pending', executable: row.context_hash.equals(context(authority, scope)) };
    }
    // Institution and class locks serialize this check with execution. Revisions
    // only increase, including through deletion and restoration.
    const targets =
      'items' in input
        ? input.items
        : input.mutation.kind === 'create'
          ? []
          : [{ ...input.mutation, activity: input.activity }];
    let obsolete = false;
    for (const target of targets) {
      const current = await classRow(db, target.activity, target.id);
      if (current.revision > target.expectedRevision) obsolete = true;
    }
    if ((await time(db)) >= scope.expiresAt) throw denied();
    if (obsolete) return { state: 'obsolete' };
    return row
      ? { state: 'pending', executable: row.context_hash.equals(context(authority, scope)) }
      : { state: 'unknown' };
  });
}
