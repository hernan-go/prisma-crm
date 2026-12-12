import { query, type Connection } from './db.js';
import { sessionDigest } from './identity.js';
import { denied } from './facilitator-store.js';
import { pilotConfig } from './notification-pilot.js';

export async function participantAdmission(db: Connection, user: string) {
  const configured = pilotConfig().recipients.find((r) => r.user === user);
  if (!configured) throw denied();
  const [link] = await query<{ person: number }>(
    `SELECT l.person_id person FROM education_person_links l
 JOIN people p ON p.id=l.person_id AND p.activo=1 JOIN identity_users u ON u.id=l.user_id AND u.status='enabled'
 JOIN identity_user_roles r ON r.user_id=u.id AND r.role='participant'
 WHERE l.enabled=1 AND l.user_id=? AND l.person_id=?
 AND NOT EXISTS(SELECT 1 FROM identity_user_roles x WHERE x.user_id=u.id AND x.role<>'participant' FOR UPDATE)
 AND NOT EXISTS(SELECT 1 FROM identity_instructor_links i WHERE i.user_id=u.id FOR UPDATE)
 AND EXISTS(SELECT 1 FROM identity_external_accounts a WHERE a.user_id=u.id AND a.provider='google' FOR UPDATE) FOR UPDATE`,
    [user, configured.person],
    db,
  );
  if (!link) throw denied();
  return link.person;
}

export async function participantPrincipal(db: Connection, token: string) {
  const hash = sessionDigest(token);
  if (!hash) throw denied();
  const [session] = await query<{ user: string; expires: number }>(
    `SELECT s.user_id user,s.expires_at expires FROM identity_sessions s
 JOIN identity_portal_oidc_attempts a ON a.issued_session_hash=s.token_hash AND a.status='consumed' AND a.expected_crm_user_id IS NULL AND a.participant_pilot=?
 JOIN schema_migrations m ON m.name='033.sql'
 JOIN portal_access_state p ON p.id=1 AND p.enabled=1 AND p.pilot_sealed=1 AND p.admissions_open=0 AND p.emergency_epoch=a.emergency_epoch
 WHERE s.token_hash=? AND s.application='participant' AND s.revoked_at IS NULL AND s.expires_at>CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) FOR UPDATE`,
    [pilotConfig().pilot, hash],
    db,
  );
  if (!session) throw denied();
  return { ...session, person: await participantAdmission(db, session.user) };
}
