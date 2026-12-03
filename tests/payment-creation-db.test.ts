import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createHash, createHmac, randomUUID, randomBytes } from 'node:crypto';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import * as db from '../server/db';
import { migrate } from '../server/migrate';
import { periodCreate } from '../server/scheduling';
import { membershipAdd } from '../server/memberships';
import { createApp } from '../server/app';
import { testCredentials } from './auth-helper';
import { sessionDigest } from '../server/identity';
import { paymentCreation } from '../server/payment-creation';
import { paymentSchema } from '../shared/domain';
const tokens = Array.from({ length: 3 }, () => randomBytes(32).toString('hex'));
const owners = [randomUUID(), randomUUID()];
const cookie = (idx: number) => 'prisma_identity=' + tokens[idx];
const credential = await testCredentials();
const app = createApp({ ...credential, identityEnabled: true });
const legacy = request.agent(app);
const body = {
  person_id: 1,
  period_id: 0,
  method: 'cash',
  recipient: 'hernan',
  amount: '10',
  date: '2030-01-02',
  notes: 'QA',
};
const post = (key: string, p = body, idx = 0) =>
  request(app).post('/api/payments').set('Cookie', cookie(idx)).set('Idempotency-Key', key).send(p);
const status = (key: string, idx = 0) =>
  request(app)
    .get('/api/payments/creation-status')
    .set('Cookie', cookie(idx))
    .set('Idempotency-Key', key);
