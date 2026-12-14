import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { commercialDate } from '../shared/education.js';
import { execute, query, transaction, type Connection } from './db.js';
import { AppError } from './errors.js';
import { withActivity } from './facilitator-access.js';
import { atomic, audit, denied, time, profile, owner } from './facilitator-store.js';
import { id, groups, type Pilot, pilotConfig } from './notification-pilot.js';
import { enqueuePush, managePush, pushCommands, hasPush } from './notification-push.js';
import { participantPrincipal } from './participant-principal.js';

const day = 86400000;
const event = 'notification.pilot.issued';
const segmenter = new Intl.Segmenter('es', { granularity: 'grapheme' });
// Bound the UTF-8 bytes before segmenting. Each utf8mb4 TEXT column holds 65,535 bytes.
const maxTextBytes = 8192;
const plain = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .refine((value) => Buffer.byteLength(value, 'utf8') <= maxTextBytes, {
      message: 'El texto supera los 8.192 bytes UTF-8.',
      abort: true,
    })
    .refine(
      (value) =>
        !/[\p{Cs}]/u.test(value) &&
        !value.includes('\0') &&
        Array.from(segmenter.segment(value)).length <= limit,
      'Texto inválido o demasiado largo.',
    );
const draft = { activity: id, groups, title: plain(50), message: plain(300) };
const confirmation = z.strictObject({
  operation: z.uuid(),
  expires: z.number().int().positive(),
  audience: z.string().regex(/^[a-f0-9]{64}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
});
const command = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('preview'), ...draft }),
  z.strictObject({ kind: z.literal('issue'), ...draft, confirmation }),
  z.strictObject({ kind: z.literal('history'), activity: id }),
  z.strictObject({ kind: z.literal('scope'), activity: id }),
]);
interface Member {
  person: number;
  slot: number;
  membership: number;
  groupId: number;
  offering: number;
}
interface Group {
  mode: 'individual' | 'group';
  id: number;
  year: number;
  month: number;
  name: string;
  day: number;
  start: string;
  end: string;
}
function permitted(p: Pilot, activity: number) {
  const allowed = p.activities.find((a) => a.activity === activity);
  if (!allowed) throw denied();
  return allowed.groups;
}
const marks = (values: number[]) => values.map(() => '?').join(',');
const currentMonth = (now: number) => commercialDate(now).slice(0, 7);
async function authorizedGroups(
  db: Connection,
  p: Pilot,
  activity: number,
  selected: number[],
  now?: number,
) {
  const allowed = permitted(p, activity);
  if (selected.some((g) => !allowed.includes(g))) throw denied();
  const rows = await query<Group>(
    `SELECT s.id,p.year,p.month,a.name,o.mode,s.day,s.start,s.end
 FROM facilitator_profiles f JOIN schedule_instructors i ON i.instructor_id=f.instructor_id
 JOIN activity_schedules s ON s.id=i.schedule_id AND s.active=1
 JOIN period_activities o ON o.id=s.offering_id AND o.active=1
 JOIN activities a ON a.id=o.activity_id AND a.active=1
 JOIN periods p ON p.id=o.period_id
 WHERE f.user_id=? AND a.id=? AND s.id IN (${marks(selected)}) ORDER BY s.id FOR UPDATE`,
    [p.effective, activity, ...selected],
    db,
  );
  if (now === undefined) return rows;
  return rows.filter((r) => r.year + '-' + String(r.month).padStart(2, '0') === currentMonth(now));
}
async function resolveAudience(db: Connection, p: Pilot, selected: number[]) {
  const members = await query<Member>(
    `SELECT e.person_id person,x.id slot,m.id membership,s.id groupId,o.id offering
 FROM activity_schedules s JOIN period_activities o ON o.id=s.offering_id
 JOIN enrollment_slots x ON x.schedule_id=s.id JOIN enrollments e ON e.id=x.enrollment_id
 AND e.period_id=o.period_id AND e.activity_id=o.activity_id
 JOIN people pe ON pe.id=e.person_id AND pe.activo=1
 JOIN period_memberships m ON m.person_id=e.person_id AND m.period_id=e.period_id
 WHERE s.id IN (${marks(selected)}) ORDER BY e.person_id,s.id,x.id FOR UPDATE`,
    selected,
    db,
  );
  if (members.some((m) => !p.recipients.some((r) => r.person === m.person))) throw denied();
  if (!members.length) throw new AppError(409, 'No hay destinatarios vigentes.');
  return members;
}

