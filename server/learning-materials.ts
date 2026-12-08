import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { execute, query, type Connection } from './db.js';
import { denied } from './facilitator-store.js';
import { authorized, type LearningAuthority } from './learning.js';
import { AppError } from './errors.js';
import {
  driveConfig,
  driveDownload,
  driveMetadata,
  driveRequest,
  newDriveId,
  type DriveMetadata,
} from './learning-drive.js';
import { learningId, maxLearningPdf } from '../shared/learning.js';

const pdf = 'application/pdf',
  folder = 'application/vnd.google-apps.folder';
const checksum = z.string().regex(/^[a-f0-9]{64}$/);
const target = z.strictObject({ activity: z.number().int().positive(), id: learningId });
const upload = target.extend({
  filename: z
    .string()
    .trim()
    .min(5)
    .max(240)
    .regex(/^[^\p{Cc}\p{Cf}<>:"/\\|?*]+\.pdf$/iu),
  byteSize: z.number().int().min(8).max(maxLearningPdf),
  sha256: checksum,
});
const material = target.extend({ materialId: learningId });
type Target = z.infer<typeof target>;
type Row = {
  id: string;
  drive_id: string;
  filename: string;
  byte_size: number;
  sha256: string;
  ready: number;
};
const unavailable = () => new AppError(503, 'Material institucional no disponible.');
const mismatch = () =>
  new AppError(422, 'El archivo recibido no coincide con el PDF seleccionado.');
function scoped<T>(
  authority: LearningAuthority,
  input: Target,
  write: boolean,
  work: (db: Connection, row: { name: string; number: number }) => Promise<T>,
) {
  return authorized(authority, input.activity, async (db) => {
    const [row] = await query<{ name: string; number: number; deleted: number }>(
      'SELECT a.name,c.number,c.deleted FROM learning_classes c JOIN activities a ON a.id=c.activity_id WHERE c.id=? AND c.activity_id=? FOR UPDATE',
      [input.id, input.activity],
      db,
    );
    if (!row || (write && (row.deleted || authority.kind !== 'facilitator'))) throw denied();
    return work(db, row);
  });
}
function json(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}
function belongs(file: DriveMetadata | undefined, parent: string, mimeType: string) {
  return (
    file?.driveId === driveConfig().id &&
    !file.trashed &&
    file.mimeType === mimeType &&
    file.parents.length === 1 &&
    file.parents[0] === parent
  );
}
async function ensureFolder(
  authority: LearningAuthority,
  input: Target,
  scope: string,
  parent: string,
  name: string,
) {
  const lookup = (db: Connection) =>
    query<{ drive_id: string }>(
      'SELECT drive_id FROM learning_drive_folders WHERE scope_key=? FOR UPDATE',
      [scope],
      db,
    );
  let id = (await scoped(authority, input, true, lookup))[0]?.drive_id;
  if (!id) {
    const reserved = await newDriveId();
    id = await scoped(authority, input, true, async (db) => {
      const [existing] = await lookup(db);
      if (existing) return existing.drive_id;
      await execute(
        'INSERT INTO learning_drive_folders(scope_key,drive_id) VALUES (?,?)',
        [scope, reserved],
        db,
      );
      return reserved;
    });
  }
  let found = await driveMetadata(id);
  if (!found) {
    const response = await driveRequest(
      '/drive/v3/files?supportsAllDrives=true',
      json({ id, name, parents: [parent], mimeType: folder }),
    );
    if (!response.ok && response.status !== 409) throw unavailable();
    found = await driveMetadata(id);
  }
  if (!belongs(found, parent, folder)) throw unavailable();
  return id;
}
function lookupMaterial(
  authority: LearningAuthority,
  input: z.infer<typeof material>,
  write: boolean,
) {
  return scoped(authority, input, write, async (db) => {
    const [row] = await query<Row>(
      'SELECT * FROM learning_pdfs WHERE class_id=? AND id=?',
      [input.id, input.materialId],
      db,
    );
    if (!row) throw denied();
    return row;
  });
}
const summary = (row: Row) => ({ pdfId: row.id, title: row.filename });
export async function beginLearningPdf(authority: LearningAuthority, raw: unknown, origin: string) {
  const input = upload.parse(raw);
  const config = driveConfig();
  const lookup = (db: Connection) =>
    query<Row>(
      'SELECT * FROM learning_pdfs WHERE class_id=? AND sha256=? FOR UPDATE',
      [input.id, input.sha256],
      db,
    );
  const initial = await scoped(authority, input, true, async (db, info) => ({
    row: (await lookup(db))[0],
    info,
  }));
  let row = initial.row;
  if (!row) {
    const candidate = {
      id: randomUUID(),
      drive_id: await newDriveId(),
      filename: input.filename,
      byte_size: input.byteSize,
      sha256: input.sha256,
      ready: 0,
    };
    row = await scoped(authority, input, true, async (db) => {
      const [existing] = await lookup(db);
      if (existing) return existing;
      await execute(
        'INSERT INTO learning_pdfs(id,class_id,drive_id,filename,byte_size,sha256) VALUES (?,?,?,?,?,?)',
        [
          candidate.id,
          input.id,
          candidate.drive_id,
          candidate.filename,
          candidate.byte_size,
          candidate.sha256,
        ],
        db,
      );
      return candidate;
    });
  }
  if (row.byte_size !== input.byteSize) throw mismatch();
  if (row.ready) return summary(row);
  const root = await driveMetadata(config.root);
  if (root?.driveId !== config.id || root.trashed || root.mimeType !== folder) throw unavailable();
  const activity = await ensureFolder(
    authority,
    input,
    'activity:' + input.activity,
    config.root,
    'Actividad ' + input.activity + ' · ' + initial.info.name,
  );
  const parent = await ensureFolder(
    authority,
    input,
    'class:' + input.id,
    activity,
    'Clase ' + initial.info.number + ' · ' + input.id,
  );
  const pending = { activity: input.activity, id: input.id, materialId: row.id };
  const found = await driveMetadata(row.drive_id);
  if (found) return finishLearningPdf(authority, pending, found, parent);
  await scoped(authority, input, true, async () => undefined);
  const init = json({
    id: row.drive_id,
    name: row.filename,
    parents: [parent],
    mimeType: pdf,
    appProperties: { oberonMaterial: row.id },
  });
  const response = await driveRequest(
    '/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
    {
      ...init,
      headers: {
        ...init.headers,
        Origin: origin,
        'X-Upload-Content-Type': pdf,
        'X-Upload-Content-Length': String(row.byte_size),
      },
    },
  );
  if (response.status === 409) return finishLearningPdf(authority, pending);
  const location = response.headers.get('Location');
  if (!response.ok || !location) throw unavailable();
  const url = new URL(location);
  if (
    url.origin !== 'https://www.googleapis.com' ||
    url.pathname !== '/upload/drive/v3/files' ||
    url.username ||
    url.password ||
    !url.searchParams.has('upload_id')
  )
    throw unavailable();
  await scoped(authority, input, true, async () => undefined);
  return { ...summary(row), session: location };
}

let reads = 0;
export async function verifiedLearningPdf(row: Pick<Row, 'drive_id' | 'byte_size' | 'sha256'>) {
  if (reads >= 2) throw new AppError(429, 'Hay descargas en curso. Reintentá en unos segundos.');
  reads++;
  try {
    const response = await driveDownload(row.drive_id);
    if (!response.ok || !response.body) throw unavailable();
    const reader = response.body.getReader();
    const data = Buffer.alloc(row.byte_size);
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        if (size + part.value.length > data.length) throw mismatch();
        data.set(part.value, size);
        size += part.value.length;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    if (
      size !== data.length ||
      !/^%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)/.test(data.subarray(0, 10).toString('ascii')) ||
      !/%%EOF[\t\n\f\r ]*$/.test(data.subarray(-1024).toString('latin1')) ||
      createHash('sha256').update(data).digest('hex') !== row.sha256
    )
      throw mismatch();
    return data;
  } finally {
    reads--;
  }
}
async function finishLearningPdf(
  authority: LearningAuthority,
  input: z.infer<typeof material>,
  found?: DriveMetadata,
  parent?: string,
) {
  const row = await lookupMaterial(authority, input, true);
  if (row.ready) return summary(row);
  const file = found ?? (await driveMetadata(row.drive_id));
  if (!file) throw new AppError(409, 'La transferencia todavía no se confirmó.');
  const folderId =
    parent ??
    (await scoped(
      authority,
      input,
      true,
      async (db) =>
        (
          await query<{ drive_id: string }>(
            'SELECT drive_id FROM learning_drive_folders WHERE scope_key=?',
            ['class:' + input.id],
            db,
          )
        )[0]?.drive_id,
    ));
  if (
    !folderId ||
    !belongs(file, folderId, pdf) ||
    file.appProperties?.oberonMaterial !== row.id ||
    file.size !== String(row.byte_size) ||
    (file.sha256Checksum && file.sha256Checksum !== row.sha256)
  )
    throw mismatch();
  await verifiedLearningPdf(row);
  await scoped(authority, input, true, (db) =>
    execute('UPDATE learning_pdfs SET ready=1 WHERE id=? AND class_id=?', [row.id, input.id], db),
  );
  return summary(row);
}
export function confirmLearningPdf(authority: LearningAuthority, raw: unknown) {
  driveConfig();
  return finishLearningPdf(authority, material.parse(raw));
}
export async function readLearningPdf(authority: LearningAuthority, raw: unknown) {
  driveConfig();
  const input = material.parse(raw);
  const row = await lookupMaterial(authority, input, false);
  if (!row.ready) throw denied();
  const bytes = await verifiedLearningPdf(row);
  await lookupMaterial(authority, input, false);
  return { bytes, filename: row.filename };
}
