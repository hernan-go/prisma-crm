import express from 'express';
import { request as httpRequest } from 'node:http';
import { learningContent } from '../shared/learning';
import { once } from 'node:events';
import { hostBoundary } from '../server/portal-host';
import { facilitatorRouter } from '../server/facilitator-http';
import { facilitatorContext, bearerDigest } from '../server/facilitator-store';
import { vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { execute, query, pool, transaction } from '../server/db';
import { migrate } from '../server/migrate';
import { disposableDatabase } from '../server/disposable-database';
import { atomic, issue, digest, crmBinding } from '../server/facilitator-store';
import { changeDelegation } from '../server/facilitator-access';
import {
  mutateLearning,
  readLearning,
  recoverLearning,
  resolveLearning,
  listLearning,
  type LearningAuthority,
} from '../server/learning';
import { deleteCatalog } from '../server/offerings';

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
    const post = (action: string, body: unknown, extra: Record<string, string> = {}) =>
      new Promise<Response>((resolve, reject) => {
        const req = httpRequest(
          {
            hostname: '127.0.0.1',
            port: addr.port,
            path: '/api/facilitators/' + action,
            method: 'POST',
            headers: { ...headers, ...extra },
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
      const first = await post('classcreate', input);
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
  it('serializes revocation before writing and denies expired delegation', async () => {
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
    const write = mutateLearning(personal, create());
    release();
    await revoke;
    await expect(write).rejects.toMatchObject({ status: 403 });
    await execute(
      'UPDATE facilitator_assignments SET enabled=1 WHERE user_id=? AND activity_id=1',
      [user],
    );
    await execute(
      'UPDATE facilitator_delegations SET expires_at=1 WHERE session_id IN (SELECT id FROM facilitator_sessions WHERE digest=?)',
      [digest(ownerToken)],
    );
    await expect(mutateLearning(delegated, create())).rejects.toMatchObject({ status: 403 });
  });
});
