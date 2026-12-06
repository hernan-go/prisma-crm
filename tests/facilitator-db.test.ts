import { locatePersonalResume } from '../server/facilitator-resume';
vi.mock('@simplewebauthn/server', { spy: true });
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { disposableDatabase } from '../server/disposable-database';
import { commercialDate } from '../shared/education';
import { hashPassword } from '../server/auth';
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
  facilitatorContext,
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
    await migrate('027.sql');
    await migrate('027.sql');
  });
  afterAll(async () => {
    await pool.end();
  });
  it('registers the additive migration once and preserves closed admissions', async () => {
    expect(await query("SELECT name FROM schema_migrations WHERE name='026.sql'")).toHaveLength(1);
    expect(await query("SELECT name FROM schema_migrations WHERE name='027.sql'")).toHaveLength(1);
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
      await authority('admin')
        .send({
          kind: 'assign',
          user: profile,
          activity: 2,
          enabled: true,
          operation: randomUUID(),
        })
        .expect(200);
      const signedIn = await post('login')
        .send({ email: 'two@example.org', password: reset.password })
        .expect(200);
      const personal = signedIn.headers['set-cookie'][0].split(';')[0];
      await post('me').set('Cookie', personal).send({}).expect(200);
      const workspace = await post('workspace').set('Cookie', personal).send({}).expect(200);
      expect(workspace.body).toMatchObject({
        user: profile,
        canDelegate: false,
        activities: [{ id: 2 }],
      });
      const [year, month] = commercialDate(Date.now()).slice(0, 7).split('-').map(Number);
      const period = (await execute('INSERT INTO periods(year,month) VALUES (?,?)', [year, month]))
        .insertId;
      const offering = (
        await execute(
          "INSERT INTO period_activities(period_id,activity_id,name,mode) VALUES (?,2,'Agenda QA','group')",
          [period],
        )
      ).insertId;
      const schedule = async (instructor: number, day: number) => {
        const { insertId } = await execute(
          "INSERT INTO activity_schedules(offering_id,day,start,end) VALUES (?,?,'10:00','11:00')",
          [offering, day],
        );
        await execute(
          'INSERT INTO schedule_instructors(schedule_id,instructor_id,display_name) VALUES (?,?,?)',
          [insertId, instructor, 'QA'],
        );
        return insertId;
      };
      const owned = await schedule(2, 1);
      await schedule(1, 2);
      const person = (
        await execute(`INSERT INTO people(nombre,apellido,telefono,phone_normalized,direccion,observaciones,
        emergency_name,emergency_relationship,emergency_phone,emergency_notes)
        VALUES ('Persona','QA','+5493515550101','5493515550101','','No exponer','','','','')`)
      ).insertId;
      await execute('INSERT INTO period_memberships(person_id,period_id) VALUES (?,?)', [
        person,
        period,
      ]);
      const enrolled = (
        await execute('INSERT INTO enrollments(person_id,period_id,activity_id) VALUES (?,?,2)', [
          person,
          period,
        ])
      ).insertId;
      await execute(
        "INSERT INTO enrollment_slots(enrollment_id,schedule_id,day,start,end) VALUES (?,?,1,'10:00','11:00')",
        [enrolled, owned],
      );
      const agenda = await post('agenda').set('Cookie', personal).send({ activity: 2 }).expect(200);
      expect(agenda.headers['cache-control']).toBe('no-store');
      expect(agenda.body).toEqual({
        year,
        month,
        groups: [
          {
            id: owned,
            day: 1,
            start: '10:00',
            end: '11:00',
            participants: [{ id: person, name: 'Persona QA', phone: '+5493515550101' }],
          },
        ],
      });
      await post('agenda').set('Cookie', personal).send({ activity: 1 }).expect(403);
      await post('agenda').set('Cookie', personal).send({ activity: 2, period }).expect(422);
      await post('agenda')
        .set('Cookie', personal)
        .set('X-Oberon-Tab', randomUUID())
        .send({ activity: 2 })
        .expect(403);
      await post('me')
        .set('Cookie', personal)
        .set('X-Oberon-Tab', randomUUID())
        .send({})
        .expect(403);
      await post('logout').set('Cookie', personal).send({ kind: 'personal' }).expect(200);
      await post('me').set('Cookie', personal).send({}).expect(403);
      await post('agenda').set('Cookie', personal).send({ activity: 2 }).expect(403);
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
  it('rotates personal re-entry once, keeps its expiry and fails closed after loss or revocation', async () => {
    const origin = 'http://localhost:5173';
    vi.stubEnv('FACILITATOR_ENABLED', 'true');
    vi.stubEnv('APP_URL', origin);
    vi.stubEnv('FACILITATOR_ORIGIN', origin);
    vi.stubEnv('FACILITATOR_RP_ID', 'localhost');
    try {
      const user = randomUUID();
      const email = 'resume@example.test';
      const password = randomUUID();
      await execute(
        "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Re-entry QA','enabled')",
        [user],
      );
      await execute("INSERT INTO identity_user_roles VALUES (?,'facilitator')", [user]);
      const instructor = (await execute("INSERT INTO instructors(name) VALUES ('Re-entry QA')"))
        .insertId;
      await execute(
        'INSERT INTO facilitator_profiles(user_id,instructor_id,email,password_hash) VALUES (?,?,?,?)',
        [user, instructor, email, await hashPassword(password)],
      );
      const app = express();
      app.use((req, res, next) => {
        if (req.get('X-QA-Lose-Response') === '1')
          res.json = () => {
            res.destroy();
            return res;
          };
        next();
      });
      app.use(createApp({}, {}, {}, false, false));
      const post = (tab: string, action: string, cookies = '') =>
        request(app)
          .post('/api/facilitators/' + action)
          .set('Origin', origin)
          .set('X-Oberon-Request', '1')
          .set('X-Oberon-Tab', tab)
          .set('Cookie', cookies);
      const freshSession = async () => {
        const tab = randomUUID();
        const signedIn = await post(tab, 'login').send({ email, password }).expect(200);
        const [personal] = signedIn.headers['set-cookie'] as unknown as string[];
        const token = personal.split(';')[0];
        const linked = await post(tab, 'resume', token).send({ kind: 'link' }).expect(200);
        const [cookie] = linked.headers['set-cookie'] as unknown as string[];
        expect(cookie).toMatch(/; HttpOnly; SameSite=Strict$/);
        await post(tab, 'resume', token).send({ kind: 'link' }).expect(403);
        return {
          tab,
          token,
          cookies: token + '; ' + cookie.split(';')[0],
          context: digest(tab).toString('hex'),
        };
      };
      const first = await freshSession();
      const second = await freshSession();
      const targets = [randomUUID(), randomUUID()];
      await post(targets[0], 'resume', first.cookies + '; ' + second.cookies)
        .send({ kind: 'locate' })
        .expect(200, { context: null });
      await post(second.tab, 'logout', second.cookies).send({ kind: 'personal' }).expect(200);
      await post(targets[0], 'resume', first.token)
        .send({ kind: 'locate' })
        .expect(200, { context: null });
      await post(targets[0], 'resume', first.cookies)
        .send({ kind: 'locate' })
        .expect(200, { context: first.context });
      await post(first.tab, 'resume', first.cookies)
        .send({ kind: 'rotate', context: first.context })
        .expect(403);
      const readSession = () =>
        query<{ id: string; expires_at: number }>(
          'SELECT id,expires_at FROM facilitator_sessions WHERE user_id=? AND revoked_at IS NULL',
          [user],
        );
      const before = await readSession();
      const attempts = await Promise.all(
        targets.map((tab) =>
          post(tab, 'resume', first.cookies).send({ kind: 'rotate', context: first.context }),
        ),
      );
      expect(attempts.map((response) => response.status).sort()).toEqual([200, 403]);
      const winningIndex = attempts.findIndex((response) => response.status === 200);
      const winner = targets[winningIndex];
      const rotated = (attempts[winningIndex].headers['set-cookie'] as unknown as string[]).filter(
        (value) =>
          value.startsWith('oberon_facilitator_personal_' + winner + '=') ||
          value.startsWith('oberon_facilitator_resume_' + winner + '='),
      );
      expect(rotated).toHaveLength(2);
      const restored = rotated.map((value) => value.split(';')[0]).join('; ');
      expect(await readSession()).toEqual(before);
      await post(winner, 'workspace', restored).send({}).expect(200);
      await post(first.tab, 'workspace', first.cookies).send({}).expect(403);
      await post(randomUUID(), 'resume', first.cookies)
        .send({ kind: 'rotate', context: first.context })
        .expect(403);
      await execute('UPDATE facilitator_sessions SET revoked_at=0 WHERE id=?', [before[0].id]);
      await post(randomUUID(), 'resume', restored)
        .send({ kind: 'locate' })
        .expect(200, { context: null });

      const lost = await freshSession();
      const newTab = randomUUID();
      await expect(
        post(newTab, 'resume', lost.cookies)
          .set('X-QA-Lose-Response', '1')
          .send({ kind: 'rotate', context: lost.context }),
      ).rejects.toThrow();
      await post(newTab, 'resume', lost.cookies)
        .send({ kind: 'rotate', context: lost.context })
        .expect(403);
      await post(lost.tab, 'workspace', lost.cookies).send({}).expect(403);
      const verified = await freshSession();
      await post(verified.tab, 'workspace', verified.cookies).send({}).expect(200);
      await execute('UPDATE facilitator_profiles SET suspended=1 WHERE user_id=?', [user]);
      await post(randomUUID(), 'resume', verified.cookies)
        .send({ kind: 'rotate', context: verified.context })
        .expect(403);
      await execute('UPDATE facilitator_profiles SET suspended=0 WHERE user_id=?', [user]);
      await post(verified.tab, 'password', verified.cookies)
        .send({ current: password, password: randomUUID(), operation: randomUUID() })
        .expect(200);
      await post(randomUUID(), 'resume', verified.cookies)
        .send({ kind: 'rotate', context: verified.context })
        .expect(403);
      expect(
        await query(
          "SELECT event FROM facilitator_events WHERE actor_id=? AND event='personal.resume'",
          [user],
        ),
      ).toHaveLength(2);
    } finally {
      vi.unstubAllEnvs();
    }
  }, 30000);
  it('isolates split cookies and fences stale cancellations under the institution lock', async () => {
    const crm = 'https://example.test',
      origin = 'https://app.example.test';
    const [{ revision }] = await query<{ revision: string }>(
      'SELECT CAST(revision AS CHAR) revision FROM portal_access_state WHERE id=1',
    );
    for (const [key, value] of Object.entries({
      APP_URL: crm,
      FACILITATOR_ORIGIN: origin,
      FACILITATOR_RP_ID: 'example.test',
      FACILITATOR_ENABLED: 'true',
      FACILITATOR_POLICY_REVISION: revision,
    }))
      vi.stubEnv(key, value);
    try {
      const password = randomUUID(),
        email = 'split@example.test',
        user = randomUUID();
      await execute(
        "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Split QA','enabled')",
        [user],
      );
      await execute("INSERT INTO identity_user_roles VALUES (?,'facilitator')", [user]);
      const instructor = (await execute("INSERT INTO instructors(name) VALUES ('Split QA')"))
        .insertId;
      await execute(
        'INSERT INTO facilitator_profiles(user_id,instructor_id,email,password_hash) VALUES (?,?,?,?)',
        [user, instructor, email, await hashPassword(password)],
      );
      const http = request(createApp({}, {}, {}, false, false)),
        tab = randomUUID();
      const post = (action: string) =>
        http
          .post('/api/facilitators/' + action)
          .set('Host', 'app.example.test')
          .set('Origin', origin)
          .set('X-Oberon-Request', '1')
          .set('X-Oberon-Tab', tab);
      const loginResponse = await post('login').send({ email, password }).expect(200);
      const header = loginResponse.headers['set-cookie'][0];
      expect(header).toMatch(/^__Host-.*HttpOnly; Secure; SameSite=Strict/);
      expect(header).not.toContain('Domain=');
      const cookie = header.split(';')[0],
        token = cookie.split('=')[1];
      const linked = await post('resume').set('Cookie', cookie).send({ kind: 'link' }).expect(200);
      const resume = linked.headers['set-cookie'][0].split(';')[0].split('=')[1];
      const locate = (origin: string) =>
        facilitatorContext.run({ origin, revision }, () =>
          locatePersonalResume([{ tab, personal: token, resume }]),
        );
      expect(await locate(origin)).toEqual({ context: digest(tab).toString('hex') });
      expect(await locate(crm)).toEqual({ context: null });
      await expect(
        facilitatorContext.run({ origin: crm, revision }, () =>
          atomic((db) => session(db, token, 'personal')),
        ),
      ).rejects.toMatchObject({ status: 403 });
      const operation = randomUUID(),
        cancel = (id: string) =>
          post('operation')
            .set('Cookie', cookie)
            .send({ scope: 'personal', operation: id, cancel: true });
      await cancel(operation).expect(200, { state: 'cancelled' });
      await cancel(operation).expect(200, { state: 'cancelled' });
      const pending = randomUUID();
      const gate = await pool.getConnection();
      try {
        await gate.beginTransaction();
        await gate.query('SELECT initialized FROM identity_institution WHERE id=1 FOR UPDATE');
        await gate.query('UPDATE portal_access_state SET revision=revision+1 WHERE id=1');
        const stale = facilitatorContext.run({ origin, revision }, () =>
          atomic((db) =>
            audit(
              db,
              user,
              'personal.cancelled',
              user,
              null,
              null,
              mutationOperation(user, 'personal', pending),
            ),
          ),
        );
        const rejected = expect(stale).rejects.toMatchObject({ status: 503 });
        await gate.commit();
        await rejected;
        await cancel(pending).expect(503);
        expect(
          await query('SELECT event FROM facilitator_events WHERE operation_id=?', [
            mutationOperation(user, 'personal', pending),
          ]),
        ).toHaveLength(0);
      } finally {
        await gate.rollback();
        gate.release();
      }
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
    const [{ revision }] = await query<{ revision: string }>(
      'SELECT CAST(revision AS CHAR) revision FROM portal_access_state WHERE id=1',
    );
    const portal = { origin: 'https://app.example.test', rpID: 'example.test' };
    const scopedTicket = await supervise(user, 'recover', true, confirmation());
    const registration = await facilitatorContext.run({ origin: portal.origin, revision }, () =>
      begin(portal, 'register', scopedTicket!, browser),
    );
    if (!('challenge' in registration)) throw Error('Missing scoped challenge');
    const verifier = await import('@simplewebauthn/server');
    const verify = vi
      .mocked(verifier.verifyRegistrationResponse)
      .mockClear()
      .mockRejectedValue(new Error('Synthetic invalid response'));
    try {
      for (const origin of ['https://example.test', portal.origin]) {
        await expect(
          facilitatorContext.run({ origin, revision }, () =>
            finish({ ...portal, origin }, 'register', registration.challenge, browser, '', {}),
          ),
        ).rejects.toMatchObject({ status: 403 });
      }
      expect(verify).toHaveBeenCalledTimes(1);
      expect(verify).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedOrigin: portal.origin,
          expectedRPID: portal.rpID,
          requireUserVerification: true,
        }),
      );
    } finally {
      verify.mockRestore();
    }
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
