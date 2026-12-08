import { driveEnabled } from './learning-drive.js';
import type {
  FacilitatorAgenda,
  FacilitatorWorkspaceProfile,
} from '../shared/facilitator-workspace.js';
import { commercialDate } from '../shared/education.js';
import { query, type Connection } from './db.js';
import {
  atomic,
  denied,
  owner,
  privileged,
  reinforced,
  session,
  time,
} from './facilitator-store.js';

export function workspaceProfile(personal: string, actor: string, proof: string) {
  return atomic<FacilitatorWorkspaceProfile>(async (db) => {
    const current = proof
      ? await privileged(db, await reinforced(db, actor, proof))
      : await session(db, personal, 'personal');
    const [user] = await query<{ display_name: string }>(
      'SELECT display_name FROM identity_users WHERE id=?',
      [current.user_id],
      db,
    );
    if (!user) throw denied();
    return {
      user: current.user_id,
      displayName: user.display_name,
      expiresAt: proof
        ? Math.min(Number(current.expires_at), Number(current.verified_at) + 3600000)
        : Number(current.expires_at),
      pdfMaterials: driveEnabled(),
      canDelegate: !!proof && !!(await owner(db, current.user_id)).can_delegate,
      activities: await query<{ id: number; name: string }>(
        `SELECT a.id,a.name FROM facilitator_assignments f
         JOIN activities a ON a.id=f.activity_id AND a.active=1
         JOIN facilitator_profiles p ON p.user_id=f.user_id
         JOIN instructors i ON i.id=p.instructor_id AND i.active=1
         JOIN identity_user_roles r ON r.user_id=f.user_id AND r.role='facilitator'
         WHERE f.user_id=? AND f.enabled=1 AND p.suspended=0 ORDER BY a.name,a.id`,
        [current.user_id],
        db,
      ),
    };
  });
}

type AgendaRow = {
  id: number;
  day: number;
  start: string;
  end: string;
  person_id: number | null;
  name: string | null;
  phone: string | null;
};

export async function facilitatorAgenda(db: Connection, effective: string, activity: number) {
  const date = commercialDate(await time(db));
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const rows = await query<AgendaRow>(
    `SELECT s.id,s.day,s.start,s.end,person.id person_id,
            CONCAT_WS(' ',person.nombre,person.apellido) name,person.telefono phone
     FROM facilitator_profiles fp
     JOIN schedule_instructors si ON si.instructor_id=fp.instructor_id
     JOIN activity_schedules s ON s.id=si.schedule_id AND s.active=1
     JOIN period_activities o ON o.id=s.offering_id AND o.activity_id=? AND o.active=1
     JOIN periods p ON p.id=o.period_id AND p.year=? AND p.month=?
     LEFT JOIN enrollments e ON e.activity_id=o.activity_id AND e.period_id=p.id
       AND EXISTS (SELECT 1 FROM enrollment_slots es WHERE es.schedule_id=s.id AND es.enrollment_id=e.id)
     LEFT JOIN people person ON person.id=e.person_id AND person.activo=1
     WHERE fp.user_id=?
     ORDER BY s.day,s.start,s.id,person.apellido,person.nombre,person.id`,
    [activity, year, month, effective],
    db,
  );
  const groups = new Map<number, FacilitatorAgenda['groups'][number]>();
  for (const row of rows) {
    let group = groups.get(row.id);
    if (!group) {
      group = { id: row.id, day: row.day, start: row.start, end: row.end, participants: [] };
      groups.set(row.id, group);
    }
    if (row.person_id !== null && row.name !== null)
      group.participants.push({ id: row.person_id, name: row.name, phone: row.phone });
  }
  return { year, month, groups: [...groups.values()] } satisfies FacilitatorAgenda;
}