const refresh = () => new AppError(409, 'Volvé a confirmar el alcance.');
async function signingKey(db: Connection) {
  const [row] = await query<{ secret: Buffer }>(
    'SELECT secret FROM notification_pilot_control WHERE id=1 FOR UPDATE',
    [],
    db,
  );
  if (!row) throw denied();
  return row.secret;
}
const label = (name: string) =>
  /^Inclusión Digital\s*\+50$/iu.test(name.trim()) ? 'Inclusión Digital' : name;

export function facilitatorNotifications(
  token: string,
  delegation: string | null,
  proof: string,
  raw: unknown,
) {
  const p = pilotConfig();
  const input = command.parse(raw);
  const { activity } = input;
  return withActivity(
    token,
    delegation,
    activity,
    async (db, scope) => {
      if (!p.actors.includes(scope.actor) || scope.effective !== p.effective) throw denied();
      const key = await signingKey(db);
      const now = await time(db);
      permitted(p, activity);
      if (input.kind === 'scope') {
        const rows = await authorizedGroups(db, p, activity, permitted(p, activity), now);
        if ((await time(db)) >= scope.expiresAt) throw denied();
        return {
          activity,
          mode: rows[0]?.mode ?? null,
          activityName: rows.length ? label(rows[0].name) : '',
          groups: rows.map(({ id, day, start, end }) => ({ id, day, start, end })),
        };
      }
      if (input.kind === 'history') {
        const messages = await history(db, p, activity, now);
        const at = await time(db);
        if (at >= scope.expiresAt) throw denied();
        return messages.filter((row) => row.issued > at - 90 * day);
      }
      const { title, message, groups: selected } = input;
      const checked = await authorizedGroups(db, p, activity, selected, now);
      if (checked.length !== selected.length) throw denied();
      const sign = (data: unknown) =>
        createHmac('sha256', key).update(JSON.stringify(data)).digest('hex');
      const signature = (op: string, expires: number, audience: string) =>
        sign([
          p.pilot,
          scope.actor,
          scope.effective,
          scope.delegation,
          activity,
          selected,
          title,
          message,
          op,
          expires,
          audience,
        ]);
      if (input.kind === 'issue') {
        const c = input.confirmation;
        if (
          !timingSafeEqual(
            Buffer.from(signature(c.operation, c.expires, c.audience), 'hex'),
            Buffer.from(c.signature, 'hex'),
          )
        )
          throw denied();
        const [receipt] = await query<{ available: number }>(
          `SELECT EXISTS(SELECT 1 FROM notification_pilot_messages m WHERE m.operation_id=f.operation_id AND m.pilot=? AND m.issued_at>?) available
      FROM facilitator_events f WHERE operation_id=? AND event=? AND actor_id=? AND effective_id=? FOR UPDATE`,
          [p.pilot, now - 90 * day, c.operation, event, scope.actor, p.effective],
          db,
        );
        if (receipt)
          return { status: receipt.available ? 'issued' : 'removed', operation: c.operation };
        if (c.expires <= now) throw refresh();
      }
      const members = await resolveAudience(db, p, selected);
      const people = [...new Set(members.map((m) => m.person))];
      const audience = sign(members);
      const issued = await time(db);
      if (issued >= scope.expiresAt || currentMonth(issued) !== currentMonth(now)) throw denied();
      if (input.kind === 'preview') {
        const operation = randomUUID(),
          expires = issued + 300000;
        return {
          activity,
          activityName: label(checked[0].name),
          title,
          message,
          groups: selected,
          count: people.length,
          confirmation: {
            operation,
            expires,
            audience,
            signature: signature(operation, expires, audience),
          },
        };
      }
      const c = input.confirmation;
      if (c.audience !== audience || c.expires <= issued) throw refresh();
      // withActivity serializes authority changes and D10 across all activities of the effective profile.
      const old = await query<{ id: number }>(
        'SELECT id FROM notification_pilot_messages WHERE pilot=? AND effective_id=? ORDER BY id DESC FOR UPDATE',
        [p.pilot, p.effective],
        db,
      );
      for (const row of old.slice(9))
        await execute('DELETE FROM notification_pilot_messages WHERE id=?', [row.id], db);
      await audit(db, scope.actor, event, p.effective, activity, scope.delegation, c.operation);
      const mid = (
        await execute(
          'INSERT INTO notification_pilot_messages(pilot,operation_id,effective_id,activity_id,title,message,issued_at) VALUES (?,?,?,?,?,?,?)',
          [p.pilot, c.operation, p.effective, activity, title, message, issued],
          db,
        )
      ).insertId;
      for (const group of selected)
        await execute('INSERT INTO notification_pilot_groups VALUES (?,?)', [mid, group], db);
      for (const person of people)
        await execute(
          'INSERT INTO notification_pilot_recipients(message_id,person_id) VALUES (?,?)',
          [mid, person],
          db,
        );
      for (const m of members)
        await execute(
          'INSERT INTO notification_pilot_grants VALUES (?,?,?,?,?,?,?)',
          [mid, m.person, m.groupId, m.slot, m.membership, activity, m.offering],
          db,
        );
      await enqueuePush(db, p, mid, issued);
      return { status: 'issued', operation: c.operation };
    },
    proof,
  );
}
interface Message {
  operation: string;
  title: string;
  message: string;
  issued: number;
  activity: number;
  name: string;
}
async function history(db: Connection, p: Pilot, activity: number, now: number) {
  const rows = await query<Omit<Message, 'name'> & { id: number }>(
    `SELECT id,operation_id operation,title,message,issued_at issued,activity_id activity FROM notification_pilot_messages
 WHERE pilot=? AND effective_id=? AND activity_id=? AND issued_at>? ORDER BY id DESC FOR UPDATE`,
    [p.pilot, p.effective, activity, now - 90 * day],
    db,
  );
  const messages = [];
  for (const { id, ...row } of rows) {
    const groupIds = (
      await query<{ schedule_id: number }>(
        'SELECT schedule_id FROM notification_pilot_groups WHERE message_id=? ORDER BY schedule_id FOR UPDATE',
        [id],
        db,
      )
    ).map((g) => g.schedule_id);
    if (!groupIds.length) throw denied();
    if (groupIds.some((id) => !permitted(p, activity).includes(id))) continue;
    const checked = await authorizedGroups(db, p, activity, groupIds);
    if (checked.length !== groupIds.length) continue;
    const recipients = await query<{ person: number; name: string; opened: number | null }>(
      "SELECT r.person_id person, CONCAT_WS(' ',p.nombre,p.apellido) name, r.opened_at opened FROM notification_pilot_recipients r JOIN people p ON p.id=r.person_id WHERE r.message_id=? ORDER BY r.person_id FOR UPDATE",
      [id],
      db,
    );
    if (recipients.some((r) => !p.recipients.some((a) => a.person === r.person))) continue;
    messages.push({
      ...row,
      activityName: label(checked[0].name),
      groups: groupIds,
      recipients,
      count: recipients.length,
      opened: recipients.filter((r) => r.opened !== null).length,
    });
  }
  return messages;
}

