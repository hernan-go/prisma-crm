import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app';
import { execute, pool, query } from '../server/db';
import { migrate } from '../server/migrate';
import { disposableDatabase } from '../server/disposable-database';
import { atomic, issue, facilitatorContext } from '../server/facilitator-store';
import { sessionDigest } from '../server/identity';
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
  const token = randomBytes(32).toString('hex');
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
      "INSERT INTO identity_sessions(token_hash,user_id,application,created_at,expires_at) VALUES (?,?,'portal',?,?)",
      [sessionDigest(token), user, Date.now(), Date.now() + 600000],
    );
    await execute('INSERT INTO education_person_links VALUES (?,1,1)', [user]);
    await expect(read(operation)).rejects.toMatchObject({ status: 403 });
    allow();
    expect(await participantNotifications(token, { kind: 'list' })).toEqual([
      expect.objectContaining({ opened: null }),
    ]);
    const [a, b] = await Promise.all([read(operation), read(operation)]);
    expect(a).toEqual(b);
    expect(await history()).toMatchObject([{ count: 1, opened: 1 }]);
    await execute('UPDATE education_person_links SET enabled=0');
    await expect(read(operation)).rejects.toMatchObject({ status: 403 });
    await execute('UPDATE education_person_links SET enabled=1');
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
  });
});
