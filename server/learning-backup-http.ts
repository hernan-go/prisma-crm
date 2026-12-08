import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { learningVerification, type LearningAuthority } from './learning.js';
import { denied } from './facilitator-store.js';
import { AppError } from './errors.js';
import { learningBackupSnapshot, withLearningZip } from './learning-backup.js';

let running = false;
export async function sendLearningBackup(
  authority: Extract<LearningAuthority, { kind: 'admin' }>,
  res: Response,
) {
  if (authority.kind !== 'admin' || authority.crm.kind !== 'identity') throw denied();
  const verified = await learningVerification(authority);
  if (running)
    throw new AppError(429, 'Ya se está generando un respaldo. Reintentá en unos minutos.');
  running = true;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), Math.max(0, verified.expiresAt - Date.now()));
  const closed = () => abort.abort();
  res.once('close', closed);
  try {
    const snapshot = await learningBackupSnapshot();
    await withLearningZip(
      snapshot,
      async (archive) => {
        await learningVerification(authority);
        abort.signal.throwIfAborted();
        res.attachment('OBERON-respaldo-educativo.zip').set({
          'Cache-Control': 'no-store',
          'Content-Length': String(archive.size),
        });
        await pipeline(createReadStream(archive.path), res, { signal: abort.signal });
      },
      undefined,
      abort.signal,
    );
  } catch (error) {
    if (!res.destroyed && !res.headersSent) throw error;
  } finally {
    clearTimeout(timer);
    res.off('close', closed);
    running = false;
  }
}