const grantSource = `   FROM notification_pilot_messages m JOIN notification_pilot_recipients r ON r.message_id=m.id
   JOIN notification_pilot_grants g ON g.message_id=m.id AND g.person_id=r.person_id
   JOIN enrollment_slots x ON x.id=g.slot_id AND x.schedule_id=g.schedule_id
   JOIN enrollments e ON e.id=x.enrollment_id AND e.person_id=r.person_id AND e.activity_id=m.activity_id
   JOIN period_memberships pm ON pm.id=g.membership_id AND pm.person_id=e.person_id AND pm.period_id=e.period_id
   JOIN activity_schedules s ON s.id=g.schedule_id AND s.active=1
   JOIN period_activities o ON o.id=s.offering_id AND o.id=g.offering_id AND o.active=1 AND o.activity_id=m.activity_id AND o.period_id=e.period_id
   JOIN activities a ON a.id=m.activity_id AND a.active=1
   JOIN periods per ON per.id=e.period_id AND per.year=? AND per.month=?
   WHERE m.pilot=? AND m.effective_id=? AND r.person_id=? AND m.issued_at>?
`;
export async function pushActivity(
  db: Connection,
  p: Pilot,
  mid: number,
  person: number,
  now: number,
) {
  const [message] = await query<{ activity: number; actor: string; delegation: string | null }>(
    `SELECT m.activity_id activity,f.actor_id actor,f.delegation_id delegation
 FROM notification_pilot_messages m JOIN facilitator_events f ON f.operation_id=m.operation_id AND f.event=? AND f.activity_id=m.activity_id AND f.effective_id=m.effective_id
 WHERE m.id=? AND m.pilot=? AND m.effective_id=? FOR UPDATE`,
    [event, mid, p.pilot, p.effective],
    db,
  );
  if (!message || !p.actors.includes(message.actor)) throw denied();
  const { activity, actor, delegation } = message;
  if ((await profile(db, p.effective)).suspended) throw denied();
  const [grant] = await query<{ revision: number }>(
    'SELECT revision FROM facilitator_assignments WHERE user_id=? AND activity_id=? AND enabled=1 FOR UPDATE',
    [p.effective, activity],
    db,
  );
  if (!grant) throw denied();
  if (delegation) {
    if (!(await owner(db, actor)).can_delegate) throw denied();
    const [valid] = await query(
      `SELECT d.id FROM facilitator_delegations d JOIN facilitator_sessions s ON s.id=d.session_id
 WHERE d.id=? AND d.user_id=? AND d.activity_id=? AND d.revoked_at IS NULL AND d.expires_at>? AND d.assignment_revision=? AND s.user_id=? AND s.kind='owner' AND s.revoked_at IS NULL AND s.expires_at>? FOR UPDATE`,
      [delegation, p.effective, activity, now, grant.revision, actor, now],
      db,
    );
    if (!valid) throw denied();
  } else if (actor !== p.effective) throw denied();
  const selected = (
    await query<{ schedule_id: number }>(
      'SELECT schedule_id FROM notification_pilot_groups WHERE message_id=? FOR UPDATE',
      [mid],
      db,
    )
  ).map((g) => g.schedule_id);
  if (
    !selected.length ||
    (await authorizedGroups(db, p, activity, selected, now)).length !== selected.length
  )
    throw denied();
  const original = await query<{ person_id: number }>(
    'SELECT person_id FROM notification_pilot_recipients WHERE message_id=? FOR UPDATE',
    [mid],
    db,
  );
  if (original.some((o) => !p.recipients.some((r) => r.person === o.person_id))) throw denied();
  const [row] = await query<{ name: string }>(
    `SELECT a.name ${grantSource} AND m.id=? AND g.schedule_id IN (${marks(selected)}) FOR UPDATE`,
    [
      ...currentMonth(now).split('-').map(Number),
      p.pilot,
      p.effective,
      person,
      now - 90 * day,
      mid,
      ...selected,
    ],
    db,
  );
  if (!row || currentMonth(now) !== currentMonth(await time(db))) throw denied();
  return label(row.name);
}

