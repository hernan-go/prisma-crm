import express from 'express';
import { authentication } from '../server/auth';
import { request as httpRequest } from 'node:http';
import { learningContent } from '../shared/learning';
import { once } from 'node:events';
import { hostBoundary } from '../server/portal-host';
import { facilitatorRouter } from '../server/facilitator-http';
import { facilitatorContext, bearerDigest } from '../server/facilitator-store';
import { vi } from 'vitest';
import { generateKeyPairSync, createHash, sign, randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { execute, query, pool, transaction } from '../server/db';
import { migrate } from '../server/migrate';
import { disposableDatabase } from '../server/disposable-database';
import { atomic, issue, digest, crmBinding } from '../server/facilitator-store';
import { changeDelegation } from '../server/facilitator-access';
import {
  learningHistory,
  learningVersion,
  resolveLearningIntent,
  mutateLearning as executeLearning,
  readLearning,
  recoverLearning as executeBatch,
  resolveLearning,
  listLearning,
  type LearningAuthority,
} from '../server/learning';
import { deleteCatalog } from '../server/offerings';
import * as drive from '../server/learning-drive';
import { monthlyLearningBackup } from '../server/learning-backup-monthly';

async function mutateLearning(authority: LearningAuthority, input: unknown) {
  await resolveLearningIntent(authority, input, 'register');
  return executeLearning(authority, input);
}
async function recoverLearning(
  authority: Extract<LearningAuthority, { kind: 'admin' }>,
  input: unknown,
) {
  await resolveLearningIntent(authority, input, 'register');
  return executeBatch(authority, input);
}
const content = {
  format: 1,
  title: 'Synthetic class',
  description: '',
  blocks: [{ type: 'paragraph', content: [{ text: 'Hello' }] }],
  materials: [{ title: 'Material', url: 'https://example.org/old' }],
};
describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('learning isolated MySQL', () => {
  let personal: LearningAuthority;
  let admin: Extract<LearningAuthority, { kind: 'admin' }>;
  let delegated: LearningAuthority;
  let user: string;
  let ownerToken: string;
  const ownerId = randomUUID();
  const proof = randomUUID();
  const create = (activity = 1) => ({
    operation: randomUUID(),
    activity,
    mutation: { kind: 'create', content },
  });
  const change = (id: string, revision: number, kind: string, extra = {}) => ({
    operation: randomUUID(),
    activity: 1,
    mutation: { kind, id, expectedRevision: revision, ...extra },
  });
  beforeAll(async () => {
    expect(process.env.DB_NAME).toBe(disposableDatabase());
    expect(await query('SHOW TABLES')).toHaveLength(1);
    await migrate('027.sql');
    await execute('CREATE TABLE learning_classes (id INT)');
    await expect(migrate('028.sql')).rejects.toThrow('parcial');
    await execute('DROP TABLE learning_classes');
    await migrate('028.sql');
    await migrate('028.sql');
    await execute('CREATE TABLE learning_intents (id INT)');
    await expect(migrate('029.sql')).rejects.toThrow('parcial');
    await execute('DROP TABLE learning_intents');
    await migrate('029.sql');
    await migrate('029.sql');
    user = randomUUID();
    for (const id of [ownerId, user])
      await execute(
        "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Synthetic','enabled')",
        [id],
      );
    await execute("INSERT INTO identity_user_roles VALUES (?,'admin'),(?,'facilitator')", [
      ownerId,
      user,
    ]);
    await execute('UPDATE identity_institution SET initialized=1,admin_one=? WHERE id=1', [
      ownerId,
    ]);
    await execute('UPDATE portal_access_state SET enabled=1,pilot_sealed=1 WHERE id=1');
    await execute('INSERT INTO facilitator_owners(user_id,can_delegate) VALUES (?,1)', [ownerId]);
    await execute("INSERT INTO instructors(id,name) VALUES (1,'Synthetic')");
    await execute(
      "INSERT INTO activities(id,name,mode) VALUES (1,'First','group'),(2,'Second','group'),(3,'Denied','group')",
    );
    await execute(
      "INSERT INTO facilitator_profiles(user_id,instructor_id,email,password_hash) VALUES (?,1,'synthetic@example.org','unused')",
      [user],
    );
    await execute(
      'INSERT INTO facilitator_assignments(user_id,activity_id,enabled) VALUES (?,1,1),(?,2,1)',
      [user, user],
    );
    personal = {
      kind: 'facilitator',
      token: await atomic((db) => issue(db, user, 'personal', 1, '')),
      delegation: null,
    };
    const crm = { kind: 'legacy', owner: 'shared-admin', session: 'c'.repeat(64) } as const;
    await execute('INSERT INTO admin_sessions VALUES (?,?)', [crm.session, Date.now() + 3600000]);
    const token = await atomic(async (db) => {
      const token = await issue(db, ownerId, 'owner', 1, '');
      await execute(
        'UPDATE facilitator_sessions SET authority_proof=?,crm_binding=? WHERE digest=?',
        [digest(proof), await crmBinding(db, crm, ownerId), digest(token)],
        db,
      );
      return token;
    });
    admin = { kind: 'admin', token, proof, crm };
    ownerToken = await atomic(async (db) => {
      const token = await issue(db, ownerId, 'owner', 1, '');
      await execute(
        'UPDATE facilitator_sessions SET authority_proof=? WHERE digest=?',
        [digest(proof), digest(token)],
        db,
      );
      return token;
    });
    const window = await changeDelegation(
      ownerToken,
      { kind: 'start', user, activity: 1, operation: randomUUID() },
      proof,
    );
    if (!('id' in window)) throw Error('Missing synthetic delegation');
    delegated = { kind: 'facilitator', token: ownerToken, delegation: window.id };
  });
  afterAll(() => pool.end());
  it('rejects execution without prior registration', async () => {
    await expect(executeLearning(personal, create())).rejects.toMatchObject({ status: 409 });
  });
  it('binds registration, preserves historical receipts and rolls back a failed terminal transition', async () => {
    const input = create(),
      register = () => resolveLearningIntent(personal, input, 'register');
    expect(await resolveLearningIntent(personal, input, 'cancel')).toEqual({ state: 'unknown' });
    const before = await query('SELECT COUNT(*) n FROM learning_classes');
    expect(await register()).toEqual({ state: 'pending', executable: true });
    expect(await register()).toEqual(await resolveLearningIntent(personal, input));
    await expect(resolveLearningIntent(delegated, input, 'cancel')).rejects.toMatchObject({
      status: 403,
    });
    const altered = {
      ...input,
      mutation: { ...input.mutation, content: { ...content, title: 'Other' } },
    };
    await expect(resolveLearningIntent(personal, altered, 'register')).rejects.toMatchObject({
      status: 409,
    });
    await expect(executeLearning(personal, altered)).rejects.toMatchObject({ status: 409 });
    for (const table of ['learning_classes', 'learning_operations', 'learning_events']) {
      await pool.query(
        'CREATE TRIGGER reject_insert BEFORE INSERT ON ' +
          table +
          " FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic insert failure'",
      );
      try {
        await expect(executeLearning(personal, input)).rejects.toThrow('Synthetic insert failure');
      } finally {
        await pool.query('DROP TRIGGER reject_insert');
      }
      expect(await register()).toEqual({ state: 'pending', executable: true });
      expect(await query('SELECT COUNT(*) n FROM learning_classes')).toEqual(before);
      expect(await resolveLearning(personal, 1, input.operation)).toBeNull();
    }
    await pool.query(
      "CREATE TRIGGER reject_terminal BEFORE UPDATE ON learning_intents FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic transition failure'",
    );
    try {
      await expect(executeLearning(personal, input)).rejects.toThrow(
        'Synthetic transition failure',
      );
    } finally {
      await pool.query('DROP TRIGGER reject_terminal');
    }
    expect(await resolveLearning(personal, 1, input.operation)).toBeNull();
    expect(
      await query('SELECT operation_id FROM learning_events WHERE operation_id=?', [
        input.operation,
      ]),
    ).toHaveLength(0);
    expect(await resolveLearningIntent(personal, input, 'cancel')).toEqual({ state: 'cancelled' });
    expect(await register()).toEqual({ state: 'cancelled' });
    await expect(executeLearning(personal, input)).rejects.toMatchObject({ status: 409 });
    expect(await query('SELECT COUNT(*) n FROM learning_classes')).toEqual(before);
    const old = create(),
      result = await mutateLearning(personal, old);
    const renewed: LearningAuthority = {
      kind: 'facilitator',
      delegation: null,
      token: await atomic((db) => issue(db, user, 'personal', 1, '')),
    };
    expect(await resolveLearning(renewed, 1, old.operation)).toEqual([result]);
    await expect(executeLearning(renewed, old)).rejects.toMatchObject({ status: 403 });
    const historical = randomUUID();
    await execute(
      'INSERT INTO learning_operations(operation_id,actor_id,context_hash,request_hash,result_json) SELECT ?,actor_id,context_hash,request_hash,result_json FROM learning_operations WHERE operation_id=?',
      [historical, old.operation],
    );
    expect(await resolveLearning(personal, 1, historical)).toEqual([result]);
    await expect(resolveLearning(delegated, 1, historical)).rejects.toMatchObject({ status: 403 });
  });
  it.each(['execute', 'cancel'])(
    'serializes %s first against the competing terminal transition',
    async (first) => {
      const input = create();
      await resolveLearningIntent(personal, input, 'register');
      const signal = randomUUID(),
        gate = randomUUID(),
        controller = await pool.getConnection();
      const cancel = () => resolveLearningIntent(personal, input, 'cancel');
      const apply = () => executeLearning(personal, input);
      try {
        await controller.execute('SELECT GET_LOCK(?,2)', [gate]);
        // Signal only after the first transaction holds the intent and institution locks.
        await pool.query(
          "CREATE TRIGGER hold_terminal BEFORE UPDATE ON learning_intents FOR EACH ROW BEGIN DO GET_LOCK('" +
            signal +
            "',1); DO GET_LOCK('" +
            gate +
            "',8); DO RELEASE_LOCK('" +
            gate +
            "'); DO RELEASE_LOCK('" +
            signal +
            "'); END",
        );
        const winner = first === 'execute' ? apply() : cancel();
        const deadline = Date.now() + 5000;
        while (
          !(await query<{ held: number | null }>('SELECT IS_USED_LOCK(?) held', [signal]))[0].held
        ) {
          if (Date.now() > deadline) throw Error('First transition did not reach the lock');
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        const loser = first === 'execute' ? cancel() : apply();
        const results = Promise.allSettled([winner, loser]);
        await controller.execute('SELECT RELEASE_LOCK(?)', [gate]);
        const [a, b] = await results;
        expect(a.status).toBe('fulfilled');
        if (first === 'execute') {
          expect(b).toMatchObject({ status: 'fulfilled', value: { state: 'confirmed' } });
          expect(await apply()).toEqual(a.status === 'fulfilled' ? a.value : null);
        } else {
          expect(b).toMatchObject({ status: 'rejected', reason: { status: 409 } });
          await expect(apply()).rejects.toMatchObject({ status: 409 });
        }
        expect(
          await query('SELECT operation_id FROM learning_events WHERE operation_id=?', [
            input.operation,
          ]),
        ).toHaveLength(first === 'execute' ? 1 : 0);
      } finally {
        await controller.execute('SELECT RELEASE_LOCK(?)', [gate]);
        controller.release();
        await pool.query('DROP TRIGGER IF EXISTS hold_terminal');
      }
    },
  );
  it('serves the bounded authoring workflow through the host boundary', async () => {
    const origin = 'https://app.example.test',
      crm = 'https://example.test',
      tab = randomUUID();
    const [policy] = await query<{ revision: string }>(
      'SELECT CAST(revision AS CHAR) revision FROM portal_access_state WHERE id=1',
    );
    const revision = policy.revision;
    vi.stubEnv('APP_URL', crm);
    vi.stubEnv('FACILITATOR_ORIGIN', origin);
    vi.stubEnv('FACILITATOR_ENABLED', 'true');
    vi.stubEnv('FACILITATOR_RP_ID', 'example.test');
    const ctx = { origin, revision };
    const token = await facilitatorContext.run(ctx, () =>
      atomic((db) => issue(db, user, 'personal', 1, '')),
    );
    const app = express();
    app.use(
      hostBoundary(
        { crm, portal: origin, revision, enabled: true, production: false },
        async () => true,
      ),
    );
    app.use(
      '/api/facilitators',
      facilitatorRouter((_req, res) => {
        res.sendStatus(403);
      }, crm),
    );
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error('Missing test port');
    const headers = {
      Host: 'app.example.test',
      Origin: origin,
      'content-type': 'application/json',
      'x-oberon-tab': tab,
      'x-oberon-request': '1',
      Cookie: '__Host-oberon_facilitator_personal_' + tab + '=' + token,
    };
    const rawPost = (action: string, body: unknown, extra: Record<string, string> = {}) =>
      new Promise<Response>((resolve, reject) => {
        const req = httpRequest(
          {
            hostname: '127.0.0.1',
            port: addr.port,
            path: '/api/facilitators/' + action,
            method: 'POST',
            headers: { ...headers, 'x-oberon-learning': '2', ...extra },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            res.on('end', () =>
              resolve(new Response(Buffer.concat(chunks).toString(), { status: res.statusCode })),
            );
            res.on('error', reject);
          },
        );
        req.on('error', reject);
        req.end(JSON.stringify(body));
      });
    try {
      async function post(action: string, body: unknown, extra: Record<string, string> = {}) {
        if (['classcreate', 'classsave', 'classpublish', 'classwithdraw'].includes(action)) {
          const registration = await rawPost('classregister', body, extra);
          if (!registration.ok) return registration;
        }
        return rawPost(action, body, extra);
      }
      expect((await rawPost('classcreate', create(), { 'x-oberon-learning': '1' })).status).toBe(
        412,
      );
      expect((await rawPost('classcreate', create())).status).toBe(409);
      const input = structuredClone(create());
      input.mutation.content.blocks[0].content = Array.from({ length: 8 }, () => ({
        text: 'á'.repeat(15500),
      }));
      const segments = input.mutation.content.blocks[0].content;
      segments.push({ text: '' });
      const bytes = () =>
        Buffer.byteLength(JSON.stringify(learningContent.parse(input.mutation.content)));
      segments[segments.length - 1].text = 'x'.repeat(262144 - bytes());
      expect(bytes()).toBe(262144);
      expect(Buffer.byteLength(JSON.stringify(input))).toBeLessThan(288 * 1024);
      const started = performance.now();
      const registered = await rawPost('classregister', input);
      const registeredAt = performance.now();
      expect(registered.status).toBe(200);
      const first = await rawPost('classcreate', input);
      process.stdout.write(
        [
          'Synthetic bytes/register ms/execute ms',
          Buffer.byteLength(JSON.stringify(input)),
          Math.round(registeredAt - started),
          Math.round(performance.now() - registeredAt),
        ].join(' ') + '\n',
      );
      expect(first.status).toBe(200);
      const row = await first.json();
      expect(await (await post('classcreate', input)).json()).toEqual(row);
      expect(
        await (await post('classreceipt', { activity: 1, operation: input.operation })).json(),
      ).toEqual(row);
      const state = await (await post('classdetail', { activity: 1, id: row.id })).json();
      expect(state.draft.title).toBe(content.title);
      expect(state).not.toHaveProperty('versions');
      const pub = await (
        await post('classpublish', change(row.id, row.revision, 'publish'))
      ).json();
      expect(pub.publishedVersion).toBe(1);
      const save = change(row.id, pub.revision, 'save', {
        content: { ...content, title: 'New draft' },
      });
      const saved = await (await post('classsave', save)).json();
      expect(saved.publishedVersion).toBe(1);
      expect((await post('classsave', { ...save, operation: randomUUID() })).status).toBe(409);
      expect((await post('classwithdraw', change(row.id, saved.revision, 'withdraw'))).status).toBe(
        200,
      );
      expect((await post('classsave', change(row.id, saved.revision, 'unblock'))).status).toBe(403);
      expect((await post('classlist', { activity: 3 })).status).toBe(403);
      expect((await post('classlist', { activity: 1 }, { Origin: crm })).status).toBe(403);
      expect(
        (
          await post(
            'classlist',
            { activity: 1 },
            { Host: 'example.test', Origin: crm, 'x-oberon-context': 'crm' },
          )
        ).status,
      ).toBe(403);
      expect((await post('classcreate', { padding: 'x'.repeat(288 * 1024) })).status).toBe(413);
      expect((await post('classlist', { padding: 'x'.repeat(33000) })).status).toBe(413);
      expect((await post('classcreate', input, { 'content-encoding': 'gzip' })).status).toBe(415);
      segments[segments.length - 1].text += 'x';
      expect((await post('classcreate', input)).status).toBe(422);
      const lockTime = async () =>
        Number(
          (await query<{ Value: string }>("SHOW GLOBAL STATUS LIKE 'Innodb_row_lock_time'"))[0]
            .Value,
        );
      const writers = await Promise.all(
        [1, 2, 3].map(async (number) => {
          const id = randomUUID();
          await execute(
            "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Synthetic writer','enabled')",
            [id],
          );
          await execute("INSERT INTO identity_user_roles VALUES (?,'facilitator')", [id]);
          await execute("INSERT INTO instructors(id,name) VALUES (?,'Test writer')", [
            number + 100,
          ]);
          await execute(
            "INSERT INTO facilitator_profiles(user_id,instructor_id,email,password_hash) VALUES (?,?,?,'unused')",
            [id, number + 100, 'writer' + number + '@example.test'],
          );
          await execute(
            'INSERT INTO facilitator_assignments(user_id,activity_id,enabled) VALUES (?,1,1)',
            [id],
          );
          return facilitatorContext.run(ctx, () =>
            atomic((db) => issue(db, id, 'personal', 1, '')),
          );
        }),
      );
      const initialLockTime = await lockTime();
      const durations = await Promise.all(
        writers.map(async (writer) => {
          const start = performance.now();
          expect(
            (
              await post('classcreate', create(), {
                Cookie: '__Host-oberon_facilitator_personal_' + tab + '=' + writer,
              })
            ).status,
          ).toBe(200);
          return Math.round(performance.now() - start);
        }),
      );
      process.stdout.write(
        'Three concurrent requests, end-to-end ms: ' +
          durations.join(', ') +
          '; cumulative InnoDB lock wait ms: ' +
          ((await lockTime()) - initialLockTime) +
          '\n',
      );
      const window = await facilitatorContext.run(ctx, async () => {
        const actor = await atomic(async (db) => {
          const t = await issue(db, ownerId, 'owner', 1, '');
          await execute(
            'UPDATE facilitator_sessions SET authority_proof=? WHERE digest=?',
            [bearerDigest(proof), bearerDigest(t)],
            db,
          );
          return t;
        });
        const delegation = await changeDelegation(
          actor,
          { kind: 'start', user, activity: 1, operation: randomUUID() },
          proof,
        );
        if (!('id' in delegation)) throw Error('Missing delegation');
        return {
          Cookie: '__Host-oberon_facilitator_owner_' + tab + '=' + actor,
          'x-oberon-delegation': delegation.id,
        };
      });
      expect((await post('classcreate', create(), window)).status).toBe(200);
      expect((await post('classcreate', create(2), window)).status).toBe(403);
      await execute(
        'UPDATE facilitator_assignments SET enabled=0 WHERE user_id=? AND activity_id=1',
        [user],
      );
      try {
        expect((await post('classdetail', { activity: 1, id: row.id }, window)).status).toBe(403);
        expect(
          (await post('classreceipt', { activity: 1, operation: input.operation })).status,
        ).toBe(403);
      } finally {
        await execute(
          'UPDATE facilitator_assignments SET enabled=1 WHERE user_id=? AND activity_id=1',
          [user],
        );
      }
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
      vi.unstubAllEnvs();
    }
  });
  it('migrates once, preserves baseline and allocates independent concurrent numbers', async () => {
    expect(await query("SELECT name FROM schema_migrations WHERE name='028.sql'")).toHaveLength(1);
    const [a, b, c] = await Promise.all([
      mutateLearning(personal, create()),
      mutateLearning(personal, create()),
      mutateLearning(personal, create(2)),
    ]);
    expect(new Set([a.number, b.number]).size).toBe(2);
    expect(c.number).toBe(1);
    expect(await query('SELECT admissions_open FROM portal_access_state')).toEqual([
      { admissions_open: 0 },
    ]);
  });
  it('deduplicates parallel intentions and reconciles a lost response', async () => {
    const input = create();
    const [a, b] = await Promise.all([
      mutateLearning(personal, input),
      mutateLearning(personal, input),
    ]);
    expect(a).toEqual(b);
    expect(await resolveLearning(personal, 1, input.operation)).toEqual([a]);
    await expect(
      mutateLearning(personal, {
        ...input,
        mutation: { ...input.mutation, content: { ...content, title: 'Other' } },
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(resolveLearning(personal, 2, input.operation)).rejects.toMatchObject({
      status: 403,
    });
    await expect(resolveLearning(delegated, 1, input.operation)).rejects.toMatchObject({
      status: 403,
    });
    expect(
      await query('SELECT * FROM learning_events WHERE operation_id=?', [input.operation]),
    ).toHaveLength(1);
  });
  it('preserves publication and immutable materials with optimistic draft updates', async () => {
    let row = await mutateLearning(personal, create());
    row = await mutateLearning(personal, change(row.id, row.revision, 'publish'));
    const revision = row.revision;
    row = await mutateLearning(
      personal,
      change(row.id, revision, 'save', { content: { ...content, title: 'Edited', materials: [] } }),
    );
    expect(row.publishedVersion).toBe(1);
    expect(row.version).toBe(1);
    await expect(
      mutateLearning(personal, change(row.id, revision, 'publish')),
    ).rejects.toMatchObject({ status: 409 });
    const same = await mutateLearning(
      personal,
      change(row.id, row.revision, 'save', {
        content: { ...content, title: 'Edited', materials: [] },
      }),
    );
    expect(same.revision).toBe(row.revision);
    expect(same.changed).toBe(false);
    const state = await readLearning(personal, 1, row.id);
    expect(state.versions[0].content.materials).toEqual(content.materials);
    await expect(
      execute('UPDATE learning_versions SET content=? WHERE class_id=?', [
        JSON.stringify(content),
        row.id,
      ]),
    ).rejects.toThrow('immutable');
    row = await mutateLearning(personal, change(row.id, row.revision, 'publish'));
    expect(row.version).toBe(2);
    row = await mutateLearning(personal, change(row.id, row.revision, 'restore', { version: 1 }));
    expect(row.publishedVersion).toBeNull();
    expect(row.version).toBe(3);
  });
  it('keeps identity, numbering and block through deletion and restoration', async () => {
    let row = await mutateLearning(personal, create());
    const original = row;
    row = await mutateLearning(admin, change(row.id, row.revision, 'block'));
    await expect(
      mutateLearning(personal, change(row.id, row.revision, 'unblock')),
    ).rejects.toMatchObject({ status: 403 });
    row = await mutateLearning(personal, change(row.id, row.revision, 'delete'));
    row = await mutateLearning(personal, change(row.id, row.revision, 'restore'));
    expect([row.id, row.number, row.blocked, row.publishedVersion]).toEqual([
      original.id,
      original.number,
      true,
      null,
    ]);
    await expect(
      mutateLearning(personal, change(row.id, row.revision, 'publish')),
    ).rejects.toMatchObject({ status: 403 });
    row = await mutateLearning(admin, change(row.id, row.revision, 'unblock'));
    expect(row.publishedVersion).toBeNull();
    const next = await mutateLearning(personal, create());
    expect(next.number).toBeGreaterThan(row.number);
  });
  it('denies foreign resources and attributes delegated effects', async () => {
    const row = await mutateLearning(personal, create(2));
    await expect(readLearning(personal, 1, row.id)).rejects.toMatchObject({ status: 403 });
    await expect(mutateLearning(personal, create(3))).rejects.toMatchObject({ status: 403 });
    const input = create();
    await mutateLearning(delegated, input);
    expect(
      await query('SELECT actor_id,effective_id FROM learning_events WHERE operation_id=?', [
        input.operation,
      ]),
    ).toEqual([{ actor_id: ownerId, effective_id: user }]);
  });
  it('recovers an atomic batch while closed and rejects insufficient or revoked authority', async () => {
    const rows = await Promise.all([
      mutateLearning(personal, create()),
      mutateLearning(personal, create()),
    ]);
    const deleted = await Promise.all(
      rows.map((row) => mutateLearning(personal, change(row.id, row.revision, 'delete'))),
    );
    await execute('UPDATE portal_access_state SET enabled=0 WHERE id=1');
    try {
      const input = {
        operation: randomUUID(),
        items: deleted.map((row) => ({ activity: 1, id: row.id, expectedRevision: row.revision })),
      };
      await expect(
        recoverLearning(admin, {
          ...input,
          operation: randomUUID(),
          items: [input.items[0], { ...input.items[1], expectedRevision: 999 }],
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect((await readLearning(admin, 1, deleted[0].id)).deleted).toBe(true);
      const restored = await recoverLearning(admin, input);
      expect(restored.every((row) => !row.deleted && row.publishedVersion === null)).toBe(true);
      expect(await recoverLearning(admin, input)).toEqual(restored);
      await expect(recoverLearning({ ...admin, proof: '' }, input)).rejects.toMatchObject({
        status: 403,
      });
      await expect(mutateLearning(personal, create())).rejects.toMatchObject({ status: 503 });
      await execute('UPDATE facilitator_sessions SET revoked_at=1 WHERE digest=?', [
        digest(admin.token),
      ]);
      await expect(recoverLearning(admin, input)).rejects.toMatchObject({ status: 403 });
      await execute('UPDATE facilitator_sessions SET revoked_at=NULL WHERE digest=?', [
        digest(admin.token),
      ]);
    } finally {
      await execute('UPDATE portal_access_state SET enabled=1 WHERE id=1');
    }
  });
  it('rolls back effect and receipt when mandatory audit fails', async () => {
    const input = create();
    await pool.query(
      "CREATE TRIGGER learning_test_audit BEFORE INSERT ON learning_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic audit failure'",
    );
    const before = await query('SELECT COUNT(*) count FROM learning_classes');
    try {
      await expect(mutateLearning(personal, input)).rejects.toThrow('Synthetic audit failure');
    } finally {
      await pool.query('DROP TRIGGER learning_test_audit');
    }
    expect(await query('SELECT COUNT(*) count FROM learning_classes')).toEqual(before);
    expect(await resolveLearning(personal, 1, input.operation)).toBeNull();
  });
  it('lists only authorized inventory and retains catalog history', async () => {
    const own = await listLearning(personal, { activity: 1, deleted: false, limit: 2 });
    expect(own).toHaveLength(2);
    expect(own.every((row) => row.activity === 1)).toBe(true);
    expect((await listLearning(admin, { deleted: false })).length).toBeGreaterThan(2);
    expect(() => listLearning(personal, { deleted: false })).toThrow();
    await expect(deleteCatalog('activities', 1)).rejects.toMatchObject({ status: 409 });
  });
  it('preserves blocks through batch recovery and denies expired admin while closed', async () => {
    let row = await mutateLearning(personal, create());
    row = await mutateLearning(admin, change(row.id, row.revision, 'block'));
    row = await mutateLearning(
      personal,
      change(row.id, row.revision, 'save', { content: { ...content, title: 'Blocked draft' } }),
    );
    row = await mutateLearning(personal, change(row.id, row.revision, 'delete'));
    const input = {
      operation: randomUUID(),
      items: [{ activity: 1, id: row.id, expectedRevision: row.revision, version: 1 }],
    };
    await execute('UPDATE portal_access_state SET enabled=0 WHERE id=1');
    try {
      await execute('UPDATE facilitator_sessions SET verified_at=1 WHERE digest=?', [
        digest(admin.token),
      ]);
      await expect(recoverLearning(admin, input)).rejects.toMatchObject({ status: 403 });
      await execute('UPDATE facilitator_sessions SET verified_at=? WHERE digest=?', [
        Date.now(),
        digest(admin.token),
      ]);
      const [restored] = await recoverLearning(admin, input);
      expect(restored.blocked).toBe(true);
      expect(restored.publishedVersion).toBeNull();
    } finally {
      await execute('UPDATE portal_access_state SET enabled=1 WHERE id=1');
    }
  });
  it('rejects competing revisions and deduplicates explicit checkpoints', async () => {
    const row = await mutateLearning(personal, create());
    const settled = await Promise.allSettled(
      ['One', 'Two'].map((title) =>
        mutateLearning(
          personal,
          change(row.id, row.revision, 'save', { content: { ...content, title } }),
        ),
      ),
    );
    expect(settled.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    let state = await readLearning(personal, 1, row.id);
    const checkpoint = await mutateLearning(personal, change(row.id, state.revision, 'checkpoint'));
    expect(checkpoint.version).toBe(2);
    const same = await mutateLearning(personal, change(row.id, checkpoint.revision, 'checkpoint'));
    expect(same.changed).toBe(false);
    state = await readLearning(personal, 1, row.id);
    expect(state.versions).toHaveLength(2);
    await expect(
      mutateLearning(personal, change(row.id, state.revision, 'restore', { version: 999 })),
    ).rejects.toMatchObject({ status: 403 });
    expect((await readLearning(personal, 1, row.id)).revision).toBe(state.revision);
  });
  it('rolls back when authority expires while audit persistence is waiting', async () => {
    const token = await atomic((db) => issue(db, user, 'personal', 1, ''));
    const authority: LearningAuthority = { kind: 'facilitator', token, delegation: null };
    const input = create();
    await pool.query(
      'CREATE TRIGGER learning_test_delay BEFORE INSERT ON learning_events FOR EACH ROW DO SLEEP(1)',
    );
    try {
      await execute('UPDATE facilitator_sessions SET expires_at=? WHERE digest=?', [
        Date.now() + 500,
        digest(token),
      ]);
      await expect(mutateLearning(authority, input)).rejects.toMatchObject({ status: 403 });
      expect(
        await query('SELECT operation_id FROM learning_operations WHERE operation_id=?', [
          input.operation,
        ]),
      ).toHaveLength(0);
    } finally {
      await pool.query('DROP TRIGGER learning_test_delay');
    }
  });
  it('rejects restoration of the checkpoint that would be created by the restore itself', async () => {
    let row = await mutateLearning(personal, create());
    row = await mutateLearning(personal, change(row.id, row.revision, 'publish'));
    row = await mutateLearning(
      personal,
      change(row.id, row.revision, 'save', { content: { ...content, title: 'Pending' } }),
    );
    const before = await readLearning(personal, 1, row.id);
    expect(before.version).toBe(1);
    const input = change(row.id, row.revision, 'restore', { version: 2 });
    await expect(mutateLearning(personal, input)).rejects.toMatchObject({ status: 403 });
    expect(await readLearning(personal, 1, row.id)).toEqual(before);
    expect(await resolveLearning(personal, 1, input.operation)).toBeNull();
    expect(
      await query('SELECT operation_id FROM learning_events WHERE operation_id=?', [
        input.operation,
      ]),
    ).toHaveLength(0);
  });
  it('leaves a live publication intact on redundant unblock and requires publication after a real unblock', async () => {
    let row = await mutateLearning(personal, create());
    row = await mutateLearning(personal, change(row.id, row.revision, 'publish'));
    const before = await readLearning(personal, 1, row.id);
    const input = change(row.id, row.revision, 'unblock');
    const noop = await mutateLearning(admin, input);
    expect(noop.changed).toBe(false);
    expect(await readLearning(personal, 1, row.id)).toEqual(before);
    expect(await resolveLearning(admin, 1, input.operation)).toEqual([noop]);
    expect(
      await query('SELECT operation_id FROM learning_events WHERE operation_id=?', [
        input.operation,
      ]),
    ).toHaveLength(1);
    row = await mutateLearning(admin, change(row.id, row.revision, 'block'));
    row = await mutateLearning(admin, change(row.id, row.revision, 'unblock'));
    expect(row).toMatchObject({ blocked: false, publishedVersion: null, changed: true });
  });
  it('canonicalizes intention and resource UUIDs before replay and reconciliation', async () => {
    const input = create();
    const upper = { ...input, operation: input.operation.toUpperCase() };
    const [a, b] = await Promise.all([
      mutateLearning(personal, input),
      mutateLearning(personal, upper),
    ]);
    expect(a).toEqual(b);
    expect(await resolveLearning(personal, 1, upper.operation)).toEqual([a]);
    await expect(resolveLearning(delegated, 1, upper.operation)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      mutateLearning(personal, {
        ...upper,
        mutation: { kind: 'create', content: { ...content, title: 'Different' } },
      }),
    ).rejects.toMatchObject({ status: 409 });
    const publish = change(a.id, a.revision, 'publish');
    const published = await mutateLearning(personal, publish);
    expect(
      await mutateLearning(personal, {
        ...publish,
        mutation: { ...publish.mutation, id: a.id.toUpperCase() },
      }),
    ).toEqual(published);
    expect((await readLearning(personal, 1, a.id.toUpperCase())).revision).toBe(published.revision);
  });
  it('rolls back recovery when bound CRM expires during audit with portal closed', async () => {
    const row = await mutateLearning(personal, create());
    const deleted = await mutateLearning(personal, change(row.id, row.revision, 'delete'));
    const before = await readLearning(admin, 1, row.id);
    const input = {
      operation: randomUUID(),
      items: [{ activity: 1, id: row.id, expectedRevision: deleted.revision }],
    };
    await pool.query(
      'CREATE TRIGGER learning_crm_delay BEFORE INSERT ON learning_events FOR EACH ROW DO SLEEP(1.5)',
    );
    await execute('UPDATE portal_access_state SET enabled=0 WHERE id=1');
    try {
      await execute('UPDATE admin_sessions SET expires_at=? WHERE token_hash=?', [
        Date.now() + 1000,
        admin.crm.session,
      ]);
      const start = performance.now();
      await expect(recoverLearning(admin, input)).rejects.toMatchObject({ status: 401 });
      expect(performance.now() - start).toBeGreaterThanOrEqual(1400);
    } finally {
      await pool.query('DROP TRIGGER learning_crm_delay');
      await execute('UPDATE admin_sessions SET expires_at=? WHERE token_hash=?', [
        Date.now() + 3600000,
        admin.crm.session,
      ]);
      await execute('UPDATE portal_access_state SET enabled=1 WHERE id=1');
    }
    expect(await readLearning(admin, 1, row.id)).toEqual(before);
    expect(await resolveLearning(admin, 1, input.operation)).toBeNull();
    expect(
      await query('SELECT operation_id FROM learning_events WHERE operation_id=?', [
        input.operation,
      ]),
    ).toHaveLength(0);
  });
  it('paginates immutable history and distinguishes unknown, confirmed and obsolete intentions', async () => {
    const input = create();
    expect(await resolveLearningIntent(personal, input)).toEqual({ state: 'unknown' });
    let row = await mutateLearning(personal, input);
    expect((await resolveLearningIntent(personal, input)).state).toBe('confirmed');
    await expect(resolveLearningIntent(delegated, input)).rejects.toMatchObject({ status: 403 });
    await expect(
      resolveLearningIntent(personal, {
        ...input,
        mutation: { ...input.mutation, content: { ...content, title: 'Different' } },
      }),
    ).rejects.toMatchObject({ status: 409 });
    const future = create();
    expect(await resolveLearningIntent(delegated, future)).toEqual({ state: 'unknown' });
    expect((await mutateLearning(personal, future)).changed).toBe(true);
    const stale = change(row.id, row.revision, 'delete');
    for (let n = 0; n < 20; n++) {
      row = await mutateLearning(
        personal,
        change(row.id, row.revision, 'save', { content: { ...content, title: 'Version ' + n } }),
      );
      row = await mutateLearning(personal, change(row.id, row.revision, 'checkpoint'));
    }
    expect(await resolveLearningIntent(personal, stale)).toEqual({ state: 'obsolete' });
    await expect(mutateLearning(personal, stale)).rejects.toMatchObject({ status: 409 });
    const target = { activity: 1, id: row.id };
    const first = await learningHistory(personal, target);
    const last = await learningHistory(personal, { ...target, before: first.at(-1)?.version });
    expect([...first, ...last].map((v) => v.version)).toEqual(
      Array.from({ length: 21 }, (_, i) => 21 - i),
    );
    expect((await learningVersion(personal, { ...target, version: 1 })).title).toBe(content.title);
    await expect(
      learningVersion(personal, { ...target, activity: 2, version: 1 }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it('verifies and renews CRM identity while closed and rolls back expiration during audit', async () => {
    const other = randomUUID(),
      crmOrigin = 'https://example.test',
      portal = 'https://app.example.test',
      tab = randomUUID();
    const identity = digest(randomUUID()).toString('hex');
    const crm = {
      kind: 'identity',
      owner: ownerId,
      session: digest(identity).toString('hex'),
    } as const;
    await execute(
      "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Second','enabled')",
      [other],
    );
    await execute("INSERT INTO identity_user_roles VALUES (?,'admin')", [other]);
    await execute(
      "INSERT INTO identity_external_accounts(provider,subject,user_id) VALUES ('google','learning-test',?)",
      [ownerId],
    );
    await execute(
      "INSERT INTO identity_sessions(token_hash,user_id,application,created_at,expires_at) VALUES (?,?,'crm',0,?)",
      [crm.session, ownerId, Date.now() + 3600000],
    );
    await execute('UPDATE identity_institution SET admin_two=? WHERE id=1', [other]);
    const input = create(),
      row = await mutateLearning(personal, input);
    const deleted = await mutateLearning(personal, change(row.id, row.revision, 'delete'));
    const batch = {
      operation: randomUUID(),
      items: [{ activity: 1, id: row.id, expectedRevision: deleted.revision }],
    };
    const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }),
      jwk = key.publicKey.export({ format: 'jwk' }),
      id = Buffer.from(randomUUID());
    const cose = Buffer.concat([
      Buffer.from('a5010203262001215820', 'hex'),
      Buffer.from(jwk.x!, 'base64url'),
      Buffer.from('225820', 'hex'),
      Buffer.from(jwk.y!, 'base64url'),
    ]);
    await execute('INSERT INTO facilitator_keys VALUES (?,?,?,0,NULL)', [id, ownerId, cose]);
    const [policy] = await query<{ revision: string }>(
      'SELECT CAST(revision AS CHAR) revision FROM portal_access_state WHERE id=1',
    );
    vi.stubEnv('APP_URL', crmOrigin);
    vi.stubEnv('FACILITATOR_ORIGIN', portal);
    vi.stubEnv('FACILITATOR_RP_ID', 'example.test');
    vi.stubEnv('FACILITATOR_ENABLED', 'true');
    const cfg = {
      crm: crmOrigin,
      portal,
      revision: policy.revision,
      enabled: true,
      production: false,
    };
    const app = express();
    app.use(hostBoundary(cfg, async () => false));
    app.use(
      '/api/facilitators',
      facilitatorRouter(authentication({ identityEnabled: true }).guard, crmOrigin),
    );
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error('Missing HTTP port');
    const cookies = new Map([['prisma_identity', 'prisma_identity=' + identity]]);
    let proof = '';
    const post = async (action: string, body: unknown, headers: Record<string, string> = {}) => {
      const res = await new Promise<Response>((resolve, reject) => {
        const request = httpRequest(
          {
            hostname: '127.0.0.1',
            port: addr.port,
            path: '/api/facilitators/' + action,
            method: 'POST',
            headers: {
              host: 'example.test',
              origin: crmOrigin,
              'x-oberon-request': '1',
              'x-oberon-context': 'crm',
              'x-oberon-tab': tab,
              'x-oberon-authority': proof,
              'x-oberon-learning': '2',
              'content-type': 'application/json',
              cookie: [...cookies.values()].join('; '),
              ...headers,
            },
          },
          (response) => {
            const chunks: Buffer[] = [];
            response.on('data', (chunk: Buffer) => chunks.push(chunk));
            response.on('end', () => {
              const headers = new Headers();
              for (const cookie of response.headers['set-cookie'] ?? [])
                headers.append('set-cookie', cookie);
              resolve(
                new Response(Buffer.concat(chunks), { status: response.statusCode, headers }),
              );
            });
            response.on('error', reject);
          },
        );
        request.on('error', reject);
        request.end(JSON.stringify(body));
      });
      for (const c of res.headers.getSetCookie()) {
        const pair = c.split(';')[0];
        cookies.set(pair.split('=')[0], pair);
      }
      return res;
    };
    const rawAdmin = (command: string, input: unknown) => post('learningadmin', { command, input });
    const adminCall = async (command: string, input: unknown) => {
      if (['mutate', 'recover'].includes(command)) {
        const registration = await rawAdmin('register', input);
        if (!registration.ok) return registration;
      }
      return rawAdmin(command, input);
    };
    await execute('UPDATE portal_access_state SET enabled=0 WHERE id=1');
    try {
      expect(await (await rawAdmin('identity', null)).json()).toMatchObject({
        id: ownerId,
        name: 'Synthetic',
      });
      expect((await post('learningverify', { kind: 'register', value: ownerId })).status).toBe(403);
      expect((await post('learningverify', { kind: 'verify', value: other })).status).toBe(403);
      const deniedHeaders: Record<string, string>[] = [
        { 'x-oberon-context': 'portal' },
        { origin: portal },
        { host: 'app.example.test' },
        { 'x-oberon-delegation': randomUUID() },
      ];
      for (const headers of deniedHeaders) {
        expect((await post('learningverify', { kind: 'verify', value: ownerId }, headers)).ok).toBe(
          false,
        );
      }
      cfg.enabled = false;
      expect((await post('learningverify', { kind: 'verify', value: ownerId })).status).toBe(503);
      cfg.enabled = true;
      const verify = async (counter: number, value: string, credential: Buffer) => {
        const id = credential;
        const identity = await rawAdmin('identity', null);
        expect(await identity.json()).toMatchObject({ id: value });
        const begin = await post('learningverify', { kind: 'verify' });
        expect(begin.status).toBe(200);
        const { challenge } = (await begin.json()) as { challenge: string };
        const client = Buffer.from(
          JSON.stringify({ type: 'webauthn.get', challenge, origin: crmOrigin }),
        );
        const auth = Buffer.concat([
          createHash('sha256').update('example.test').digest(),
          Buffer.from([5, 0, 0, 0, counter]),
        ]);
        const signature = sign(
          'sha256',
          Buffer.concat([auth, createHash('sha256').update(client).digest()]),
          key.privateKey,
        );
        const raw = id.toString('base64url');
        const finish = await post('learningfinish', {
          kind: 'verify',
          challenge,
          response: {
            id: raw,
            rawId: raw,
            type: 'public-key',
            clientExtensionResults: {},
            response: {
              authenticatorData: auth.toString('base64url'),
              clientDataJSON: client.toString('base64url'),
              signature: signature.toString('base64url'),
            },
          },
        });
        expect(finish.status).toBe(200);
        const renewed = (await finish.json()) as { proof: string; expiresAt: number };
        expect(renewed.expiresAt).toBeGreaterThan(Date.now());
        proof = renewed.proof;
        const inspection = await adminCall('inspect', input.operation);
        expect(inspection.status).toBe(200);
        expect(await inspection.json()).toEqual({
          state: 'confirmed',
          items: [{ activity_id: 1, class_id: row.id, revision: 1, action: 'create' }],
        });
        expect((await adminCall('resolve', input)).status).toBe(403);
      };
      await verify(1, ownerId, id);
      const target = { activity: 1, id: row.id };
      expect(await (await adminCall('history', target)).json()).toEqual([{ version: 1 }]);
      expect(await (await adminCall('version', { ...target, version: 1 })).json()).toMatchObject({
        title: content.title,
      });
      const block = change(row.id, deleted.revision, 'block');
      expect(await (await adminCall('mutate', block)).json()).toMatchObject({
        blocked: true,
        deleted: true,
      });
      expect(await (await adminCall('resolve', batch)).json()).toEqual({ state: 'obsolete' });
      batch.items[0].expectedRevision++;
      batch.operation = randomUUID();
      const pending = change(row.id, deleted.revision + 1, 'unblock');
      expect((await rawAdmin('register', pending)).status).toBe(200);
      const oldProof = proof;
      await verify(2, ownerId, id);
      expect(
        (
          await post(
            'learningadmin',
            { command: 'inspect', input: input.operation },
            { 'x-oberon-authority': oldProof },
          )
        ).status,
      ).toBe(403);
      expect((await adminCall('mutate', block)).status).toBe(403);
      expect(await (await rawAdmin('resolve', block)).json()).toMatchObject({ state: 'confirmed' });
      expect(await (await rawAdmin('register', pending)).json()).toEqual({
        state: 'pending',
        executable: false,
      });
      expect((await rawAdmin('mutate', pending)).status).toBe(403);
      expect(await (await rawAdmin('cancel', pending)).json()).toEqual({ state: 'cancelled' });
      expect(await (await adminCall('inspect', pending.operation)).json()).toEqual({
        state: 'cancelled',
        items: [],
      });
      expect(await (await adminCall('inspect', block.operation)).json()).toMatchObject({
        state: 'confirmed',
        items: [{ action: 'block' }],
      });
      const firstCookies = new Map(cookies),
        firstProof = proof;
      const second = digest(randomUUID()).toString('hex'),
        secondKey = Buffer.from(randomUUID());
      await execute(
        "INSERT INTO identity_external_accounts(provider,subject,user_id) VALUES ('google','second-learning',?)",
        [other],
      );
      await execute(
        "INSERT INTO identity_sessions(token_hash,user_id,application,created_at,expires_at) VALUES (?,?,'crm',0,?)",
        [digest(second).toString('hex'), other, Date.now() + 3600000],
      );
      await execute('INSERT INTO facilitator_owners(user_id,can_delegate) VALUES (?,0)', [other]);
      await execute('INSERT INTO facilitator_keys VALUES (?,?,?,0,NULL)', [secondKey, other, cose]);
      cookies.clear();
      cookies.set('prisma_identity', 'prisma_identity=' + second);
      proof = '';
      await verify(1, other, secondKey);
      expect((await rawAdmin('cancel', pending)).status).toBe(403);
      expect((await rawAdmin('mutate', pending)).status).toBe(403);
      expect(
        await query('SELECT actor_id FROM facilitator_events WHERE actor_id=? AND event=?', [
          other,
          'inspect.' + input.operation,
        ]),
      ).toHaveLength(1);
      await execute('UPDATE identity_sessions SET revoked_at=1 WHERE token_hash=?', [
        digest(second).toString('hex'),
      ]);
      expect((await adminCall('inspect', input.operation)).status).toBe(401);
      cookies.clear();
      for (const [name, value] of firstCookies) cookies.set(name, value);
      proof = firstProof;
      expect((await adminCall('check', null)).status).toBe(200);
      expect((await adminCall('recover', batch)).status).toBe(200);
      expect(await (await adminCall('resolve', batch)).json()).toMatchObject({
        state: 'confirmed',
        result: [{ blocked: true, deleted: false, publishedVersion: null }],
      });
      const restored = await readLearning(admin, 1, row.id);
      const remove = change(row.id, restored.revision, 'delete');
      expect((await adminCall('mutate', remove)).status).toBe(200);
      batch.items[0].expectedRevision = restored.revision + 1;
      batch.operation = randomUUID();
      await pool.query(
        'CREATE TRIGGER learning_identity_delay BEFORE INSERT ON learning_events FOR EACH ROW DO SLEEP(1.5)',
      );
      try {
        await execute('UPDATE identity_sessions SET expires_at=? WHERE token_hash=?', [
          Date.now() + 1000,
          crm.session,
        ]);
        const started = performance.now();
        expect((await adminCall('recover', batch)).status).toBe(403);
        expect(performance.now() - started).toBeGreaterThanOrEqual(1400);
      } finally {
        await pool.query('DROP TRIGGER learning_identity_delay');
      }
      expect((await readLearning(admin, 1, row.id)).deleted).toBe(true);
      await expect(resolveLearning(admin, 1, batch.operation)).rejects.toMatchObject({
        status: 403,
      });
      expect(
        await query('SELECT state,receipt_id FROM learning_intents WHERE operation_id=?', [
          batch.operation,
        ]),
      ).toEqual([{ state: 'PENDING', receipt_id: null }]);
      expect(
        await query('SELECT operation_id FROM learning_operations WHERE operation_id=?', [
          batch.operation,
        ]),
      ).toHaveLength(0);
      expect(
        await query('SELECT operation_id FROM learning_events WHERE operation_id=?', [
          batch.operation,
        ]),
      ).toHaveLength(0);
    } finally {
      await execute('UPDATE portal_access_state SET enabled=1 WHERE id=1');
      vi.unstubAllEnvs();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  it('serializes revocation before writing and denies expired delegation', async () => {
    const outstanding = create();
    await resolveLearningIntent(personal, outstanding, 'register');
    let release: () => void = () => undefined;
    let locked: () => void = () => undefined;
    const acquired = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const revoke = transaction(async (db) => {
      await query('SELECT id FROM identity_institution WHERE id=1 FOR UPDATE', [], db);
      locked();
      await gate;
      await execute(
        'UPDATE facilitator_assignments SET enabled=0,revision=revision+1 WHERE user_id=? AND activity_id=1',
        [user],
        db,
      );
    });
    await acquired;
    const write = expect(executeLearning(personal, outstanding)).rejects.toMatchObject({
      status: 403,
    });
    release();
    await revoke;
    await write;
    await execute(
      'UPDATE facilitator_assignments SET enabled=1 WHERE user_id=? AND activity_id=1',
      [user],
    );
    await expect(resolveLearningIntent(personal, outstanding, 'cancel')).rejects.toMatchObject({
      status: 403,
    });
    await expect(executeLearning(personal, outstanding)).rejects.toMatchObject({ status: 403 });
    await execute(
      'UPDATE facilitator_delegations SET expires_at=1 WHERE session_id IN (SELECT id FROM facilitator_sessions WHERE digest=?)',
      [digest(ownerToken)],
    );
    await expect(mutateLearning(delegated, create())).rejects.toMatchObject({ status: 403 });
  });

  it('releases the monthly lock and reuses the journal ID after an ambiguous Drive result', async () => {
    await migrate('031.sql');
    const now = new Date('2091-04-15T12:00:00Z');
    const folder = 'qa_backup_folder',
      volume = 'qa_drive_volume',
      id = 'qa_backup_object';
    const hash = 'ab'.repeat(32);
    vi.stubEnv('LEARNING_BACKUP_MONTHLY_ENABLED', 'true');
    vi.stubEnv('LEARNING_DRIVE_BACKUP_FOLDER_ID', folder);
    const config = vi
      .spyOn(drive, 'driveConfig')
      .mockReturnValue({ id: volume, root: 'qa_other_root', path: 'unused' });
    const allocate = vi.spyOn(drive, 'newDriveId').mockResolvedValue(id);
    let ambiguous = true;
    const metadata = vi.spyOn(drive, 'driveMetadata').mockImplementation(async (key) => {
      if (key === folder)
        return {
          id: folder,
          driveId: volume,
          parents: [volume],
          trashed: false,
          mimeType: 'application/vnd.google-apps.folder',
        };
      expect(key).toBe(id);
      if (ambiguous) throw Error('synthetic Drive outage');
      return {
        id,
        driveId: volume,
        parents: [folder],
        trashed: false,
        mimeType: 'application/zip',
        size: '12',
        sha256Checksum: hash,
        appProperties: { oberonBackupMonth: '2091-04', oberonBackupSha256: hash },
      };
    });
    try {
      await expect(monthlyLearningBackup(now)).rejects.toThrow('synthetic Drive outage');
      ambiguous = false;
      await expect(monthlyLearningBackup(now)).resolves.toMatchObject({ id, reused: true });
      expect(allocate).toHaveBeenCalledTimes(1);
      const [lock] = await query(
        "SELECT IS_FREE_LOCK(CONCAT('oberon-bak:',LEFT(SHA2(DATABASE(),256),40))) AS available",
      );
      expect(lock.available).toBe(1);
    } finally {
      metadata.mockRestore();
      allocate.mockRestore();
      config.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
