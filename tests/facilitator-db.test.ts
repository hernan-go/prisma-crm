import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { disposableDatabase } from '../server/disposable-database';
import { execute, pool, query } from '../server/db';
import { migrate } from '../server/migrate';
import request from 'supertest';
import express from 'express';
import { activitySave } from '../server/services';
import { deleteCatalog, instructorSave } from '../server/offerings';
import { vi } from 'vitest';
import { createApp } from '../server/app';
import { createHmac, randomUUID } from 'node:crypto';
import { administer as administerCRM, changePassword, login } from '../server/facilitator-accounts';
import {
  changeDelegation as changeDelegationWithProof,
  withActivity,
} from '../server/facilitator-access';
import { begin, finish, supervise } from '../server/facilitator-webauthn';
import {
  atomic,
  audit,
  crmBinding,
  digest,
  issue,
  logout,
  mutationOperation,
  session,
} from '../server/facilitator-store';

describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('facilitator isolated MySQL', () => {
  beforeAll(async () => {
    expect(process.env.DB_NAME).toBe(disposableDatabase());
    expect(await query('SHOW TABLES')).toHaveLength(1);
    await migrate('025.sql');
    await execute('CREATE TABLE facilitator_sessions (id INT)');
    await expect(migrate('026.sql')).rejects.toThrow('parcial');
    await execute('DROP TABLE facilitator_sessions');
    await migrate('026.sql');
    await migrate('026.sql');
  });
  afterAll(async () => {
    await pool.end();
  });
  it('registers the additive migration once and preserves closed admissions', async () => {
    expect(await query("SELECT name FROM schema_migrations WHERE name='026.sql'")).toHaveLength(1);
    expect(await query('SELECT enabled,admissions_open FROM portal_access_state')).toEqual([
      { enabled: 0, admissions_open: 0 },
    ]);
  });
  it('isolates grants, revokes personal sessions and preserves only authorized delegation', async () => {
    const admin = randomUUID();
    await execute(
      "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Synthetic owner','enabled')",
      [admin],
    );
    await execute("INSERT INTO identity_user_roles VALUES (?,'admin')", [admin]);
    await execute('UPDATE identity_institution SET initialized=1,admin_one=? WHERE id=1', [admin]);
    await expect(atomic(async () => true)).rejects.toMatchObject({ status: 503 });
    // Synthetic open-state fixture, restricted to the accredited disposable instance.
    await execute('UPDATE portal_access_state SET pilot_sealed=1,enabled=1 WHERE id=1');
    await execute('INSERT INTO facilitator_owners(user_id,can_delegate) VALUES (?,1)', [admin]);
    await execute("INSERT INTO instructors(id,name) VALUES (1,'One'),(2,'Two')");
    await execute(
      "INSERT INTO activities(id,name,mode) VALUES (1,'First','group'),(2,'Second','group')",
    );
    const crm = { kind: 'legacy', owner: 'shared-admin', session: 'a'.repeat(64) } as const;
    await execute('INSERT INTO admin_sessions VALUES (?,?)', [crm.session, Date.now() + 60000]);
    const proof = randomUUID();
    const owner = await atomic(async (db) => {
      const token = await issue(db, admin, 'owner', 1, '');
      await execute(
        'UPDATE facilitator_sessions SET authority_proof=?,crm_binding=? WHERE digest=?',
        [digest(proof), await crmBinding(db, crm, admin), digest(token)],
        db,
      );
      return token;
    });
    const administer = (token: string, raw: unknown) => administerCRM(token, raw, proof, crm);
    const changeDelegation = (token: string, raw: unknown) =>
      changeDelegationWithProof(token, raw, proof);
    const password = randomUUID();
    const create = {
      kind: 'create',
      operation: randomUUID(),
      user: null,
      name: 'One',
      instructor: 1,
      email: 'one@example.org',
      password,
    };
    await expect(administer('', create)).rejects.toMatchObject({ status: 403 });
    const { user } = await administer(owner, create);
    await expect(
      administer(owner, {
        ...create,
        operation: randomUUID(),
        instructor: 2,
        email: 'ONE@example.org',
      }),
    ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    const second = await administer(owner, {
      ...create,
      operation: randomUUID(),
      instructor: 2,
      email: 'two@example.org',
    });
    const assign = { kind: 'assign', user, activity: 1, enabled: true, operation: randomUUID() };
    await administer(owner, assign);
    await administer(owner, { ...assign, user: second.user, activity: 2, operation: randomUUID() });
    const personal = await login({ email: create.email, password }, '');
    const read = (token: string, delegation: string | null, activity: number) =>
      withActivity(token, delegation, activity, async (_db, scope) => scope);
    expect((await read(personal, null, 1)).effective).toBe(user);
    await expect(read(personal, null, 2)).rejects.toMatchObject({ status: 403 });
    const next = randomUUID();
    await changePassword(personal, { current: password, password: next, operation: randomUUID() });
    await expect(read(personal, null, 1)).rejects.toMatchObject({ status: 403 });
    const fresh = await login({ email: create.email, password: next }, '');
    await administer(owner, {
      kind: 'reset',
      user,
      password: randomUUID(),
      operation: randomUUID(),
    });
    await expect(atomic((db) => session(db, fresh, 'personal'))).rejects.toMatchObject({
      status: 403,
    });
    const tab = await atomic((db) => issue(db, admin, 'owner', 1, ''));
    await execute('UPDATE facilitator_sessions SET authority_proof=? WHERE digest=?', [
      digest(proof),
      digest(tab),
    ]);
    const started = await changeDelegation(tab, {
      kind: 'start',
      user,
      activity: 1,
      operation: randomUUID(),
    });
    if (!('id' in started) || !started.id) throw new Error('Missing delegated context');
    const context = started.id;
    await expect(administer(tab, assign)).rejects.toMatchObject({ status: 403 });
    await expect(read(owner, context, 1)).rejects.toMatchObject({ status: 403 });
    await administer(owner, { kind: 'suspend', user, enabled: true, operation: randomUUID() });
    expect(await read(tab, context, 1)).toMatchObject({ actor: admin, effective: user });
    await expect(read(owner, context, 2)).rejects.toMatchObject({ status: 403 });
    await Promise.allSettled([
      changeDelegation(tab, { kind: 'renew', id: context, operation: randomUUID() }),
      administer(owner, { ...assign, enabled: false, operation: randomUUID() }),
    ]).then((results) => expect(results[1].status).toBe('fulfilled'));
    await expect(read(owner, context, 1)).rejects.toMatchObject({ status: 403 });
    await administer(owner, { ...assign, operation: randomUUID() });
    await expect(read(owner, context, 1)).rejects.toMatchObject({ status: 403 });
    await expect(read(tab, context, 1)).rejects.toMatchObject({ status: 403 });
    const renewed = await changeDelegation(tab, {
      kind: 'start',
      user,
      activity: 1,
      operation: randomUUID(),
    });
    if (!('id' in renewed)) throw Error('Missing window');
    const id = renewed.id;
    const race = await Promise.allSettled([
      changeDelegation(tab, { kind: 'renew', id, operation: randomUUID() }),
      administer(owner, {
        kind: 'revokeDelegation',
        user,
        delegation: id,
        operation: randomUUID(),
      }),
    ]);
    expect(race[1].status).toBe('fulfilled');
    await expect(read(tab, id, 1)).rejects.toMatchObject({ status: 403 });
    const expiring = await changeDelegation(tab, {
      kind: 'start',
      user,
      activity: 1,
      operation: randomUUID(),
    });
    if (!('id' in expiring)) throw Error('Missing window');
    await execute('UPDATE facilitator_delegations SET expires_at=0 WHERE id=?', [expiring.id]);
    await expect(
      changeDelegation(tab, { kind: 'renew', id: expiring.id, operation: randomUUID() }),
    ).rejects.toMatchObject({ status: 403 });
    const another = await changeDelegation(tab, {
      kind: 'start',
      user,
      activity: 1,
      operation: randomUUID(),
    });
    if (!('id' in another)) throw Error('Missing window');
    expect(another.id).not.toBe(expiring.id);
    await logout(tab, 'owner');
    await expect(read(tab, another.id!, 1)).rejects.toMatchObject({ status: 403 });
    const credentials = { email: 'two@example.org', password };
    const one = await login(credentials, '');
    const two = await login(credentials, '');
    const first = await atomic((db) => session(db, one, 'personal'));
    await administer(owner, {
      kind: 'revoke',
      user: second.user,
      session: first.id,
      operation: randomUUID(),
    });
    await expect(read(one, null, 2)).rejects.toMatchObject({ status: 403 });
    expect((await read(two, null, 2)).effective).toBe(second.user);
    const operation = randomUUID();
    const write = () =>
      withActivity(two, null, 2, (db, scope) =>
        audit(db, scope.actor, 'synthetic.write', scope.effective, 2, null, operation),
      );
    const results = await Promise.allSettled([
      write(),
      administer(owner, {
        ...assign,
        user: second.user,
        activity: 2,
        enabled: false,
        operation: randomUUID(),
      }),
    ]);
    expect(results[1].status).toBe('fulfilled');
    expect(
      await query('SELECT event FROM facilitator_events WHERE operation_id=?', [operation]),
    ).toHaveLength(results[0].status === 'fulfilled' ? 1 : 0);
    await expect(write()).rejects.toMatchObject({ status: 403 });
    const concurrent = await Promise.allSettled([
      login(credentials, ''),
      administer(owner, {
        kind: 'reset',
        user: second.user,
        password: randomUUID(),
        operation: randomUUID(),
      }),
    ]);
    expect(concurrent[1].status).toBe('fulfilled');
    if (concurrent[0].status === 'fulfilled') {
      const stale = concurrent[0].value;
      await expect(atomic((db) => session(db, stale, 'personal'))).rejects.toMatchObject({
        status: 403,
      });
    }
    await expect(administer(owner, { ...assign, enabled: false })).rejects.toMatchObject({
      code: 'ER_DUP_ENTRY',
    });
    expect(
      await query('SELECT enabled FROM facilitator_assignments WHERE user_id=? AND activity_id=1', [
        user,
      ]),
    ).toEqual([{ enabled: 1 }]);
    await logout(owner, 'owner');
    await expect(administer(owner, assign)).rejects.toMatchObject({ status: 403 });
  }, 30000);
  it('keeps participant, pilot, shared and reinforced HTTP authorities separate', async () => {
    const origin = 'http://localhost:5173';
    vi.stubEnv('FACILITATOR_ENABLED', 'true');
    vi.stubEnv('APP_URL', origin);
    vi.stubEnv('FACILITATOR_ORIGIN', origin);
    vi.stubEnv('FACILITATOR_RP_ID', 'localhost');
    try {
      const hash = 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128);
      const secret = 'c'.repeat(64);
      const crmToken = 'e'.repeat(64);
      const crmKey = createHmac('sha256', secret)
        .update(hash + crmToken)
        .digest('hex');
      const crm = { kind: 'legacy', owner: 'shared-admin', session: crmKey } as const;
      const app = express();
      app.use((req, res, next) => {
        if (req.get('X-QA-Lose-Response') === '1') {
          res.json = () => {
            res.destroy();
            return res;
          };
        }
        next();
      });
      app.use(createApp({ identityEnabled: true, hash, secret }, {}, {}, false, false));
      const tab = randomUUID();
      const post = (action: string) =>
        request(app)
          .post('/api/facilitators/' + action)
          .set('Origin', origin)
          .set('X-Oberon-Request', '1')
          .set('X-Oberon-Tab', tab);
      const [{ admin_one: user }] = await query<{ admin_one: string }>(
        'SELECT admin_one FROM identity_institution',
      );
      const actor = await atomic((db) => issue(db, user, 'owner', 1, ''));
      const proof = randomUUID();
      await execute('UPDATE facilitator_sessions SET authority_proof=? WHERE digest=?', [
        digest(proof),
        digest(actor),
      ]);
      const cookie = 'oberon_facilitator_owner_' + tab + '=' + actor;
      await post('profiles')
        .set('Cookie', cookie)
        .set('X-Oberon-Authority', proof)
        .send({})
        .expect(200);
      await post('profiles')
        .set('Cookie', cookie)
        .set('X-Oberon-Tab', randomUUID())
        .set('X-Oberon-Authority', proof)
        .send({})
        .expect(403);
      await post('admin').set('Cookie', cookie).send({}).expect(401);
      const crmCookie = 'prisma_admin=' + crmToken;
      const crmPost = (action: string, cookies = cookie + '; ' + crmCookie) =>
        post(action).set('X-Oberon-Context', 'crm').set('Cookie', cookies);
      const change = {
        operation: randomUUID(),
        kind: 'suspend',
        user: randomUUID(),
        enabled: true,
      };
      await execute('INSERT INTO admin_sessions VALUES (?,?)', [crmKey, Date.now() + 60000]);
      await crmPost('admin', crmCookie).send(change).expect(403);
      await crmPost('admin').set('X-Oberon-Authority', proof).send(change).expect(403);
      const bound = await atomic((db) => crmBinding(db, crm, user));
      await execute('UPDATE facilitator_sessions SET crm_binding=? WHERE digest=?', [
        bound,
        digest(actor),
      ]);
      await crmPost('profiles').set('X-Oberon-Authority', proof).send({}).expect(200);
      await post('profiles')
        .set('Cookie', cookie)
        .set('X-Oberon-Authority', proof)
        .send({})
        .expect(403);
      const [{ user_id: profile }] = await query<{ user_id: string }>(
        'SELECT user_id FROM facilitator_profiles WHERE instructor_id=2',
      );
      const reset = {
        operation: randomUUID(),
        kind: 'reset',
        user: profile,
        password: randomUUID(),
      };
      const authority = (action: string) => crmPost(action).set('X-Oberon-Authority', proof);
      await expect(authority('admin').set('X-QA-Lose-Response', '1').send(reset)).rejects.toThrow();
      const intent = { scope: 'admin', operation: reset.operation };
      await expect(
        authority('operation').set('X-QA-Lose-Response', '1').send(intent),
      ).rejects.toThrow();
      await authority('operation').send(intent).expect(200, { state: 'confirmed' });
      expect(mutationOperation(user, 'admin', reset.operation)).not.toBe(
        mutationOperation(profile, 'admin', reset.operation),
      );
      expect(mutationOperation(user, 'admin', reset.operation)).not.toBe(
        mutationOperation(user, 'delegation', reset.operation),
      );
      const [revision] = await query<{ credential_revision: number }>(
        'SELECT credential_revision FROM facilitator_profiles WHERE user_id=?',
        [profile],
      );
      await authority('admin').send(reset).expect(409);
      expect(
        await query('SELECT credential_revision FROM facilitator_profiles WHERE user_id=?', [
          profile,
        ]),
      ).toEqual([revision]);
      expect(
        await query('SELECT event FROM facilitator_events WHERE operation_id=?', [
          mutationOperation(user, 'admin', reset.operation),
        ]),
      ).toEqual([{ event: 'profile.reset' }]);
      const cancelled = { ...intent, operation: randomUUID() };
      await authority('operation').send(cancelled).expect(200, { state: 'unknown' });
      await authority('operation')
        .send({ ...cancelled, cancel: true })
        .expect(200, { state: 'cancelled' });
      await authority('admin')
        .send({ ...reset, operation: cancelled.operation })
        .expect(409);
      const signedIn = await post('login')
        .send({ email: 'two@example.org', password: reset.password })
        .expect(200);
      const personal = signedIn.headers['set-cookie'][0].split(';')[0];
      await post('me').set('Cookie', personal).send({}).expect(200);
      await post('me')
        .set('Cookie', personal)
        .set('X-Oberon-Tab', randomUUID())
        .send({})
        .expect(403);
      await post('logout').set('Cookie', personal).send({ kind: 'personal' }).expect(200);
      await post('me').set('Cookie', personal).send({}).expect(403);
      const abandoned = randomUUID();
      const abandonedToken = await atomic((db) =>
        issue(db, profile, 'personal', revision.credential_revision, ''),
      );
      const abandonedCookie = 'oberon_facilitator_personal_' + abandoned + '=' + abandonedToken;
      const abandonedRequest = () =>
        post('me').set('Cookie', abandonedCookie).set('X-Oberon-Tab', abandoned).send({});
      await abandonedRequest().expect(200);
      await post('reclaim')
        .set('Cookie', abandonedCookie)
        .send({ contexts: [digest(randomUUID()).toString('hex')] })
        .expect(403);
      const reclaimed = await post('reclaim')
        .set('Cookie', abandonedCookie)
        .send({ contexts: [digest(abandoned).toString('hex')] })
        .expect(200);
      expect(reclaimed.headers['set-cookie']).toHaveLength(3);
      await abandonedRequest().expect(403);
      const occupied = Array.from(
        { length: 6 },
        () => 'oberon_facilitator_personal_' + randomUUID() + '=' + actor,
      ).join('; ');
      const limit = await post('login').set('Cookie', occupied).send({}).expect(429);
      expect(limit.body.contexts).toHaveLength(6);
      expect(limit.body.contexts.every((value: string) => /^[0-9a-f]{64}$/.test(value))).toBe(true);
      await execute('UPDATE admin_sessions SET expires_at=0 WHERE token_hash=?', [crmKey]);
      await crmPost('profiles').set('X-Oberon-Authority', proof).send({}).expect(401);
      await execute('UPDATE admin_sessions SET expires_at=? WHERE token_hash=?', [
        Date.now() + 60000,
        crmKey,
      ]);
      await request(app)
        .post('/api/auth/logout')
        .set('Origin', origin)
        .set('Cookie', crmCookie)
        .send({})
        .expect(200);
      await crmPost('profiles').set('X-Oberon-Authority', proof).send({}).expect(401);
      await expect(administerCRM(actor, change, proof, crm)).rejects.toMatchObject({ status: 401 });
      await execute('UPDATE facilitator_sessions SET crm_binding=NULL WHERE digest=?', [
        digest(actor),
      ]);
      await post('profiles')
        .set('Cookie', cookie)
        .set('X-Oberon-Authority', proof)
        .set('X-Oberon-Delegation', randomUUID())
        .send({})
        .expect(403);
      await post('me').set('Cookie', cookie).send({}).expect(403);
      await post('available').set('Origin', 'https://other.example').send({}).expect(403);
      for (const url of [
        '/api/education-access/people?q=One',
        '/api/portal/auth/session',
        '/api/payments',
      ]) {
        const result = await request(app)
          .get(url)
          .set('Cookie', cookie)
          .set('X-Oberon-Authority', proof);
        expect(result.status).toBeGreaterThanOrEqual(400);
      }
      const password = randomUUID();
      const unknown = await post('login')
        .send({ email: 'absent@example.org', password })
        .expect(401);
      const invalid = await post('login').send({ email: 'two@example.org', password }).expect(401);
      expect(invalid.body).toEqual(unknown.body);
      for (let i = 0; i < 8; i++) await post('login').send({ email: 'invalid' }).expect(401);
      await post('login').send({ email: 'invalid' }).expect(429);
      await execute('UPDATE portal_access_state SET emergency_epoch=emergency_epoch+1 WHERE id=1');
      await post('profiles')
        .set('Cookie', cookie)
        .set('X-Oberon-Authority', proof)
        .send({})
        .expect(403);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it('keeps historical catalog references while closing archived or inactive access', async () => {
    const [{ admin_one: admin }] = await query<{ admin_one: string }>(
      'SELECT admin_one FROM identity_institution',
    );
    const [{ user_id: user, credential_revision: revision }] = await query<{
      user_id: string;
      credential_revision: number;
    }>('SELECT user_id,credential_revision FROM facilitator_profiles WHERE instructor_id=2');
    await execute(
      'UPDATE facilitator_assignments SET enabled=1 WHERE user_id=? AND activity_id=2',
      [user],
    );
    const token = await atomic((db) => issue(db, user, 'personal', revision, ''));
    const owner = await atomic((db) => issue(db, admin, 'owner', 1, ''));
    const proof = randomUUID();
    await execute('UPDATE facilitator_sessions SET authority_proof=? WHERE digest=?', [
      digest(proof),
      digest(owner),
    ]);
    const window = await changeDelegationWithProof(
      owner,
      { kind: 'start', user, activity: 2, operation: randomUUID() },
      proof,
    );
    if (!('id' in window) || !window.id) throw Error('Missing window');
    const delegationId = window.id;
    await activitySave({ name: 'Second', active: false, mode: 'group', days: [] }, 2);
    await expect(withActivity(token, null, 2, async () => true)).rejects.toMatchObject({
      status: 403,
    });
    await expect(withActivity(owner, delegationId, 2, async () => true)).rejects.toMatchObject({
      status: 403,
    });
    await expect(deleteCatalog('activities', 2)).rejects.toMatchObject({ status: 409 });
    await expect(deleteCatalog('instructors', 2)).rejects.toMatchObject({ status: 409 });
    await activitySave({ name: 'Second', active: true, mode: 'group', days: [] }, 2);
    await expect(withActivity(owner, delegationId, 2, async () => true)).rejects.toMatchObject({
      status: 403,
    });
    await expect(withActivity(token, null, 2, async () => true)).resolves.toBe(true);
    await instructorSave({ name: 'Two', active: false }, 2);
    await expect(withActivity(token, null, 2, async () => true)).rejects.toMatchObject({
      status: 403,
    });
    expect(
      await query('SELECT enabled FROM facilitator_assignments WHERE user_id=? AND activity_id=2', [
        user,
      ]),
    ).toEqual([{ enabled: 1 }]);
  });
  it('serializes supervised tickets, rejects wrong binding, expiry, replay and logout', async () => {
    const [{ admin_one: user }] = await query<{ admin_one: string }>(
      'SELECT admin_one FROM identity_institution',
    );
    const second = randomUUID();
    await execute(
      "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Other owner','enabled')",
      [second],
    );
    await execute("INSERT INTO identity_user_roles VALUES (?,'admin')", [second]);
    await execute('UPDATE identity_institution SET admin_two=? WHERE id=1', [second]);
    const identityBefore = await query('SELECT * FROM identity_institution');
    const linksBefore = await query('SELECT * FROM identity_instructor_links');
    const confirmation = (operator = user) => ({
      operator,
      evidence: randomUUID(),
      database: disposableDatabase(),
      serverUUID: process.env.TEST_DB_SERVER_UUID!,
    });
    const own = confirmation();
    const other = confirmation(second);
    await supervise(user, 'revoke', false, other);
    await expect(supervise(user, 'revoke', false, other)).rejects.toMatchObject({
      code: 'ER_DUP_ENTRY',
    });
    expect(await query('SELECT * FROM identity_institution')).toEqual(identityBefore);
    expect(await query('SELECT * FROM identity_instructor_links')).toEqual(linksBefore);
    const rp = { origin: 'http://localhost:5173', rpID: 'localhost' };
    const browser = randomUUID();
    const ticket = await supervise(user, 'enroll', true, own);
    expect(
      await query(
        'SELECT actor_id,effective_id,event,authority_method,evidence_id FROM facilitator_events WHERE evidence_id IN (?,?) ORDER BY event',
        [own.evidence, other.evidence],
      ),
    ).toEqual([
      {
        actor_id: user,
        effective_id: user,
        event: 'supervised.enroll.delegate',
        authority_method: 'human_confirmation',
        evidence_id: own.evidence,
      },
      {
        actor_id: second,
        effective_id: user,
        event: 'supervised.revoke',
        authority_method: 'human_confirmation',
        evidence_id: other.evidence,
      },
    ]);
    const starts = await Promise.allSettled([
      begin(rp, 'register', ticket!, browser),
      begin(rp, 'register', ticket!, browser),
    ]);
    expect(starts.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
    const start = starts.find((s) => s.status === 'fulfilled');
    if (!start) throw Error('Missing challenge');
    if (!('challenge' in start.value)) throw Error('Missing challenge');
    const value = start.value.challenge;
    await expect(finish(rp, 'register', value, 'other', '', {})).rejects.toMatchObject({
      status: 403,
    });
    expect(
      await query('SELECT consumed_at FROM facilitator_challenges WHERE digest=?', [digest(value)]),
    ).toEqual([{ consumed_at: null }]);
    await Promise.allSettled([
      finish(rp, 'register', value, browser, '', {}),
      logout('', 'owner', browser),
    ]);
    await expect(finish(rp, 'register', value, browser, '', {})).rejects.toMatchObject({
      status: 403,
    });
    const expired = await supervise(user, 'enroll', true, confirmation());
    await execute('UPDATE facilitator_challenges SET expires_at=0 WHERE digest=?', [
      digest(expired!),
    ]);
    await expect(begin(rp, 'register', expired!, browser)).rejects.toMatchObject({ status: 403 });
    const tickets = await Promise.all([
      supervise(user, 'recover', true, confirmation()),
      supervise(user, 'recover', true, confirmation(second)),
    ]);
    const attempts = await Promise.allSettled(
      tickets.map((t) => begin(rp, 'register', t!, browser)),
    );
    expect(attempts.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
  });
});