let g1Directory: string | undefined;
const order = process.env.N1_SQL_ORDER;
async function apply024() {
  const bytes = await readFile(process.env.N1_RECEIPT_SQL ?? 'server/migrations/024.sql');
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    'a0d053e1c43be985415bec64069284472f1b88bdaba2ad34bcd633376cba381c',
  );
  for (const statement of bytes
    .toString('utf8')
    .split(';')
    .filter((s) => s.trim()))
    await db.pool.query(statement);
  await db.execute("INSERT INTO schema_migrations(name) VALUES ('024.sql')");
}
describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('manual payment creation', () => {
  beforeAll(async () => {
    expect(await db.query('SHOW TABLES')).toHaveLength(1);
    await migrate('023.sql');
    // Reproduce the G1-only inventory without changing the candidate or the receipt suite.
    g1Directory = await mkdtemp(join(tmpdir(), 'oberon-g1-migrations-'));
    await cp('server/migrations', g1Directory, {
      recursive: true,
      filter: (source) => basename(source) !== '024.sql',
    });
    if (order === 'combined') await apply024();
    await db.execute('CREATE TABLE payment_creation_operations(bad INT)');
    await expect(migrate('025.sql', g1Directory)).rejects.toThrow();
    await db.execute("INSERT INTO schema_migrations(name) VALUES ('025.sql')");
    await expect(migrate('025.sql', g1Directory)).rejects.toThrow();
    await db.execute("DELETE FROM schema_migrations WHERE name='025.sql'");
    await db.execute('DROP TABLE payment_creation_operations');
    await migrate('025.sql', g1Directory);
    const history = () =>
      db.query(
        "SELECT name,applied_at FROM schema_migrations WHERE name IN ('024.sql','025.sql') ORDER BY name",
      );
    const original = await history();
    if (order === 'reverse') await apply024();
    await migrate('025.sql', g1Directory);
    const recorded = await history();
    for (const row of original) expect(recorded).toContainEqual(row);
    expect(recorded).toHaveLength(order ? 2 : 1);
    if (order) {
      const [receipt, payment] = recorded;
      expect(
        order === 'combined'
          ? receipt.applied_at <= payment.applied_at
          : payment.applied_at <= receipt.applied_at,
      ).toBe(true);
    }
    for (const [i, owner] of owners.entries()) {
      await db.execute(
        "INSERT INTO identity_users(id,display_name,status) VALUES (?,'QA','enabled')",
        [owner],
      );
      await db.execute("INSERT INTO identity_user_roles(user_id,role) VALUES (?,'admin')", [owner]);
      await db.execute(
        "INSERT INTO identity_external_accounts(provider,subject,user_id) VALUES ('google',?,?)",
        ['qa' + i, owner],
      );
    }
    await db.execute(
      'UPDATE identity_institution SET initialized=1,admin_one=?,admin_two=? WHERE id=1',
      owners,
    );
    for (const [i, t] of tokens.entries())
      await db.execute(
        "INSERT INTO identity_sessions(token_hash,user_id,application,created_at,expires_at) VALUES (?,?,'crm',0,?)",
        [sessionDigest(t), owners[i === 2 ? 1 : 0], Date.now() + 3600000],
      );
    await db.execute(
      "INSERT INTO people(id,nombre,apellido,telefono,phone_normalized,direccion,observaciones,emergency_name,emergency_relationship,emergency_phone,emergency_notes) VALUES (1,'QA','Synthetic','','','','','','','','')",
    );
    body.period_id = (await periodCreate({ year: 2030, month: 1 })).id;
    await membershipAdd(1, body.period_id);
    expect(
      (await legacy.post('/api/auth/login').send({ password: credential.password })).status,
    ).toBe(200);
  });
  afterAll(async () => {
    await db.pool.end();
    if (g1Directory) await rm(g1Directory, { recursive: true, force: true });
  });
  it('rolls back the new account and payment when recording the operation fails', async () => {
    const original = db.execute;
    const spy = vi.spyOn(db, 'execute').mockImplementation((sql, values, conn) => {
      if (sql.startsWith('INSERT INTO payment_creation_operations'))
        throw new Error('synthetic audit failure');
      return original(sql, values, conn);
    });
    try {
      expect((await post(randomUUID())).status).toBe(500);
    } finally {
      spy.mockRestore();
    }
    for (const t of ['payments', 'payment_creation_operations', 'monthly_accounts'])
      expect(await db.query('SELECT * FROM ' + t)).toHaveLength(0);
  });
  it('serializes concurrent requests, recovers a discarded response and preserves balances', async () => {
    const key = randomUUID();
    expect((await status(key)).body).toEqual({ status: 'unconfirmed' });
    const results = await Promise.all([post(key), post(key, { ...body, amount: '10.00' })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(results[0].body).toEqual(results[1].body);
    expect((await post(key, { ...body, notes: 'changed' })).status).toBe(409);
    expect((await status(key, 1)).body).toEqual({ status: 'confirmed', id: results[0].body.id });
    expect((await status(key, 2)).body).toEqual({ status: 'unconfirmed' });
    expect((await post(key, body, 2)).status).toBe(409);
    const lost = randomUUID();
    const connection = await db.pool.getConnection();
    const commit = connection.commit.bind(connection);
    const lostReply = new Error('Synthetic lost COMMIT reply');
    const commitSpy = vi.spyOn(connection, 'commit').mockImplementationOnce(async () => {
      await commit();
      throw lostReply;
    });
    const acquire = vi.spyOn(db.pool, 'getConnection').mockResolvedValueOnce(connection);
    const destroy = vi.spyOn(connection, 'destroy');
    try {
      const actor = {
        kind: 'identity' as const,
        owner: owners[0],
        session: sessionDigest(tokens[0])!,
      };
      await expect(paymentCreation(actor, lost, paymentSchema.parse(body))).rejects.toBe(lostReply);
      expect(destroy).toHaveBeenCalledOnce();
    } finally {
      acquire.mockRestore();
      commitSpy.mockRestore();
      destroy.mockRestore();
    }
    expect((await status(lost)).body.status).toBe('confirmed');
    expect((await post(lost)).body.id).toBe((await status(lost)).body.id);
    expect((await db.query('SELECT SUM(amount) total FROM payments'))[0].total).toBe('20.00');
    await db.execute('UPDATE payments SET amount=15 WHERE id=?', [results[0].body.id]);
    expect((await post(key)).status).toBe(200);
    await db.execute('DELETE FROM payments');
    await db.execute('DELETE FROM monthly_accounts');
    await db.execute('DELETE FROM period_memberships');
    await db.execute("UPDATE periods SET status='closed' WHERE id=?", [body.period_id]);
    expect((await post(key)).body).toEqual(results[0].body);
    expect((await post(randomUUID())).status).toBe(409);
    expect(await db.query('SELECT * FROM payments')).toHaveLength(0);
    await db.execute("UPDATE periods SET status='open' WHERE id=?", [body.period_id]);
    await membershipAdd(1, body.period_id);
  });
  it('rejects conflicting concurrent commands and fails closed with schema drift', async () => {
    const key = randomUUID();
    const responses = await Promise.all([post(key), post(key, { ...body, amount: '11' })]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(
      await db.query('SELECT * FROM payment_creation_operations WHERE operation_id=?', [key]),
    ).toHaveLength(1);
    const before = await db.query('SELECT id FROM payments ORDER BY id');
    await db.execute('ALTER TABLE payment_creation_operations DROP PRIMARY KEY');
    try {
      expect((await post(randomUUID())).status).toBe(503);
      await expect(migrate('025.sql', g1Directory)).rejects.toThrow();
    } finally {
      await db.execute('ALTER TABLE payment_creation_operations ADD PRIMARY KEY(operation_id)');
    }
    expect(await db.query('SELECT id FROM payments ORDER BY id')).toEqual(before);
  });
  it('recovers a lost legacy response after logout without changing financial rows', async () => {
    const key = randomUUID();
    const make = () => legacy.post('/api/payments').set('Idempotency-Key', key).send(body);
    const legacyStatus = () =>
      legacy.get('/api/payments/creation-status').set('Idempotency-Key', key);
    const created = await make();
    expect(created.status).toBe(201);
    const financial = () => db.query('SELECT id, amount, account_id FROM payments ORDER BY id');
    const before = await financial();
    expect((await legacy.post('/api/payments').send(body)).status).toBe(400);
    expect(
      (
        await legacy
          .post('/api/payments')
          .set('Idempotency-Key', key + ',' + key)
          .send(body)
      ).status,
    ).toBe(400);
    expect((await legacyStatus().set('Cookie', cookie(0))).status).toBe(409);
    expect((await status(key)).body).toEqual({ status: 'unconfirmed' });
    expect((await post(key)).status).toBe(409);
    await legacy.post('/api/auth/logout');
    expect((await make()).status).toBe(401);
    await legacy.post('/api/auth/login').send({ password: credential.password });
    expect((await legacyStatus()).body).toEqual({ status: 'confirmed', id: created.body.id });
    const replay = await make();
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(created.body);
    expect(await financial()).toEqual(before);
  });
  it('cancels under another legacy session and rejects delayed creation and stale sessions', async () => {
    const another = request.agent(app);
    const key = randomUUID();
    const endpoint = '/api/payments/creation-cancellation';
    const before = await db.query('SELECT id, amount, account_id FROM payments ORDER BY id');
    const login = await another.post('/api/auth/login').send({ password: credential.password });
    expect(login.status).toBe(200);
    const oldCookie = String(login.headers['set-cookie'][0]).split(';')[0];
    expect(
      (await another.post(endpoint).set('Idempotency-Key', key).send({ cancel: true })).body,
    ).toEqual({ status: 'cancelled' });
    expect(
      (await legacy.post('/api/payments').set('Idempotency-Key', key).send(body)).body.details.code,
    ).toBe('PAYMENT_OPERATION_CANCELLED');
    expect((await status(key)).body).toEqual({ status: 'unconfirmed' });
    expect((await post(key)).status).toBe(409);
    await another.post('/api/auth/logout');
    const check = () =>
      request(app).get('/api/payments/creation-status').set('Idempotency-Key', key);
    expect((await check().set('Cookie', oldCookie)).status).toBe(401);
    expect((await check()).status).toBe(401);
    const revokedSession = createHmac('sha256', credential.secret)
      .update(credential.hash + oldCookie.split('=')[1])
      .digest('hex');
    await expect(
      paymentCreation({ kind: 'legacy', owner: 'shared-admin', session: revokedSession }, key),
    ).rejects.toMatchObject({ status: 401 });
    const expired = await another.post('/api/auth/login').send({ password: credential.password });
    const expiredCookie = String(expired.headers['set-cookie'][0]).split(';')[0];
    const token = expiredCookie.split('=')[1];
    const session = createHmac('sha256', credential.secret)
      .update(credential.hash + token)
      .digest('hex');
    const changed = await db.execute('UPDATE admin_sessions SET expires_at=0 WHERE token_hash=?', [
      session,
    ]);
    expect(changed.affectedRows).toBe(1);
    expect((await check().set('Cookie', expiredCookie)).status).toBe(401);
    await expect(
      paymentCreation({ kind: 'legacy', owner: 'shared-admin', session }, key),
    ).rejects.toMatchObject({ status: 401 });
    expect(await db.query('SELECT id, amount, account_id FROM payments ORDER BY id')).toEqual(
      before,
    );
  });
  it('cancels permanently before creation and recovers a lost cancellation response', async () => {
    const key = randomUUID();
    const cancel = () =>
      request(app)
        .post('/api/payments/creation-cancellation')
        .set('Cookie', cookie(0))
        .set('Idempotency-Key', key)
        .send({ cancel: true });
    const before = await db.query('SELECT id FROM payments ORDER BY id');
    expect((await cancel()).body).toEqual({ status: 'cancelled' });
    const stored = await db.query(
      'SELECT * FROM payment_creation_operations WHERE operation_id=?',
      [key],
    );
    expect((await cancel()).body).toEqual({ status: 'cancelled' });
    expect(
      await db.query('SELECT * FROM payment_creation_operations WHERE operation_id=?', [key]),
    ).toEqual(stored);
    expect((await status(key)).body).toEqual({ status: 'cancelled' });
    expect((await post(key)).body.details.code).toBe('PAYMENT_OPERATION_CANCELLED');
    expect(await db.query('SELECT id FROM payments ORDER BY id')).toEqual(before);
  });
  it('returns the historical confirmation when creation wins and rejects another owner', async () => {
    const key = randomUUID();
    const payment = await post(key);
    const cancel = (idx: number) =>
      request(app)
        .post('/api/payments/creation-cancellation')
        .set('Cookie', cookie(idx))
        .set('Idempotency-Key', key)
        .send({ cancel: true });
    expect((await cancel(1)).body).toEqual({ status: 'confirmed', id: payment.body.id });
    expect((await cancel(2)).status).toBe(409);
    expect((await post(key)).body.id).toBe(payment.body.id);
    const second = await post(randomUUID());
    expect(second.body.id).not.toBe(payment.body.id);
  });
  it.each([false, true])(
    'serializes overlapping creation and cancellation; cancellation first=%s',
    async (cancelFirst) => {
      const key = randomUUID();
      const actor = {
        kind: 'identity' as const,
        owner: owners[0],
        session: sessionDigest(tokens[0])!,
      };
      const before = await db.query('SELECT id FROM payments ORDER BY id');
      let release!: () => void;
      let locked!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const hasLock = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const original = db.query;
      let held = false;
      const spy = vi.spyOn(db, 'query').mockImplementation(async (sql, values, connection) => {
        const result = await original(sql, values, connection);
        if (!held && sql.includes('FROM payment_creation_operations WHERE operation_id=')) {
          held = true;
          locked();
          await gate;
        }
        return result;
      });
      const create = () => paymentCreation(actor, key, paymentSchema.parse(body));
      const cancel = () => paymentCreation(actor, key, undefined, true);
      try {
        const first = cancelFirst ? cancel() : create();
        await hasLock;
        let requested!: () => void;
        const competingLock = new Promise<void>((resolve) => {
          requested = resolve;
        });
        const acquire = db.pool.getConnection.bind(db.pool);
        const connectionSpy = vi.spyOn(db.pool, 'getConnection').mockImplementation(async () => {
          const connection = await acquire();
          const query = connection.query.bind(connection);
          connection.query = new Proxy(query, {
            apply(target, thisArg, args) {
              const pending = Reflect.apply(target, thisArg, args);
              if (typeof args[0] === 'string' && args[0].includes('GET_LOCK')) {
                connection.query = query;
                requested();
              }
              return pending;
            },
          });
          return connection;
        });
        const second = cancelFirst ? create().catch((e: unknown) => e) : cancel();
        try {
          await competingLock;
        } finally {
          connectionSpy.mockRestore();
        }
        release();
        const [winner, follower] = await Promise.all([first, second]);
        expect(winner?.status).toBe(cancelFirst ? 'cancelled' : 'confirmed');
        if (cancelFirst) {
          expect(follower).toMatchObject({ details: { code: 'PAYMENT_OPERATION_CANCELLED' } });
          expect(await db.query('SELECT id FROM payments ORDER BY id')).toEqual(before);
        } else {
          expect(follower).toMatchObject({
            status: 'confirmed',
            id: winner?.status === 'confirmed' ? winner.id : 0,
          });
          expect(await db.query('SELECT id FROM payments')).toHaveLength(before.length + 1);
        }
        expect(
          await db.query('SELECT * FROM payment_creation_operations WHERE operation_id=?', [key]),
        ).toHaveLength(1);
      } finally {
        release();
        spy.mockRestore();
      }
    },
  );
  it('requires explicit cancellation and effective authority without exposing another operation', async () => {
    const key = randomUUID();
    const endpoint = () =>
      request(app).post('/api/payments/creation-cancellation').set('Idempotency-Key', key);
    expect((await endpoint().send({ cancel: true })).status).toBe(401);
    expect((await endpoint().set('Cookie', cookie(0)).send({})).status).toBe(400);
    expect(
      await db.query('SELECT * FROM payment_creation_operations WHERE operation_id=?', [key]),
    ).toHaveLength(0);
    await db.execute("DELETE FROM identity_user_roles WHERE user_id=? AND role='admin'", [
      owners[0],
    ]);
    try {
      await expect(
        paymentCreation(
          { kind: 'identity', owner: owners[0], session: sessionDigest(tokens[0])! },
          key,
          undefined,
          true,
        ),
      ).rejects.toMatchObject({ status: 403 });
    } finally {
      await db.execute("INSERT INTO identity_user_roles(user_id,role) VALUES (?,'admin')", [
        owners[0],
      ]);
    }
  });
  it('enforces terminal consistency and detects disabled constraints', async () => {
    const base = [randomUUID(), 'identity', owners[0]];
    await expect(
      db.execute(
        "INSERT INTO payment_creation_operations(operation_id,owner_kind,owner_ref,status) VALUES (?,?,?,'confirmed')",
        base,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        "INSERT INTO payment_creation_operations(operation_id,owner_kind,owner_ref,status,original_payment_id) VALUES (?,?,?,'cancelled',1)",
        base,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        "INSERT INTO payment_creation_operations(operation_id,owner_kind,owner_ref,status,original_payment_id,canonical_version,request_hash) VALUES (?,?,?,'confirmed',1,1,?)",
        [...base, 'z'.repeat(64)],
      ),
    ).rejects.toThrow();
    await db.execute(
      'ALTER TABLE payment_creation_operations ALTER CHECK payment_operation_terminal NOT ENFORCED',
    );
    try {
      expect((await status(randomUUID())).status).toBe(503);
      await expect(migrate('025.sql', g1Directory)).rejects.toThrow();
    } finally {
      await db.execute(
        'ALTER TABLE payment_creation_operations ALTER CHECK payment_operation_terminal ENFORCED',
      );
    }
  });
  it('rechecks expiry and a competing revocation under the session lock', async () => {
    const session = sessionDigest(tokens[0])!;
    const key = randomUUID();
    const actor = { kind: 'identity' as const, owner: owners[0], session };
    const conn = await db.pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('UPDATE identity_sessions SET revoked_at=? WHERE token_hash=?', [
        Date.now(),
        session,
      ]);
      let started!: () => void;
      const readingSession = new Promise<void>((resolve) => {
        started = resolve;
      });
      const original = db.query;
      const spy = vi.spyOn(db, 'query').mockImplementation((sql, values, connection) => {
        if (sql.includes('AS live,revoked_at FROM identity_sessions')) started();
        return original(sql, values, connection);
      });
      try {
        const blocked = expect(
          paymentCreation(actor, key, paymentSchema.parse(body)),
        ).rejects.toMatchObject({ status: 403 });
        await readingSession;
        await conn.commit();
        await blocked;
      } finally {
        spy.mockRestore();
      }
    } finally {
      conn.release();
    }
    expect((await status(key)).status).toBe(401);
    await expect(paymentCreation(actor, key, undefined, true)).rejects.toMatchObject({
      status: 403,
    });
    await db.execute('UPDATE identity_sessions SET expires_at=1 WHERE token_hash=?', [
      sessionDigest(tokens[1]),
    ]);
    expect((await post(key, body, 1)).status).toBe(401);
    expect(
      await db.query('SELECT operation_id FROM payment_creation_operations WHERE operation_id=?', [
        key,
      ]),
    ).toHaveLength(0);
  });
});
