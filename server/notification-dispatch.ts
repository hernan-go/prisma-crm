import { pathToFileURL } from 'node:url';
import webpush from 'web-push';
import { execute, query, pool } from './db.js';
import { atomic, denied, time, facilitatorContext } from './facilitator-store.js';
import { participantAdmission } from './participant-principal.js';
import { pilotConfig } from './notification-pilot.js';
import { hasPush, pushConfig, unseal } from './notification-push.js';
import { pushActivity, maintainNotifications } from './notifications.js';
import { parseTarget, verifyTarget } from './portal-operations.js';
import { AppError } from './errors.js';
import { deployment } from './portal-host.js';

type Transport = (url: string, options: RequestInit) => Promise<Response>;
type Job = {
  id: number;
  subscription_id: number;
  message_id: number;
  expires_at: number;
  attempts: number;
};
type Destination = Parameters<typeof unseal>[0] & { expires_at: number };
export function pushPayload(activity: string) {
  return JSON.stringify({ activity, body: 'Tenés un nuevo comunicado.' });
}

// Commit the exclusive claim first. A crash or ambiguous response must never
// make a possibly accepted request eligible for automatic replay.
async function claim(pilot: string, generation: string) {
  return atomic(async (db) => {
    const now = await time(db);
    const [job] = await query<Job>(
      `SELECT j.* FROM notification_push_jobs j JOIN notification_push_subscriptions s ON s.id=j.subscription_id
 WHERE s.pilot=? AND s.generation=? AND j.state='ready' AND j.attempts<3 AND j.due_at<=? AND j.expires_at>? ORDER BY j.due_at,j.id LIMIT 1 FOR UPDATE`,
      [pilot, generation, now, now],
      db,
    );
    if (!job) return;
    await execute(
      "UPDATE notification_push_jobs SET state='uncertain',attempts=attempts+1 WHERE id=?",
      [job.id],
      db,
    );
    return job;
  });
}
async function deliver(job: Job, transport: Transport) {
  const config = pushConfig();
  if (!config) throw denied();
  const p = pilotConfig();
  const started = await atomic(async (db) => {
    const [row] = await query<Destination>(
      `SELECT s.* FROM notification_push_jobs j
 JOIN notification_push_subscriptions s ON s.id=j.subscription_id AND s.person_id=j.person_id
 JOIN portal_access_state a ON a.id=1 AND a.enabled=1 AND a.pilot_sealed=1 AND a.admissions_open=0
 JOIN schema_migrations m ON m.name='033.sql'
 WHERE j.id=? AND j.state='uncertain' AND s.pilot=? AND s.generation=? FOR UPDATE`,
      [job.id, p.pilot, config.generation],
      db,
    );
    if (!row) return;
    if ((await participantAdmission(db, row.user_id)) !== row.person_id) throw denied();
    const activity = await pushActivity(db, p, job.message_id, row.person_id, await time(db));
    const target = unseal(row, config);
    const { publicKey, privateKey, subject } = config;
    const request = webpush.generateRequestDetails(target, pushPayload(activity), {
      TTL: 60,
      contentEncoding: 'aes128gcm',
      vapidDetails: { subject, publicKey, privateKey },
    });
    const now = await time(db);
    if (now >= Math.min(row.expires_at, job.expires_at)) throw denied();
    // Start under the same locks as revocation. Never hold them over network I/O.
    const result = transport(target.endpoint, {
      method: 'POST',
      headers: request.headers as Record<string, string>,
      body: new Uint8Array(request.body!),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    return { result };
  });
  if (!started) return 'discarded';
  const response = await started.result;
  if (!response) return 'uncertain';
  await response.body?.cancel().catch(() => undefined);
  if (response.status === 404 || response.status === 410) {
    await execute('DELETE FROM notification_push_subscriptions WHERE id=?', [job.subscription_id]);
    return 'gone';
  }
  const retry = response.headers.get('retry-after');
  const delay = retry === null ? 60 : Number(retry);
  if (
    [429, 503].includes(response.status) &&
    job.attempts < 2 &&
    Number.isSafeInteger(delay) &&
    delay <= 300 &&
    delay >= 0
  ) {
    const changed = await execute(
      `UPDATE notification_push_jobs SET state='ready',due_at=CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED)+?
 WHERE id=? AND state='uncertain' AND expires_at>CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED)+?`,
      [Math.max(60, delay) * 1000, job.id, Math.max(60, delay) * 1000],
    );
    if (changed.affectedRows) return 'ready';
  }
  return response.ok ? 'accepted' : 'discarded';
}
export async function dispatchPush(transport: Transport) {
  const config = pushConfig(),
    p = pilotConfig();
  if (!config || !(await hasPush(pool))) throw denied();
  const counts = { accepted: 0, discarded: 0, ready: 0, gone: 0, uncertain: 0 };
  for (let i = 0; i < 25; i++) {
    const job = await claim(p.pilot, config.generation);
    if (!job) break;
    const result = await deliver(job, transport).catch((error: unknown) =>
      error instanceof AppError && error.status === 403
        ? ('discarded' as const)
        : ('uncertain' as const),
    );
    counts[result]++;
    if (result === 'discarded' || result === 'accepted')
      await execute("UPDATE notification_push_jobs SET state=? WHERE id=? AND state='uncertain'", [
        result,
        job.id,
      ]);
  }
  return counts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [mode, ...args] = process.argv.slice(2);
    const target = parseTarget(args);
    const db = await pool.getConnection();
    try {
      await verifyTarget(db, target);
      if (!(await hasPush(db))) throw denied();
    } finally {
      db.release();
    }
    if (mode === 'purge' || mode === 'recover') {
      if (
        mode === 'recover' &&
        (process.env.NOTIFICATION_PUSH || process.env.NOTIFICATION_PILOT !== 'purge-only')
      )
        throw denied();
      await maintainNotifications(mode);
      console.log('Notification maintenance complete');
    } else {
      const host = deployment();
      if (
        mode !== 'dispatch' ||
        !host?.enabled ||
        !host.portal ||
        !process.env.PARTICIPANT_GOOGLE_REDIRECT_URI ||
        !process.env.PORTAL_CSRF_KEY
      )
        throw denied();
      const counts = await facilitatorContext.run(
        { origin: host.portal, revision: host.revision },
        () => dispatchPush(fetch),
      );
      console.log(JSON.stringify(counts));
      if (counts.uncertain || counts.discarded) process.exitCode = 2;
    }
  } catch {
    console.error('Notification operation unavailable');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
