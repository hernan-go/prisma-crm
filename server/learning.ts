import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { learningBatch, learningContent, learningId, learningRequest } from '../shared/learning.js';
import { execute, query, type Connection } from './db.js';
import { AppError } from './errors.js';
import { withActivity } from './facilitator-access.js';
import { atomic, denied, digest, privileged, reinforced, time } from './facilitator-store.js';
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

function authorized<T>(
  authority: LearningAuthority,
  activity: number,
  work: (db: Connection, scope: Scope) => Promise<T>,
) {
  if (authority.kind === 'facilitator')
    return withActivity(authority.token, authority.delegation, activity, work, authority.proof);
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
    case 'save':
      row.draft = mutation.content;
      break;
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
  if ((await time(db)) >= scope.expiresAt) throw denied();
}
export function mutateLearning(authority: LearningAuthority, raw: unknown) {
  const input = learningRequest.parse(raw);
  return authorized(authority, input.activity, async (db, scope) => {
    const receipt = await previous(db, authority, scope, input.operation, input);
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
    const receipt = await previous(db, authority, scope, input.operation, input);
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
    const receipt = await previous(db, authority, scope, operation);
    if (receipt?.some((item) => authority.kind !== 'admin' && item.activity !== activity))
      throw denied();
    return receipt;
  });
}
export function readLearningDraft(authority: LearningAuthority, activity: number, id: string) {
  return authorized(authority, activity, async (db) => {
    const row = await classRow(db, activity, learningId.parse(id));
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
