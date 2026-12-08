import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { pool, query, execute, discardConnection } from './db.js';
import {
  driveConfig,
  driveId,
  driveMetadata,
  driveRequest,
  newDriveId,
  type DriveMetadata,
} from './learning-drive.js';
import { learningBackupSnapshot, withLearningZip } from './learning-backup.js';

const zipMime = 'application/zip';
const folderMime = 'application/vnd.google-apps.folder';
function monthKey(now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  return (
    parts.find((p) => p.type === 'year')!.value + '-' + parts.find((p) => p.type === 'month')!.value
  );
}
async function destination() {
  const config = driveConfig();
  const folder = driveId.parse(process.env.LEARNING_DRIVE_BACKUP_FOLDER_ID);
  let next = folder;
  for (let depth = 0; depth < 24; depth++) {
    if (next === config.root) throw Error('El respaldo debe quedar fuera de la carpeta operativa.');
    if (next === config.id && depth > 0) return folder;
    const meta = await driveMetadata(next);
    if (
      !meta ||
      meta.trashed ||
      meta.driveId !== config.id ||
      meta.mimeType !== folderMime ||
      meta.parents.length !== 1
    )
      throw Error('Carpeta de respaldo inválida.');
    next = meta.parents[0];
  }
  throw Error('Jerarquía de respaldo inválida.');
}
function confirmed(file: DriveMetadata, month: string, folder: string) {
  const size = Number(file.size),
    sha256 = file.sha256Checksum;
  if (
    file.trashed ||
    file.mimeType !== zipMime ||
    file.driveId !== driveConfig().id ||
    file.parents.length !== 1 ||
    file.parents[0] !== folder ||
    file.appProperties?.oberonBackupMonth !== month ||
    !sha256 ||
    sha256 !== file.appProperties?.oberonBackupSha256 ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size <= 0
  )
    throw Error('Respaldo mensual existente inconsistente.');
  return { id: file.id, month, bytes: size, sha256 };
}
export async function monthlyLearningBackup(now = new Date()) {
  if (process.env.LEARNING_BACKUP_MONTHLY_ENABLED !== 'true')
    throw Error('Respaldo mensual deshabilitado.');
  const month = monthKey(now);
  const folder = await destination();
  const connection = await pool.getConnection();
  let locked = false;
  try {
    const name = (
      await query<{ key: string }>(
        "SELECT CONCAT('oberon-bak:',LEFT(SHA2(DATABASE(),256),40)) AS `key`",
        [],
        connection,
      )
    )[0].key;
    try {
      locked =
        (await query<{ acquired: number }>('SELECT GET_LOCK(?,0) acquired', [name], connection))[0]
          .acquired === 1;
      if (!locked) throw Error('Respaldo mensual en curso.');
      let id = (
        await query<{ drive_id: string }>(
          'SELECT drive_id FROM learning_backup_months WHERE backup_month=?',
          [month],
          connection,
        )
      )[0]?.drive_id;
      if (!id) {
        id = await newDriveId();
        await execute(
          'INSERT INTO learning_backup_months(backup_month,drive_id) VALUES (?,?)',
          [month, id],
          connection,
        );
      }
      const previous = await driveMetadata(id);
      if (previous) return { ...confirmed(previous, month, folder), reused: true };
      const snapshot = await learningBackupSnapshot();
      return await withLearningZip(snapshot, async (archive) => {
        const open = await driveRequest(
          '/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Upload-Content-Type': zipMime,
              'X-Upload-Content-Length': String(archive.size),
            },
            body: JSON.stringify({
              id,
              name: 'OBERON-respaldo-educativo-' + month + '.zip',
              mimeType: zipMime,
              parents: [folder],
              appProperties: { oberonBackupMonth: month, oberonBackupSha256: archive.sha256 },
            }),
          },
        );
        if (open.status !== 409) {
          const location = open.headers.get('Location');
          if (!open.ok || !location) throw Error('Drive no autorizó la carga del respaldo.');
          const url = new URL(location);
          if (
            url.origin !== 'https://www.googleapis.com' ||
            url.pathname !== '/upload/drive/v3/files' ||
            url.username ||
            url.password ||
            !url.searchParams.has('upload_id')
          )
            throw Error('Sesión de respaldo inválida.');
          const source = createReadStream(archive.path);
          try {
            const options: RequestInit & { duplex: 'half' } = {
              method: 'PUT',
              duplex: 'half',
              body: Readable.toWeb(source) as ReadableStream,
              headers: { 'Content-Type': zipMime, 'Content-Length': String(archive.size) },
              redirect: 'error',
              signal: AbortSignal.timeout(240000),
            };
            const response = await fetch(url, options);
            await response.body?.cancel();
            if (!response.ok && response.status !== 409)
              throw Error('Drive no confirmó la carga del respaldo.');
          } finally {
            source.destroy();
            await new Promise<void>((resolve) => {
              if (source.closed) resolve();
              else source.once('close', resolve);
            });
          }
        }
        const file = await driveMetadata(id);
        if (!file) throw Error('Resultado mensual pendiente. Reintentá el mismo mes.');
        return { ...confirmed(file, month, folder), reused: open.status === 409 };
      });
    } finally {
      if (locked) {
        try {
          await query('SELECT RELEASE_LOCK(?)', [name], connection);
        } catch {
          discardConnection(connection);
        }
      }
    }
  } finally {
    connection.release();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  monthlyLearningBackup()
    .then(({ month, bytes, sha256, reused }) =>
      console.log(JSON.stringify({ month, bytes, sha256, reused })),
    )
    .catch(() => {
      console.error(
        'No se confirmó el respaldo mensual. Revisá la configuración privada y el estado del destino.',
      );
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
