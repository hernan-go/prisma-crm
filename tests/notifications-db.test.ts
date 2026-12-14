import webpush from 'web-push';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import * as runtime from '../server/portal-http-runtime';
import { createApp } from '../server/app';
import { execute, pool, query } from '../server/db';
import { migrate } from '../server/migrate';
import { disposableDatabase } from '../server/disposable-database';
import { atomic, issue, facilitatorContext } from '../server/facilitator-store';
import { createPortalGoogleOidc } from '../server/google-oidc';
import { runParticipantBrowser } from './browser/notification-oidc';
import { options, simulatedGoogle } from './oidc-helper';
import { mutateEducation } from '../server/education-access';
import { createIdentitySession, authenticateIdentitySession } from '../server/identity';
import { revokeIdentitySessions, sessionDigest } from '../server/identity';
import { createPortalSessionService } from '../server/portal-sessions';
import { mysqlPortalOidcStore } from '../server/portal-oidc-store';
import { transaction } from '../server/db';
import { commercialDate } from '../shared/education';
import { enrollmentSave } from '../server/services';
import {
  facilitatorNotifications,
  participantNotifications,
  maintainNotifications,
} from '../server/notifications';

describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('closed notification pilot', () => {
  const actor = randomUUID(),
    effective = randomUUID(),
    user = randomUUID(),
    pilot = randomUUID(),
    delegation = randomUUID();
  let token = randomBytes(32).toString('hex');
  const participant = createPortalSessionService(true);
  const credentials = { crmTokens: [], portalTokens: [], legacyPresent: false };
  const store = mysqlPortalOidcStore(true);
  async function begin(source = store) {
    const hash = () => randomBytes(32).toString('hex');
    const attempt = {
      id: randomUUID(),
      configurationHash: hash(),
      stateHash: hash(),
      browserHash: hash(),
      nonce: randomBytes(32).toString('base64url'),
      keyId: 'synthetic',
      encrypted: 'a'.repeat(95),
      context: { purpose: 'portal-login' as const, expectedCrmUserId: null },
    };
    await source.create(attempt);
    return attempt;
  }
  async function finish(attempt: Awaited<ReturnType<typeof begin>>, subject = 'participant-test') {
    await store.claim(attempt.stateHash, attempt);
    await store.verify(attempt, {
      subject,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60000,
      authenticationTime: null,
    });
    return participant.finish(attempt, credentials);
  }
  const login = async () => (await finish(await begin())).token;
  const authenticate = (value: string) =>
    participant.authenticate(value, { ...credentials, portalTokens: [value] });
  let personal: string, owner: string;
  const config = {
    pilot,
    actors: [actor, effective],
    effective,
    activities: [{ activity: 1, groups: [1, 2, 3] }],
    recipients: [{ person: 1, user }],
  };
  const allow = () => vi.stubEnv('NOTIFICATION_PILOT', JSON.stringify(config));
  const draft = { activity: 1, groups: [1, 2], title: 'Novedades', message: '👨‍👩‍👧‍👦'.repeat(300) };
  const send = (input: unknown) => facilitatorNotifications(personal, null, '', input);
  const preview = async (title = 'Novedades') => {
    const result = await send({ ...draft, title, kind: 'preview' });
    if (!('confirmation' in result) || !result.confirmation) throw Error('Missing confirmation');
    return { ...result, confirmation: result.confirmation };
  };
  const prepare = async (title = 'Novedades') => ({
    ...draft,
    title,
    kind: 'issue',
    confirmation: (await preview(title)).confirmation,
  });
  const read = (operation: string) => participantNotifications(token, { kind: 'open', operation });
  const history = () => send({ kind: 'history', activity: 1 });
  const enrollment = (schedule_ids: number[]) =>
    enrollmentSave({ person_id: 1, period_id: 1, activity_id: 1, schedule_ids }, 1);

  beforeAll(async () => {
    expect(process.env.DB_NAME).toBe(disposableDatabase());
    expect(await query('SHOW TABLES')).toHaveLength(1);
    await migrate('031.sql');
    await execute('CREATE TABLE notification_pilot_groups (id INT)');
    await expect(migrate('032.sql')).rejects.toThrow('parcial');
    await execute('DROP TABLE notification_pilot_groups');
    await migrate('032.sql');
    await migrate('032.sql');
    await execute(
      'ALTER TABLE portal_access_state ADD COLUMN participant_min_seq BIGINT UNSIGNED DEFAULT 0',
    );
    await expect(migrate('033.sql')).rejects.toThrow('parcial');
    await execute('ALTER TABLE portal_access_state DROP COLUMN participant_min_seq');
    await migrate('033.sql');
    await migrate('033.sql');
    await execute('CREATE TABLE notification_push_jobs (id INT)');
    await expect(migrate('034.sql')).rejects.toThrow('parcial');
    await execute('DROP TABLE notification_push_jobs');
    await migrate('034.sql');
    await migrate('034.sql');
    for (const [id, role] of [
      [actor, 'admin'],
      [effective, 'facilitator'],
      [user, 'participant'],
    ]) {
      await execute("INSERT INTO identity_users VALUES (?,'QA','enabled',CURRENT_TIMESTAMP(3))", [
        id,
      ]);
      await execute('INSERT INTO identity_user_roles VALUES (?,?)', [id, role]);
    }
    await execute('UPDATE identity_institution SET initialized=1,admin_one=? WHERE id=1', [actor]);
    await execute('UPDATE portal_access_state SET pilot_sealed=1,enabled=1 WHERE id=1');
    await execute('INSERT INTO facilitator_owners(user_id,can_delegate) VALUES (?,1)', [actor]);
    await execute("INSERT INTO instructors(id,name) VALUES (1,'Synthetic')");
    await execute(
      "INSERT INTO facilitator_profiles(user_id,instructor_id,email,password_hash) VALUES (?,1,'qa@example.test','disabled')",
      [effective],
    );
    await execute(
      "INSERT INTO activities(id,name,mode) VALUES (1,'Inclusión Digital +50','group')",
    );
    await execute(
      'INSERT INTO facilitator_assignments(user_id,activity_id,enabled) VALUES (?,1,1)',
      [effective],
    );
    const [year, month] = commercialDate(Date.now()).split('-').map(Number);
    await execute('INSERT INTO periods(id,year,month) VALUES (1,?,?)', [year, month]);
    await execute(
      "INSERT INTO period_activities(id,period_id,activity_id,name,mode) VALUES(1,1,1,'QA','group')",
    );
    for (const n of [1, 2, 3]) {
      await execute(
        "INSERT INTO activity_schedules(id,offering_id,day,start,end) VALUES (?,1,?,'10:00','11:00')",
        [n, n],
      );
      if (n !== 3) await execute("INSERT INTO schedule_instructors VALUES (?,1,'QA')", [n]);
    }
    for (const n of [1, 2]) {
      await execute(
        `INSERT INTO people(id,nombre,apellido,telefono,phone_normalized,direccion,observaciones,emergency_name,emergency_relationship,emergency_phone,emergency_notes)
  VALUES (?,'QA','Synthetic','','','','','','','','')`,
        [n],
      );
      await execute('INSERT INTO period_memberships(person_id,period_id) VALUES (?,1)', [n]);
      await execute(
        'INSERT INTO enrollments(id,person_id,period_id,activity_id) VALUES (?,?,1,1)',
        [n, n],
      );
    }
    await enrollment([1, 2]);
    personal = await atomic((db) => issue(db, effective, 'personal', 1, ''));
    owner = await atomic((db) => issue(db, actor, 'owner', 1, ''));
    await execute(
      "INSERT INTO facilitator_delegations SELECT ?,id,?,1,1,expires_at,NULL FROM facilitator_sessions WHERE kind='owner'",
      [delegation, effective],
    );
    allow();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await pool.end();
  });

  it('lists only scheduled current groups within assigned pilot scope', async () => {
    await expect(send({ kind: 'scope', activity: 1 })).resolves.toMatchObject({
      activity: 1,
      mode: 'group',
      groups: [{ id: 1 }, { id: 2 }],
    });
    await execute("UPDATE period_activities SET mode='individual' WHERE id=1");
    try {
      await expect(send({ kind: 'scope', activity: 1 })).resolves.toMatchObject({
        mode: 'individual',
      });
    } finally {
      await execute("UPDATE period_activities SET mode='group' WHERE id=1");
    }
    await expect(send({ kind: 'scope', activity: 999 })).rejects.toMatchObject({ status: 403 });
    vi.stubEnv(
      'NOTIFICATION_PILOT',
      JSON.stringify({ ...config, activities: [{ activity: 1, groups: [2, 3] }] }),
    );
    try {
      const restricted = await send({ kind: 'scope', activity: 1 });
      expect(restricted).toMatchObject({ groups: [{ id: 2 }] });
      expect(JSON.stringify(restricted)).not.toContain(user);
      await expect(send({ ...draft, kind: 'preview' })).rejects.toMatchObject({ status: 403 });
    } finally {
      allow();
    }
  });
  it('rejects untrusted scope, malformed drafts, revoked assignments and foreign members', async () => {
    const cmd = { ...draft, kind: 'preview' };
    vi.stubEnv('NOTIFICATION_PILOT', 'purge-only');
    await expect(async () => send(cmd)).rejects.toMatchObject({ status: 503 });
    vi.stubEnv('NOTIFICATION_PILOT', '');
    await expect(async () => send(cmd)).rejects.toMatchObject({ status: 403 });
    allow();
    for (const extra of [
      { groups: [1, 3] },
      { groups: [4] },
      { activity: 2 },
      { groups: [1, 1] },
      { effective },
      { title: '😀'.repeat(51) },
      { message: draft.message + 'x' },
      { message: '  ' },
    ])
      await expect(async () => send({ ...cmd, ...extra })).rejects.toThrow();
    expect(await preview('😀'.repeat(50))).toMatchObject({
      count: 1,
      activityName: 'Inclusión Digital',
    });
    const pending = await prepare();
    await execute('UPDATE facilitator_assignments SET enabled=0');
    await expect(send(pending)).rejects.toMatchObject({ status: 403 });
    await execute('UPDATE facilitator_assignments SET enabled=1');
    await execute(
      "INSERT INTO enrollment_slots(enrollment_id,schedule_id,day,start,end) VALUES (2,1,1,'10:00','11:00')",
    );
    await expect(send(pending)).rejects.toMatchObject({ status: 403 });
    await execute('DELETE FROM enrollment_slots WHERE enrollment_id=2');
    await enrollment([1]);
    await expect(send(pending)).rejects.toMatchObject({ status: 409 });
    await enrollment([1, 2]);
  });
  it('deduplicates concurrent retries, accepts later enablement and records first opening only', async () => {
    vi.stubEnv(
      'NOTIFICATION_PILOT',
      JSON.stringify({ ...config, recipients: [{ person: 1, user: null }] }),
    );
    const cmd = await prepare();
    const { operation } = cmd.confirmation;
    await expect(send({ ...cmd, title: 'Changed' })).rejects.toMatchObject({ status: 403 });
    await Promise.all([send(cmd), send(cmd)]);
    expect(await query('SELECT message_id FROM notification_pilot_recipients')).toHaveLength(1);
    await expect(read(operation)).rejects.toMatchObject({ status: 403 });
    await execute(
      "INSERT INTO identity_external_accounts(provider,subject,user_id) VALUES ('google','participant-test',?)",
      [user],
    );
    await execute('INSERT INTO education_person_links VALUES (?,1,1)', [user]);
    await expect(login()).rejects.toThrow();
    allow();
    token = await login();
    expect(await authenticate(token)).toMatchObject({ userId: user, instructorId: null });
    expect(await participantNotifications(token, { kind: 'list' })).toEqual([
      expect.objectContaining({ opened: null }),
    ]);
    const [a, b] = await Promise.all([read(operation), read(operation)]);
    expect(a).toEqual(b);
    expect(await history()).toMatchObject([{ count: 1, opened: 1 }]);
    const pending = await begin();
    await execute('UPDATE education_person_links SET enabled=0');
    await execute('UPDATE education_person_links SET enabled=1');
    await expect(read(operation)).rejects.toMatchObject({ status: 403 });
    await expect(authenticate(token)).rejects.toThrow();
    await expect(finish(pending)).rejects.toThrow();
    token = await login();
    await enrollment([1, 2]);
    await enrollment([2]);
    await expect(read(operation)).resolves.toMatchObject({ operation });
    await enrollment([1]);
    await enrollment([1, 2]);
    await expect(read(operation)).rejects.toMatchObject({ status: 403 });
  });
  it('shares D10 across delegated and personal sends and preserves unrelated audit', async () => {
    const delegated = (raw: unknown) => facilitatorNotifications(owner, delegation, '', raw);
    const result = await delegated({ ...draft, kind: 'preview' });
    if (!('confirmation' in result) || !result.confirmation)
      throw Error('Missing delegated preview');
    const cmd = { ...draft, kind: 'issue', confirmation: result.confirmation };
    await delegated(cmd);
    await execute('UPDATE facilitator_delegations SET revoked_at=1');
    await expect(delegated(cmd)).rejects.toMatchObject({ status: 403 });
    expect(
      await query('SELECT actor_id,effective_id FROM facilitator_events WHERE delegation_id=?', [
        delegation,
      ]),
    ).toMatchObject([{ actor_id: actor, effective_id: effective }]);
    const batch = await Promise.all(Array.from({ length: 10 }, (_, i) => prepare('QA ' + i)));
    await Promise.all(batch.map(send));
    expect(await history()).toHaveLength(10);
    expect(await query('SELECT * FROM notification_pilot_grants')).toHaveLength(20);
    const first = batch[0];
    await pool.query(
      "CREATE TRIGGER qa_failure BEFORE INSERT ON notification_pilot_recipients FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='failure'",
    );
    const pending = await prepare();
    const before = await history();
    await expect(send(pending)).rejects.toThrow('failure');
    expect(await history()).toEqual(before);
    await pool.query('DROP TRIGGER qa_failure');
    await send(pending);
    const results = await Promise.all(batch.map(send));
    expect(results.filter((r) => 'status' in r && r.status === 'removed')).toHaveLength(1);
    expect(await history()).toHaveLength(10);
    expect(
      await query(
        "SELECT operation_id FROM facilitator_events WHERE event='notification.pilot.issued'",
      ),
    ).toHaveLength(13);
    await execute('UPDATE notification_pilot_messages SET issued_at=1');
    await expect(send(first)).resolves.toMatchObject({ status: 'removed' });
    expect(await history()).toHaveLength(0);
    await maintainNotifications('purge');
    expect(await query('SELECT * FROM notification_pilot_recipients')).toHaveLength(0);
    await expect(send(pending)).resolves.toMatchObject({ status: 'removed' });
    await execute('UPDATE facilitator_events SET created_at=CURRENT_TIMESTAMP-INTERVAL 181 DAY');
    await maintainNotifications('purge');
    expect(await query('SELECT event FROM facilitator_events ORDER BY event DESC')).toEqual([
      { event: 'personal.login' },
      { event: 'owner.login' },
    ]);
  });
  it('revokes archived people and invalidates outstanding previews on recovery', async () => {
    const cmd = await prepare();
    await send(cmd);
    await execute('UPDATE people SET activo=0 WHERE id=1');
    await execute('UPDATE people SET activo=1 WHERE id=1');
    await expect(read(cmd.confirmation.operation)).rejects.toMatchObject({ status: 403 });
    const pending = await prepare();
    await maintainNotifications('recover');
    await expect(send(pending)).rejects.toMatchObject({ status: 403 });
    expect(await history()).toEqual([]);
  });
  it('admits only same-origin portal requests and rejects caller-supplied authority', async () => {
    const origin = 'https://app.example.test';
    for (const [name, value] of Object.entries({
      APP_URL: 'https://example.test',
      FACILITATOR_ORIGIN: origin,
      FACILITATOR_RP_ID: 'example.test',
      FACILITATOR_ENABLED: 'true',
      FACILITATOR_POLICY_REVISION: '0',
    }))
      vi.stubEnv(name, value);
    const tab = randomUUID();
    const session = await facilitatorContext.run({ origin, revision: '0' }, () =>
      atomic((db) => issue(db, effective, 'personal', 1, '')),
    );
    const app = request(createApp({}, {}, {}, false, false));
    const post = (action: string) =>
      app
        .post('/api/facilitators/' + action)
        .set('Host', 'app.example.test')
        .set('Origin', origin)
        .set('X-Oberon-Request', '1')
        .set('X-Oberon-Tab', tab);
    const cookie = '__Host-oberon_facilitator_personal_' + tab + '=' + session;
    const input = { ...draft, kind: 'preview' };
    await post('notifications').set('Cookie', cookie).send(input).expect(200);
    await post('notifications')
      .set('Cookie', cookie)
      .send({ ...input, groups: [3] })
      .expect(403);
    await post('notifications')
      .set('Cookie', cookie)
      .set('Origin', 'https://example.test')
      .send(input)
      .expect(403);
    await post('notifications')
      .set('Cookie', cookie)
      .set('X-Oberon-Context', 'crm')
      .send(input)
      .expect(403);
    await post('inbox')
      .set('Cookie', 'prisma_portal=' + token)
      .send({ kind: 'list' })
      .expect(403);
    await post('inbox').set('Cookie', cookie).send({ kind: 'list' }).expect(403);
    await post('inbox')
      .set('Cookie', '__Host-prisma_portal=' + token)
      .send({ kind: 'list' })
      .expect(200);
    await post('inbox')
      .set('Cookie', '__Host-prisma_portal=' + token)
      .send({ kind: 'list', person: 2 })
      .expect(422);
  });
  it('blocks concurrent loss of a slot and fails closed across periods', async () => {
    const cmd = await prepare();
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      await c.execute('DELETE FROM enrollment_slots WHERE enrollment_id=1 AND schedule_id=1');
      const conflict = expect(send(cmd)).rejects.toMatchObject({ status: 409 });
      await c.commit();
      await conflict;
    } finally {
      await c.rollback();
      c.release();
    }
    await enrollment([1, 2]);
    const issued = await prepare();
    await send(issued);
    await execute('UPDATE periods SET year=year-1 WHERE id=1');
    await expect(read(issued.confirmation.operation)).rejects.toMatchObject({ status: 403 });
    await execute('UPDATE periods SET year=year+1 WHERE id=1');
    await execute('DELETE FROM enrollments WHERE id=1');
    await execute('INSERT INTO enrollments(id,person_id,period_id,activity_id) VALUES (1,1,1,1)');
    await enrollment([1, 2]);
    await expect(read(issued.confirmation.operation)).rejects.toMatchObject({ status: 403 });
  });

  it('keeps D10 in the configured pilot and revokes disabled offerings irreversibly', async () => {
    const other = randomUUID();
    vi.stubEnv('NOTIFICATION_PILOT', JSON.stringify({ ...config, pilot: other }));
    const cmd = await prepare();
    await send(cmd);
    allow();
    await expect(read(cmd.confirmation.operation)).rejects.toMatchObject({ status: 403 });
    await expect(send(cmd)).rejects.toMatchObject({ status: 403 });
    for (let i = 0; i < 11; i++) await send(await prepare());
    expect(
      await query('SELECT id FROM notification_pilot_messages WHERE pilot=?', [other]),
    ).toHaveLength(1);
    const latest = await prepare();
    await send(latest);
    await execute('UPDATE period_activities SET active=0 WHERE id=1');
    await execute('UPDATE period_activities SET active=1 WHERE id=1');
    await expect(read(latest.confirmation.operation)).rejects.toMatchObject({ status: 403 });
    await maintainNotifications('recover');
  });

  it('applies UTF-8 byte limits to both preview and emission while keeping composed graphemes', async () => {
    // One grapheme. The base, combining marks and variation selector total exactly 8 KiB.
    const boundary = 'a' + '\u0301'.repeat(4094) + '\ufe0f';
    const oversized = boundary + '\u0301';
    expect(Buffer.byteLength(boundary)).toBe(8192);
    expect(Buffer.byteLength(oversized)).toBe(8194);
    const body = { ...draft, title: boundary, message: boundary };
    const result = await send({ ...body, kind: 'preview' });
    if (!('confirmation' in result) || !result.confirmation) throw Error('Missing confirmation');
    const issue = { ...body, kind: 'issue', confirmation: result.confirmation };
    for (const field of ['title', 'message'] as const) {
      for (const command of [{ ...body, kind: 'preview' }, issue]) {
        await expect(async () => send({ ...command, [field]: oversized })).rejects.toMatchObject({
          issues: expect.arrayContaining([expect.objectContaining({ path: [field] })]),
        });
      }
    }
    await send(issue);
    expect(await read(issue.confirmation.operation)).toMatchObject({
      title: boundary,
      message: boundary,
    });
    await maintainNotifications('recover');
  });

  it('evicts the oldest communication across activities of the same effective profile', async () => {
    await execute("INSERT INTO activities(id,name,mode) VALUES (2,'Second QA activity','group')");
    await execute(
      'INSERT INTO facilitator_assignments(user_id,activity_id,enabled) VALUES (?,2,1)',
      [effective],
    );
    await execute(
      "INSERT INTO period_activities(id,period_id,activity_id,name,mode) VALUES(2,1,2,'QA 2','group')",
    );
    await execute(
      "INSERT INTO activity_schedules(id,offering_id,day,start,end) VALUES(4,2,4,'10:00','11:00')",
    );
    await execute("INSERT INTO schedule_instructors VALUES(4,1,'QA')");
    await enrollmentSave({ person_id: 1, period_id: 1, activity_id: 2, schedule_ids: [4] });
    vi.stubEnv(
      'NOTIFICATION_PILOT',
      JSON.stringify({
        ...config,
        activities: [...config.activities, { activity: 2, groups: [4] }],
      }),
    );
    const oldest = await prepare('Oldest');
    await send(oldest);
    await read(oldest.confirmation.operation);
    const [original] = await query<{ id: number }>(
      'SELECT id FROM notification_pilot_messages WHERE operation_id=?',
      [oldest.confirmation.operation],
    );
    const second = { ...draft, activity: 2, groups: [4] };
    for (let i = 0; i < 10; i++) {
      const result = await send({ ...second, kind: 'preview' });
      if (!('confirmation' in result) || !result.confirmation) throw Error('Missing confirmation');
      await send({ ...second, kind: 'issue', confirmation: result.confirmation });
    }
    expect(await query('SELECT DISTINCT activity_id FROM notification_pilot_messages')).toEqual([
      { activity_id: 2 },
    ]);
    expect(await send({ kind: 'history', activity: 2 })).toHaveLength(10);
    expect(await history()).toEqual([]);
    for (const table of [
      'notification_pilot_groups',
      'notification_pilot_recipients',
      'notification_pilot_grants',
    ]) {
      expect(
        await query('SELECT message_id FROM ' + table + ' WHERE message_id=?', [original.id]),
      ).toEqual([]);
    }
    await expect(read(oldest.confirmation.operation)).rejects.toMatchObject({ status: 403 });
    await expect(send(oldest)).resolves.toMatchObject({ status: 'removed' });
    await maintainNotifications('recover');
    allow();
  });
  it('serializes finish against revocation, rolls back changes and scopes session invalidation', async () => {
    const session = await login();
    await expect(
      transaction(async (db) => {
        await execute('DELETE FROM education_person_links WHERE user_id=?', [user], db);
        throw Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    await expect(authenticate(session)).resolves.toMatchObject({ userId: user });
    const attempt = await begin();
    const [result] = await Promise.allSettled([
      finish(attempt),
      execute('DELETE FROM education_person_links WHERE user_id=?', [user]),
    ]);
    await execute('INSERT INTO education_person_links VALUES (?,1,1)', [user]);
    if (result.status === 'fulfilled')
      await expect(authenticate(result.value.token)).rejects.toThrow();
    await expect(authenticate(session)).rejects.toThrow();
    const fresh = await login();
    await expect(
      createPortalSessionService().authenticate(fresh, { ...credentials, portalTokens: [fresh] }),
    ).rejects.toThrow();
    await execute("INSERT INTO identity_user_roles VALUES (?,'facilitator')", [user]);
    await expect(login()).rejects.toThrow();
    await expect(authenticate(fresh)).rejects.toThrow();
    await execute("DELETE FROM identity_user_roles WHERE user_id=? AND role='facilitator'", [user]);
    await participant.logout({ portalTokens: [fresh] });
    await expect(authenticate(fresh)).rejects.toThrow();
    token = await login();
    await execute('UPDATE identity_sessions SET created_at=1,expires_at=2 WHERE token_hash=?', [
      sessionDigest(token),
    ]);
    await expect(authenticate(token)).rejects.toThrow();
    await expect(participantNotifications(token, { kind: 'list' })).rejects.toThrow();
  });
  it('binds signed Google evidence to its pilot and invalidates it before admission', async () => {
    const redirectUri = 'https://app.example.test/api/portal/auth/google/callback';
    const google = simulatedGoogle(redirectUri);
    const core = createPortalGoogleOidc({ ...options, redirectUri }, store, google.transport);
    const context = { purpose: 'portal-login' as const, expectedCrmUserId: null };
    const attempt = await core.begin(context);
    await core.complete(
      google.use(attempt.authorizationUrl, { claims: { sub: 'participant-test' } }),
      attempt.browserToken,
      context,
    );
    const ref = core.evidenceReference(attempt.attemptId, attempt.browserToken, context);
    vi.stubEnv('NOTIFICATION_PILOT', JSON.stringify({ ...config, pilot: randomUUID() }));
    await expect(participant.finish(ref, credentials)).rejects.toThrow();
    allow();
    const issued = await participant.finish(ref, credentials);
    await expect(participant.finish(ref, credentials)).rejects.toThrow();
    await expect(authenticate(issued.token)).resolves.toMatchObject({ userId: user });
    await expect(authenticateIdentitySession(issued.token, 'crm')).resolves.toBeUndefined();
    await expect(finish(await begin(), 'unknown-subject')).rejects.toThrow();
    const late = await begin();
    await execute('UPDATE education_person_links SET person_id=2 WHERE user_id=?', [user]);
    await execute('UPDATE education_person_links SET person_id=1 WHERE user_id=?', [user]);
    await expect(store.claim(late.stateHash, late)).rejects.toThrow();
    await expect(authenticate(issued.token)).rejects.toThrow();
  });
  it('revokes through administration without affecting the CRM session', async () => {
    await execute(
      "INSERT INTO identity_external_accounts(provider,subject,user_id) VALUES ('google','admin-qa',?)",
      [actor],
    );
    const admin = await createIdentitySession(actor, 'crm', 3600000);
    const old = await login();
    for (const enabled of [false, true]) {
      const [state] = await query<{ revision: number }>(
        'SELECT revision FROM education_state WHERE id=1',
      );
      await mutateEducation(admin.token, {
        operationId: randomUUID(),
        kind: 'link',
        reason: 'Synthetic test',
        expectedRevision: state.revision,
        personId: 1,
        userId: user,
        enabled,
        associationConfirmed: true,
      });
    }
    await expect(authenticate(old)).rejects.toThrow();
    await expect(authenticate(await login())).resolves.toMatchObject({ userId: user });
    await expect(authenticateIdentitySession(admin.token, 'crm')).resolves.toBeDefined();
  });
  it('uses the split-host Google callback, participant cookie, session and inbox through HTTP', async () => {
    const origin = 'https://app.example.test',
      redirectUri = origin + '/api/portal/auth/google/callback';
    vi.stubEnv('PARTICIPANT_GOOGLE_REDIRECT_URI', redirectUri);
    const google = simulatedGoogle(redirectUri);
    const csrfKey = randomBytes(32).toString('hex');
    vi.stubEnv('PORTAL_CSRF_KEY', csrfKey);
    const fake = vi.spyOn(runtime, 'portalEnvironment').mockReturnValue({
      google: { ...options, redirectUri },
      csrfKey,
      store,
      sessions: runtime.portalPresentationSessions(participant),
      transport: google.transport,
    });
    const app = request(createApp({}, {}, {}, false, false));
    fake.mockRestore();
    const cookie = (r: request.Response) =>
      (r.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]);
    const api = '/api/portal/auth';
    const headers = { Host: 'app.example.test', Origin: origin };
    const session = await app
      .get(api + '/session')
      .set(headers)
      .expect(200);
    const start = await app
      .post(api + '/google/start')
      .set(headers)
      .set('Cookie', cookie(session))
      .set('X-Portal-CSRF', session.body.csrf)
      .expect(200);
    const callback = new URL(
      google.use(start.body.authorizationUrl, { claims: { sub: 'participant-test' } }),
    );
    const cookies = [...cookie(session), ...cookie(start)];
    await app
      .get(callback.pathname + callback.search)
      .set(headers)
      .set('Cookie', cookies)
      .expect(303);
    const page = await app.get('/app/auth/return').set(headers).set('Cookie', cookies).expect(200);
    expect(page.text).toContain("location.replace('/app/participantes')");
    const csrf = page.text.match(/name="csrf" value="([^"]+)"/)?.[1];
    if (!csrf) throw Error('Missing CSRF');
    const done = await app
      .post(api + '/google/finish')
      .set(headers)
      .set('Cookie', cookies)
      .set('X-Portal-CSRF', csrf)
      .expect(200);
    const auth = cookie(done);
    expect(auth[0].startsWith('__Host-prisma_portal=')).toBe(true);
    const status = await app
      .get(api + '/session')
      .set(headers)
      .set('Cookie', auth)
      .expect(200);
    expect(status.body.identity.context).toBe('participant');
    const message = await prepare();
    await send(message);
    const inbox = () =>
      app
        .post('/api/facilitators/inbox')
        .set(headers)
        .set('Cookie', auth)
        .set('X-Oberon-Request', '1')
        .set('X-Oberon-Tab', randomUUID());
    const { operation } = message.confirmation;
    expect((await inbox().send({ kind: 'list' }).expect(200)).body).toMatchObject([{ operation }]);
    await inbox().send({ kind: 'open', operation }).expect(200);
    if (process.env.QA_NOTIFICATION_CHROME_PORT_FILE) {
      const visited = await runParticipantBrowser(
        app,
        origin,
        process.env.QA_NOTIFICATION_CHROME_PORT_FILE,
        (url) => google.use(url, { claims: { sub: 'participant-test' } }),
      );
      expect(visited).toContain('POST /api/facilitators/inbox');
      expect(visited).toContain('POST /api/portal/auth/logout');
      console.log(
        'Chrome OIDC: synthetic Google, callback, participant return, inbox, opening and logout passed.',
      );
    }
  }, 30000);
  it.each(['', 'purge-only'])(
    'allows only protected participant logout when pilot is %j',
    async (disabled) => {
      const live = await login();
      const pending = await begin();
      const headers = { Host: 'app.example.test', Origin: 'https://app.example.test' };
      const api = '/api/portal/auth';
      const cookie = '__Host-prisma_portal=' + live;
      vi.stubEnv('PORTAL_CSRF_KEY', randomBytes(32).toString('hex'));
      vi.stubEnv(
        'PARTICIPANT_GOOGLE_REDIRECT_URI',
        disabled ? headers.Origin + api + '/google/callback' : '',
      );
      vi.stubEnv('NOTIFICATION_PILOT', disabled);
      try {
        const app = request(createApp({}, {}, {}, false, false));
        await app.get('/app/auth/recovery').set(headers).expect(200);
        await app
          .post(api + '/google/start')
          .set(headers)
          .expect(404);
        await app
          .post(api + '/google/finish')
          .set(headers)
          .expect(404);
        await app
          .get(api + '/session')
          .set(headers)
          .set('Cookie', cookie)
          .expect(404);
        await expect(begin()).rejects.toThrow();
        await expect(finish(pending)).rejects.toThrow();
        expect(() => participantNotifications(live, { kind: 'list' })).toThrow();
        const challenge = await app
          .get(api + '/logout-csrf')
          .set(headers)
          .set('Cookie', cookie)
          .expect(200);
        const csrfCookie = challenge.headers['set-cookie'][0];
        expect(csrfCookie).toContain('Secure');
        expect(csrfCookie).toContain('HttpOnly');
        const logout = () =>
          app
            .post(api + '/logout')
            .set(headers)
            .set('Cookie', [cookie, csrfCookie.split(';')[0]]);
        await logout().expect(403);
        await logout()
          .set('Origin', 'https://example.test')
          .set('X-Portal-CSRF', challenge.body.csrf)
          .expect(403);
        const closed = await logout().set('X-Portal-CSRF', challenge.body.csrf).expect(200);
        expect(closed.body.authenticated).toBe(false);
        expect(closed.headers['set-cookie'][0]).toContain('__Host-prisma_portal=;');
      } finally {
        allow();
      }
      await expect(authenticate(live)).rejects.toThrow();
      await expect(participantNotifications(live, { kind: 'list' })).rejects.toThrow();
      await expect(authenticate(await login())).resolves.toMatchObject({ userId: user });
    },
  );

  it.each([true, false])(
    'ignores foreign correlations during logout (participant %s)',
    async (isParticipant) => {
      const foreign = mysqlPortalOidcStore(!isParticipant);
      const correlation = await begin(foreign);
      await createPortalSessionService(isParticipant).logout({ portalTokens: [], correlation });
      await foreign.claim(correlation.stateHash, correlation);
      const other = mysqlPortalOidcStore(isParticipant);
      await expect(other.cancel(correlation.id, correlation.browserHash)).rejects.toThrow();
      await expect(other.invalidate(correlation)).rejects.toThrow();
      await foreign.verify(correlation, {
        subject: 'participant-test',
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60000,
        authenticationTime: null,
      });
    },
  );

  it('recovers participant correlations after rotation and cancellation while disabled', async () => {
    const consumed = await begin();
    const issued = await finish(consumed);
    const pending = await begin();
    vi.stubEnv('NOTIFICATION_PILOT', JSON.stringify({ ...config, pilot: randomUUID() }));
    try {
      await participant.logout({ portalTokens: [], correlation: consumed });
      vi.stubEnv('NOTIFICATION_PILOT', '');
      await expect(store.cancel(pending.id, pending.browserHash)).resolves.toEqual({
        issuedSessionHash: null,
      });
    } finally {
      allow();
    }
    await expect(authenticate(issued.token)).rejects.toThrow();
    await expect(finish(pending)).rejects.toThrow();
  });
  it('fails closed when 033 objects exist without migration registration', async () => {
    const live = await login();
    await execute("DELETE FROM schema_migrations WHERE name='033.sql'");
    try {
      await expect(migrate('033.sql')).rejects.toThrow('parcial');
      await expect(begin()).rejects.toThrow();
      await expect(authenticate(live)).rejects.toThrow();
      await expect(participantNotifications(live, { kind: 'list' })).rejects.toThrow();
    } finally {
      await execute("INSERT INTO schema_migrations(name) VALUES ('033.sql')");
    }
  });
  it('keeps authorized history outside the current emission period and returns only recipient names and opening data', async () => {
    const draft = await prepare();
    await send(draft);
    const [before] = (await history()) as { recipients: unknown[] }[];
    expect(before.recipients).toEqual([{ person: 1, name: 'QA Synthetic', opened: null }]);
    await execute('UPDATE periods SET month=IF(month=1,2,1) WHERE id=1');
    try {
      expect(await send({ kind: 'scope', activity: 1 })).toMatchObject({ groups: [] });
      expect(await history()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ operation: draft.confirmation.operation }),
        ]),
      );
      vi.stubEnv(
        'NOTIFICATION_PILOT',
        JSON.stringify({ ...config, activities: [{ activity: 1, groups: [3] }] }),
      );
      expect(await history()).toEqual([]);
    } finally {
      const [year, month] = commercialDate(Date.now()).split('-').map(Number);
      await execute('UPDATE periods SET year=?,month=? WHERE id=1', [year, month]);
      allow();
      await maintainNotifications('recover');
    }
  });
  describe('voluntary push', () => {
    const installation = randomBytes(32).toString('hex');
    const key = webpush.generateVAPIDKeys();
    const subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic-token',
      keys: {
        auth: randomBytes(16).toString('base64url'),
        p256dh: webpush.generateVAPIDKeys().publicKey,
      },
    };
    const push = async (kind: string, extra = {}) =>
      participantNotifications(token, { kind, ...extra }, installation);
    const consent = async () => {
      const status = await push('pushStatus');
      if (!('binding' in status)) throw Error('Missing consent binding');
      return push('subscribe', { subscription, binding: status.binding });
    };
    const transport = vi.fn(
      async (_url: string, _options: RequestInit) => new Response(null, { status: 201 }),
    );
    const pushSettings = JSON.stringify({
      ...key,
      subject: 'mailto:test@example.test',
      generation: randomUUID(),
      encryption: randomBytes(32).toString('base64url'),
    });
    beforeAll(async () => {
      vi.stubEnv('NOTIFICATION_PUSH', pushSettings);
      await maintainNotifications('recover');
      token = await login();
    });
    it('rejects arbitrary destinations, roles and caller-selected identities', async () => {
      const status = await push('pushStatus');
      if (!('binding' in status)) throw Error('Missing consent binding');
      const { binding } = status;
      expect(status).toMatchObject({ active: false, publicKey: key.publicKey });
      await expect(push('subscribe', { subscription, user, binding })).rejects.toThrow();
      for (const endpoint of [
        'https://localhost/x',
        'https://fcm.googleapis.com.example.test/fcm/send/x',
        'https://fcm.googleapis.com/other',
      ])
        await expect(
          push('subscribe', { subscription: { ...subscription, endpoint }, binding }),
        ).rejects.toThrow();
      await expect(
        participantNotifications(
          personal,
          { kind: 'subscribe', subscription, binding },
          installation,
        ),
      ).rejects.toThrow();
    });
    it('sends only new notices once after absolute session expiry and revokes on explicit logout even without a session', async () => {
      await send(await prepare());
      await consent();
      const cmd = await prepare();
      await Promise.all([send(cmd), send(cmd)]);
      await execute('UPDATE identity_sessions SET created_at=1,expires_at=2 WHERE token_hash=?', [
        sessionDigest(token),
      ]);
      await expect(read(cmd.confirmation.operation)).rejects.toThrow();
      const { dispatchPush } = await import('../server/notification-dispatch');
      await Promise.all([dispatchPush(transport), dispatchPush(transport)]);
      expect(transport).toHaveBeenCalledTimes(1);
      const [url, req] = transport.mock.calls[0];
      expect(url).toBe(subscription.endpoint);
      expect(req.redirect).toBe('error');
      expect(String(req.body)).not.toContain(draft.title);
      expect(await query('SELECT state FROM notification_push_jobs')).toEqual([
        { state: 'accepted' },
      ]);
      await send(await prepare());
      await participant.logout({ portalTokens: [], installation });
      await dispatchPush(transport);
      expect(transport).toHaveBeenCalledTimes(1);
      token = await login();
      expect(await push('pushStatus')).toMatchObject({ active: false });
    });
    it('keeps an unaffected grant, drops the last one permanently and cancels on withdrawal', async () => {
      const { dispatchPush } = await import('../server/notification-dispatch');
      transport.mockClear();
      await consent();
      await send(await prepare());
      await enrollment([2]);
      await dispatchPush(transport);
      expect(transport).toHaveBeenCalledTimes(1);
      await send(await prepare());
      await enrollment([1]);
      await enrollment([1, 2]);
      await dispatchPush(transport);
      expect(transport).toHaveBeenCalledTimes(1);
      await send(await prepare());
      await push('unsubscribe');
      await consent();
      await dispatchPush(transport);
      expect(transport).toHaveBeenCalledTimes(1);
    });
    it('rolls back revocation, then removes consent and jobs across disable and re-enable', async () => {
      await send(await prepare());
      await expect(
        transaction(async (db) => {
          await execute('UPDATE education_person_links SET enabled=0', [], db);
          throw Error('rollback');
        }),
      ).rejects.toThrow('rollback');
      expect(await push('pushStatus')).toMatchObject({ active: true });
      await execute('UPDATE education_person_links SET enabled=0');
      await execute('UPDATE education_person_links SET enabled=1');
      token = await login();
      expect(await push('pushStatus')).toMatchObject({ active: false });
      expect(await query('SELECT state FROM notification_push_jobs')).toHaveLength(0);
    });
    it('bounds transient retries, invalidates gone endpoints and never retries uncertainty', async () => {
      const { dispatchPush } = await import('../server/notification-dispatch');
      await consent();
      transport.mockClear();
      const due = () => execute('UPDATE notification_push_jobs SET due_at=0');
      await send(await prepare());
      transport.mockImplementation(async () => new Response(null, { status: 503 }));
      for (let i = 0; i < 4; i++) {
        await due();
        await dispatchPush(transport);
      }
      expect(transport).toHaveBeenCalledTimes(3);
      await send(await prepare());
      transport.mockRejectedValueOnce(Error('unknown'));
      await dispatchPush(transport);
      await due();
      await dispatchPush(transport);
      expect(transport).toHaveBeenCalledTimes(4);
      await send(await prepare());
      transport.mockResolvedValueOnce(new Response(null, { status: 410 }));
      await dispatchPush(transport);
      expect(await push('pushStatus')).toMatchObject({ active: false });
    });
    it('binds an opt-in to the session that rendered it and rejects reuse across logout', async () => {
      const status = await push('pushStatus');
      if (!('binding' in status)) throw Error('Missing consent binding');
      expect(status.binding).toMatch(/^[a-f0-9]{64}$/);
      const old = token;
      token = await login();
      await expect(push('subscribe', { subscription, binding: status.binding })).rejects.toThrow();
      await participant.logout({ portalTokens: [old] });
    });
    it('preserves other installations on logout and requires new consent after general revocation', async () => {
      const { dispatchPush } = await import('../server/notification-dispatch');
      transport.mockClear();
      transport.mockResolvedValue(new Response(null, { status: 201 }));
      await consent();
      const other = randomBytes(32).toString('hex');
      const second = await login();
      const status = await participantNotifications(second, { kind: 'pushStatus' }, other);
      if (!('binding' in status)) throw Error('Missing consent binding');
      await participantNotifications(
        second,
        {
          kind: 'subscribe',
          binding: status.binding,
          subscription: { ...subscription, endpoint: subscription.endpoint + '-second' },
        },
        other,
      );
      await send(await prepare());
      await participant.logout({ portalTokens: [token], installation });
      await dispatchPush(transport);
      expect(transport).toHaveBeenCalledTimes(1);
      expect(transport.mock.calls[0][0]).toBe(subscription.endpoint + '-second');
      await send(await prepare());
      await execute("UPDATE identity_users SET status='disabled' WHERE id=?", [user]);
      await execute("UPDATE identity_users SET status='enabled' WHERE id=?", [user]);
      await dispatchPush(transport);
      expect(transport).toHaveBeenCalledTimes(1);
      token = await login();
      expect(await query('SELECT id FROM notification_push_subscriptions')).toHaveLength(0);
    });
    it('blocks foreign recipients, lost assignments and expired work before contacting the provider', async () => {
      const { dispatchPush } = await import('../server/notification-dispatch');
      transport.mockClear();
      await consent();
      await send(await prepare());
      await execute('UPDATE facilitator_assignments SET enabled=0 WHERE activity_id=1');
      await dispatchPush(transport);
      await execute('UPDATE facilitator_assignments SET enabled=1 WHERE activity_id=1');
      await send(await prepare());
      await execute('UPDATE notification_push_jobs SET expires_at=1');
      await dispatchPush(transport);
      await send(await prepare());
      vi.stubEnv(
        'NOTIFICATION_PILOT',
        JSON.stringify({ ...config, recipients: [{ person: 1, user: randomUUID() }] }),
      );
      try {
        await dispatchPush(transport);
      } finally {
        allow();
      }
      await dispatchPush(transport);
      expect(transport).not.toHaveBeenCalled();
      await maintainNotifications('purge');
      expect(await query('SELECT id FROM notification_push_jobs WHERE expires_at=1')).toHaveLength(
        0,
      );
    });
    it('cancels by secure installation cookie with CSRF even after session expiry and pilot shutdown', async () => {
      const headers = { Host: 'app.example.test', Origin: 'https://app.example.test' };
      vi.stubEnv('PORTAL_CSRF_KEY', randomBytes(32).toString('hex'));
      const app = request(createApp({}, {}, {}, false, false));
      const auth = '__Host-prisma_portal=' + token;
      const inbox = () =>
        app
          .post('/api/facilitators/inbox')
          .set(headers)
          .set('X-Oberon-Request', '1')
          .set('X-Oberon-Tab', randomUUID());
      const status = await inbox().set('Cookie', auth).send({ kind: 'pushStatus' }).expect(200);
      const cookie = status.headers['set-cookie'][0];
      expect(cookie).toMatch(/^__Host-oberon_push=.*HttpOnly; Secure; SameSite=Strict/);
      const install = cookie.split(';')[0];
      const input = { kind: 'subscribe', subscription, binding: status.body.binding };
      await inbox()
        .set('Cookie', [auth, install])
        .set('Origin', 'https://example.test')
        .send(input)
        .expect(403);
      // An endpoint still owned by the previous installation cannot be taken over.
      await inbox().set('Cookie', [auth, install]).send(input).expect(403);
      await push('unsubscribe');
      await inbox().set('Cookie', [auth, install]).send(input).expect(200);
      await execute('UPDATE identity_sessions SET created_at=1,expires_at=2 WHERE token_hash=?', [
        sessionDigest(token),
      ]);
      await send(await prepare());
      expect(await query('SELECT id FROM notification_push_jobs')).toHaveLength(1);
      vi.stubEnv('NOTIFICATION_PILOT', 'purge-only');
      vi.stubEnv('NOTIFICATION_PUSH', '');
      try {
        const api = '/api/portal/auth/logout';
        const challenge = await app
          .get(api + '-csrf')
          .set(headers)
          .set('Cookie', install)
          .expect(200);
        const logout = () =>
          app
            .post(api)
            .set(headers)
            .set('Cookie', [install, challenge.headers['set-cookie'][0].split(';')[0]]);
        await logout().expect(403);
        expect(await query('SELECT id FROM notification_push_jobs')).toHaveLength(1);
        await logout().set('X-Portal-CSRF', challenge.body.csrf).expect(200);
        expect(await query('SELECT id FROM notification_push_subscriptions')).toHaveLength(0);
        expect(await query('SELECT id FROM notification_push_jobs')).toHaveLength(0);
      } finally {
        allow();
        vi.stubEnv('NOTIFICATION_PUSH', pushSettings);
      }
      token = await login();
    });
    it('drops prior jobs on global revocation even without a live session, caps D10 and isolates generation changes', async () => {
      const { dispatchPush } = await import('../server/notification-dispatch');
      transport.mockClear();
      await consent();
      for (let i = 0; i < 11; i++) await send(await prepare());
      expect(await query('SELECT id FROM notification_push_jobs')).toHaveLength(10);
      vi.stubEnv(
        'NOTIFICATION_PUSH',
        JSON.stringify({ ...JSON.parse(pushSettings), generation: randomUUID() }),
      );
      try {
        await dispatchPush(transport);
      } finally {
        vi.stubEnv('NOTIFICATION_PUSH', pushSettings);
      }
      expect(transport).not.toHaveBeenCalled();
      await execute('UPDATE identity_sessions SET created_at=1,expires_at=2 WHERE token_hash=?', [
        sessionDigest(token),
      ]);
      await revokeIdentitySessions(user, actor);
      token = await login();
      expect(await push('pushStatus')).toMatchObject({ active: false });
      await consent();
      await dispatchPush(transport);
      expect(transport).not.toHaveBeenCalled();
      await push('unsubscribe');
    });
    it('blocks restored, revoked and historical jobs', async () => {
      const { dispatchPush } = await import('../server/notification-dispatch');
      transport.mockClear();
      await consent();
      await send(await prepare());
      await maintainNotifications('recover');
      await dispatchPush(transport);
      expect(transport).not.toHaveBeenCalled();
      expect(await query('SELECT id FROM notification_push_subscriptions')).toHaveLength(0);
    });
  });
});
