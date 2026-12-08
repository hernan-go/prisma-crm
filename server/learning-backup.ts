import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { learningContent, learningId, type LearningContent } from '../shared/learning.js';
import { query, readSnapshot } from './db.js';
import { AppError } from './errors.js';
import { verifiedLearningPdf } from './learning-materials.js';

type Zip = Transform & {
  append(data: Buffer, entry: { name: string; store: boolean }): void;
  finalize(): Promise<void>;
  abort(): void;
};
const zipFactory = createRequire(import.meta.url)('archiver') as (
  type: 'zip',
  options: { zlib: { level: number } },
) => Zip;
const maxBytes = 128 * 1024 * 1024;
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');
type Activity = { id: number; name: string; active: number };
type Class = {
  id: string;
  activity_id: number;
  number: number;
  revision: number;
  draft: unknown;
  published_version: number | null;
  deleted: number;
  blocked: number;
  version_count: number;
};
type Version = { class_id: string; version: number; content: unknown; created_at: string };
type Event = {
  class_id: string;
  operation_id: string;
  action: string;
  revision: number;
  actor_id: string;
  effective_id: string;
  delegation_id: string | null;
  created_at: string;
  effect_json: unknown;
};
type Pdf = {
  id: string;
  class_id: string;
  drive_id: string;
  filename: string;
  byte_size: number;
  sha256: string;
};
export async function learningBackupSnapshot() {
  return readSnapshot(async (db) => ({
    activities: await query<Activity>(
      'SELECT a.id,a.name,a.active FROM activities a WHERE EXISTS (SELECT 1 FROM learning_classes c WHERE c.activity_id=a.id) ORDER BY a.id',
      [],
      db,
    ),
    classes: await query<Class>(
      'SELECT id,activity_id,number,revision,draft,published_version,deleted,blocked,version_count FROM learning_classes ORDER BY activity_id,number',
      [],
      db,
    ),
    versions: await query<Version>(
      'SELECT class_id,version,content,created_at FROM learning_versions ORDER BY class_id,version',
      [],
      db,
    ),
    events: await query<Event>(
      'SELECT e.class_id,e.operation_id,e.action,e.revision,e.actor_id,e.effective_id,e.delegation_id,o.created_at,e.effect_json FROM learning_events e JOIN learning_operations o ON o.operation_id=e.operation_id ORDER BY e.class_id,e.revision,o.created_at,e.operation_id',
      [],
      db,
    ),
    pdfs: await query<Pdf>(
      'SELECT id,class_id,drive_id,filename,byte_size,sha256 FROM learning_pdfs WHERE ready=1 ORDER BY id',
      [],
      db,
    ),
  }));
}
type Snapshot = Awaited<ReturnType<typeof learningBackupSnapshot>>;
const decode = (input: unknown): unknown => (typeof input === 'string' ? JSON.parse(input) : input);
const esc = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const html = (title: string, body: string) =>
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>' +
  esc(title) +
  '</title><main>' +
  body +
  '</main></html>';