const inbox = z.discriminatedUnion('kind', [
  ...pushCommands,
  z.strictObject({ kind: z.literal('list') }),
  z.strictObject({ kind: z.literal('open'), operation: z.uuid() }),
]);
export function participantNotifications(token: string, raw: unknown, installation?: string) {
  const p = pilotConfig();
  const input = inbox.parse(raw);
  return atomic(async (db) => {
    const control = await signingKey(db);
    const principal = await participantPrincipal(db, token);
    if (input.kind !== 'list' && input.kind !== 'open')
      return managePush(db, p, principal, token, installation, input, control);
    const now = await time(db);
    const rows = await query<Message & { id: number; opened: number | null; groupId: number }>(
      `SELECT m.id,m.operation_id operation,m.title,m.message,m.issued_at issued,m.activity_id activity,a.name,r.opened_at opened,g.schedule_id groupId
${grantSource}
   ORDER BY m.id DESC FOR UPDATE`,
      [
        ...currentMonth(now).split('-').map(Number),
        p.pilot,
        p.effective,
        principal.person,
        now - 90 * day,
      ],
      db,
    );
    const at = await time(db);
    if (principal.expires <= at || currentMonth(now) !== currentMonth(at)) throw denied();
    const visible = [
      ...new Map(
        rows
          .filter((r) => r.issued > at - 90 * day && permitted(p, r.activity).includes(r.groupId))
          .map((r) => [r.id, r]),
      ).values(),
    ];
    if (input.kind === 'list')
      return visible.map(({ operation, title, issued, opened, name }) => ({
        operation,
        title,
        issued,
        opened,
        activityName: label(name),
      }));
    const row = visible.find((r) => r.operation === input.operation);
    if (!row) throw denied();
    await execute(
      'UPDATE notification_pilot_recipients SET opened_at=? WHERE message_id=? AND person_id=? AND opened_at IS NULL',
      [at, row.id, principal.person],
      db,
    );
    return {
      operation: row.operation,
      title: row.title,
      message: row.message,
      issued: row.issued,
      opened: row.opened ?? at,
      activityName: label(row.name),
    };
  });
}

