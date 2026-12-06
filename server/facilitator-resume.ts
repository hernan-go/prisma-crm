import { AppError } from './errors.js';
import { execute, query, type Connection } from './db.js';
import {
  atomic,
  bearerDigest,
  audit,
  denied,
  digest,
  secret,
  session,
  time,
} from './facilitator-store.js';

type ContextCookie = { tab: string; personal: string; resume: string };

export function linkPersonalResume(personal: string) {
  return atomic(async (db) => {
    const current = await session(db, personal, 'personal');
    const resume = secret();
    const result = await execute(
      'UPDATE facilitator_sessions SET resume_digest=? WHERE id=? AND resume_digest IS NULL',
      [bearerDigest(resume), current.id],
      db,
    );
    if (result.affectedRows !== 1) throw denied();
    return { resume, expiresAt: Number(current.expires_at) };
  });
}

async function resumable(db: Connection, cookies: ContextCookie[]) {
  let candidate:
    { context: ContextCookie; current: Awaited<ReturnType<typeof session>> } | undefined;
  for (const context of cookies) {
    let current;
    try {
      current = await session(db, context.personal, 'personal');
    } catch (error) {
      if (error instanceof AppError && error.status === 403) continue;
      throw error;
    }
    if (candidate) return undefined;
    candidate = { context, current };
  }
  if (!candidate?.context.resume) return undefined;
  const [matching] = await query<{ id: string }>(
    "SELECT id FROM facilitator_sessions WHERE id=? AND resume_digest=? AND kind='personal' FOR UPDATE",
    [candidate.current.id, bearerDigest(candidate.context.resume)],
    db,
  );
  return matching ? candidate : undefined;
}

export function locatePersonalResume(cookies: ContextCookie[]) {
  return atomic(async (db) => {
    const candidate = await resumable(db, cookies);
    return { context: candidate ? digest(candidate.context.tab).toString('hex') : null };
  });
}

export function rotatePersonalResume(cookies: ContextCookie[], context: string) {
  return atomic(async (db) => {
    const candidate = await resumable(db, cookies);
    if (!candidate || digest(candidate.context.tab).toString('hex') !== context) throw denied();
    const { current } = candidate;
    const expiresAt = Number(current.expires_at);
    if (expiresAt <= (await time(db))) throw denied();
    const personal = secret();
    const resume = secret();
    // Keep the session ID and its absolute expiration for selective revocation.
    await execute(
      'UPDATE facilitator_sessions SET digest=?,resume_digest=? WHERE id=?',
      [bearerDigest(personal), bearerDigest(resume), current.id],
      db,
    );
    await audit(db, current.user_id, 'personal.resume');
    return { previousTab: candidate.context.tab, personal, resume, expiresAt };
  });
}