function contentHtml(content: LearningContent, pdfBase: string) {
  const inline = (parts: { text: string; marks: string[]; href?: string }[]) =>
    parts
      .map((part) => {
        let result = esc(part.text);
        for (const mark of part.marks) {
          const tag = mark === 'bold' ? 'strong' : mark === 'italic' ? 'em' : 'u';
          result = '<' + tag + '>' + result + '</' + tag + '>';
        }
        return part.href
          ? '<a rel="noreferrer" href="' + esc(part.href) + '">' + result + '</a>'
          : result;
      })
      .join('');
  const blocks = content.blocks
    .map((block) => {
      if ('items' in block) {
        const tag = block.type === 'orderedList' ? 'ol' : 'ul';
        return (
          '<' +
          tag +
          '>' +
          block.items.map((i) => '<li>' + inline(i) + '</li>').join('') +
          '</' +
          tag +
          '>'
        );
      }
      const tag = block.type === 'heading' ? 'h' + block.level : 'p';
      return '<' + tag + '>' + inline(block.content) + '</' + tag + '>';
    })
    .join('');
  const materials = content.materials
    .map(
      (m) =>
        '<li>' +
        ('pdfId' in m
          ? '<a href="' + pdfBase + m.pdfId + '.pdf">' + esc(m.title) + '</a>'
          : 'Enlace externo · <a rel="noreferrer" href="' +
            esc(m.url) +
            '">' +
            esc(m.title) +
            '</a>') +
        '</li>',
    )
    .join('');
  return html(
    content.title,
    '<h1>' +
      esc(content.title) +
      '</h1><p>' +
      esc(content.description) +
      '</p>' +
      blocks +
      (materials ? '<h2>Materiales</h2><ul>' + materials + '</ul>' : ''),
  );
}
function group<T extends { class_id: string }>(items: T[]) {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const existing = grouped.get(item.class_id);
    if (existing) existing.push(item);
    else grouped.set(item.class_id, [item]);
  }
  return grouped;
}
type Archive = { path: string; size: number; sha256: string };
export async function withLearningZip<T>(
  snapshot: Snapshot,
  consume: (zip: Archive) => Promise<T>,
  readPdf = verifiedLearningPdf,
  signal?: AbortSignal,
) {
  const dir = await mkdtemp(join(tmpdir(), 'oberon-learning-'));
  const path = join(dir, 'respaldo.zip');
  try {
    const zip = zipFactory('zip', { zlib: { level: 1 } });
    const archiveHash = createHash('sha256');
    let size = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > maxBytes) return done(new AppError(413, 'El respaldo supera 128 MiB.'));
        archiveHash.update(chunk);
        done(null, chunk);
      },
    });
    const stopEntries = new AbortController();
    const output = pipeline(zip, meter, createWriteStream(path, { flags: 'wx', mode: 0o600 }), {
      signal,
    });
    void output.catch((error) => stopEntries.abort(error));
    const entries: { path: string; bytes: number; sha256: string }[] = [];
    async function append(name: string, data: Buffer, pdf = false) {
      signal?.throwIfAborted();
      stopEntries.signal.throwIfAborted();
      const accepted = once(zip, 'entry', { signal: stopEntries.signal });
      zip.append(data, { name, store: pdf });
      await accepted;
      entries.push({ path: name, bytes: data.length, sha256: digest(data) });
    }
    const json = (name: string, data: unknown) =>
      append(name, Buffer.from(JSON.stringify(data, null, 2) + '\n'));
    try {
      const versions = group(snapshot.versions),
        events = group(snapshot.events),
        pdfs = group(snapshot.pdfs);
      const index: string[] = [];
      await json('actividades.json', snapshot.activities);
      for (const cls of snapshot.classes) {
        signal?.throwIfAborted();
        const base =
          'actividad-' +
          cls.activity_id +
          '/clase-' +
          cls.number +
          '-' +
          learningId.parse(cls.id) +
          '/';
        const draft = learningContent.parse(decode(cls.draft));
        const history = (versions.get(cls.id) ?? []).map((row) => ({
          ...row,
          content: learningContent.parse(decode(row.content)),
        }));
        const content = [draft, ...history.map((v) => v.content)];
        const refs = content.flatMap((c) => c.materials);
        const local = new Map((pdfs.get(cls.id) ?? []).map((p) => [p.id, p]));
        const source = snapshot.activities.find((a) => a.id === cls.activity_id);
        index.push(
          '<li>' +
            esc(source?.name ?? String(cls.activity_id)) +
            ' · Clase ' +
            cls.number +
            ' · <a href="' +
            base +
            'borrador.html">' +
            esc(draft.title) +
            '</a>' +
            history
              .map(
                (v) =>
                  ' · <a href="' +
                  base +
                  'versiones/' +
                  v.version +
                  '.html">Versión ' +
                  v.version +
                  '</a>',
              )
              .join('') +
            '</li>',
        );
        await json(base + 'clase.json', {
          ...cls,
          draft,
          versiones: history,
          historial: (events.get(cls.id) ?? []).map((e) => ({
            ...e,
            effect_json: decode(e.effect_json),
          })),
          materiales: refs.map((m) =>
            'pdfId' in m
              ? { ...m, tipo: 'pdf-institucional', archivo: 'pdf/' + m.pdfId + '.pdf' }
              : { ...m, tipo: 'enlace-externo' },
          ),
        });
        await append(base + 'borrador.html', Buffer.from(contentHtml(draft, 'pdf/')));
        for (const version of history)
          await append(
            base + 'versiones/' + version.version + '.html',
            Buffer.from(contentHtml(version.content, '../pdf/')),
          );
        for (const id of new Set(refs.flatMap((m) => ('pdfId' in m ? [m.pdfId] : [])))) {
          const original = local.get(id);
          if (!original) throw Error('PDF de clase sin original confirmado');
          const bytes = await readPdf(original);
          if (bytes.length !== original.byte_size || digest(bytes) !== original.sha256)
            throw Error('Integridad del original');
          await append(base + 'pdf/' + id + '.pdf', bytes, true);
        }
      }
      await append(
        'index.html',
        Buffer.from(
          html('Respaldo educativo', '<h1>Respaldo educativo</h1><ul>' + index.join('') + '</ul>'),
        ),
      );
      await json('manifiesto.json', {
        format: 1,
        generatedAt: new Date().toISOString(),
        activities: snapshot.activities.length,
        classes: snapshot.classes.length,
        entries: [...entries],
      });
      await Promise.all([zip.finalize(), output]);
    } catch (error) {
      zip.abort();
      zip.destroy();
      await output.catch(() => undefined);
      throw error;
    }
    return await consume({ path, size, sha256: archiveHash.digest('hex') });
  } finally {
    await rm(path, { force: true });
    await rmdir(dir);
  }
}