// Internal maintenance only. Recovery must run offline before reopening the portal.
export function maintainNotifications(mode: 'purge' | 'recover') {
  return transaction(async (db) => {
    await signingKey(db);
    if (await hasPush(db)) {
      if (mode === 'recover') await execute('DELETE FROM notification_push_subscriptions', [], db);
      else {
        const now = await time(db);
        await execute('DELETE FROM notification_push_jobs WHERE expires_at<=?', [now], db);
        await execute('DELETE FROM notification_push_subscriptions WHERE expires_at<=?', [now], db);
      }
    }
    if (mode === 'recover') {
      await execute(
        'UPDATE notification_pilot_control SET secret=RANDOM_BYTES(32) WHERE id=1',
        [],
        db,
      );
      await execute('DELETE FROM notification_pilot_messages', [], db);
    } else {
      await execute(
        'DELETE FROM notification_pilot_messages WHERE issued_at<=?',
        [(await time(db)) - 90 * day + 3600000],
        db,
      );
    }
    await execute(
      'DELETE FROM facilitator_events WHERE event=? AND created_at<=CURRENT_TIMESTAMP(3)-INTERVAL 180 DAY',
      [event],
      db,
    );
  });
}

export function startNotificationPurge() {
  if (!process.env.NOTIFICATION_PILOT) return () => undefined;
  if (process.env.NOTIFICATION_PILOT !== 'purge-only') {
    try {
      pilotConfig();
    } catch {
      console.error('Invalid notification pilot configuration. Access disabled.');
      return () => undefined;
    }
  }
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await maintainNotifications('purge');
    } catch {
      console.error('Notification purge failed. Check the pilot database and retention deadline.');
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(() => void run(), 3600000);
  timer.unref();
  return () => clearInterval(timer);
}
