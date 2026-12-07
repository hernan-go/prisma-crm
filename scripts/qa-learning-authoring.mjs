/* global console, process */
// Loopback-only browser fixture. State exists only in this process.
import express from 'express';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const app = express(),
  classes = new Map(),
  receipts = new Map();
const html = await readFile('dist/client/portal.html', 'utf8'),
  worker = await readFile('public/app/sw.js', 'utf8');
const profile = {
  user: randomUUID(),
  displayName: 'Docente QA',
  expiresAt: Date.now() + 1800000,
  activities: [
    { id: 1, name: 'Taller A' },
    { id: 2, name: 'Taller B' },
  ],
  canDelegate: false,
};
let release = 1,
  mode = 'normal';
app.use((req, res, next) => {
  if (req.hostname !== 'localhost') return res.sendStatus(403);
  res.set('Cache-Control', 'no-store');
  if (req.method === 'POST' && req.get('origin') !== 'http://' + req.get('host'))
    return res.sendStatus(403);
  next();
});
app.use(express.json({ limit: '288kb' }));
app.get('/qa', (_req, res) =>
  res.send(
    '<html lang="es"><h1>Laboratorio sintético</h1>' +
      ['normal', 'demorada', 'incierta', 'actualizar', 'revocar']
        .map((s) => '<form method="POST" action="/qa/' + s + '"><button>' + s + '</button></form>')
        .join('') +
      '<p>Versión ' +
      release +
      ' · ' +
      mode +
      ' · Operaciones ' +
      receipts.size +
      '</p></html>',
  ),
);
app.post('/qa/:mode', (req, res) => {
  if (req.params.mode === 'actualizar') release++;
  else mode = req.params.mode;
  res.redirect(303, '/qa');
});
app.get('/app/facilitadores', (_req, res) =>
  res
    .type('html')
    .send(
      html.replace(
        /(name="portal-release" content=")[a-f0-9]+/,
        '$1' + String(release).padStart(64, 'a'),
      ),
    ),
);
app.get('/app/sw.js', (_req, res) => res.type('js').send(worker + '\n// QA ' + release));
app.post('/api/facilitators/:action', async (req, res) => {
  const action = req.params.action,
    body = req.body;
  if (mode === 'revocar') return res.sendStatus(403);
  if (action === 'available' || action === 'logout') return res.json({ ok: true });
  if (action === 'workspace') return res.json(profile);
  if (action === 'agenda') return res.json({ groups: [], year: 2026, month: 12 });
  if (action === 'classlist')
    return res.json(
      [...classes.values()]
        .filter((row) => row.activity === body.activity)
        .map((row) => ({ ...row, title: row.draft.title })),
    );
  if (action === 'classdetail') return res.json(classes.get(body.id));
  if (action === 'classreceipt')
    return mode === 'incierta'
      ? res.sendStatus(503)
      : res.json(receipts.get(body.operation) ?? null);
  if (!['classcreate', 'classsave', 'classpublish', 'classwithdraw'].includes(action))
    return res.sendStatus(404);
  if (receipts.has(body.operation)) return res.json(receipts.get(body.operation));
  const m = body.mutation;
  let row = classes.get(m.id);
  if (m.kind === 'create')
    row = {
      activity: body.activity,
      id: randomUUID(),
      number: classes.size + 1,
      revision: 0,
      publishedVersion: null,
      version: 1,
      blocked: false,
      deleted: false,
      changed: true,
      draft: m.content,
    };
  else if (!row || row.revision !== m.expectedRevision) return res.sendStatus(409);
  if (m.kind === 'save') row.draft = m.content;
  if (m.kind === 'publish') row.publishedVersion = ++row.version;
  if (m.kind === 'withdraw') row.publishedVersion = null;
  row.revision++;
  classes.set(row.id, row);
  receipts.set(body.operation, { ...row });
  if (mode === 'demorada') await delay(12000);
  return mode === 'incierta' ? res.sendStatus(503) : res.json(row);
});
app.use(express.static('dist/client'));
const server = app.listen(0, '127.0.0.1', () =>
  console.log('QA http://localhost:' + server.address().port + '/qa'),
);
process.on('SIGINT', () => server.close());
