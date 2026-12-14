import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { pool } from '../server/db.js';
import { memorySessions, testCredentials } from './auth-helper.js';

const { fixture, atomic } = vi.hoisted(() => ({
  fixture: { root: '' },
  atomic: vi.fn(),
}));

vi.mock('node:path', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:path')>();
  return {
    ...actual,
    // Resolve the application's serving paths as if launched under SG-2027.
    resolve: (...paths: string[]) => {
      if (['public/app', 'dist/client', 'dist/client/portal.html'].includes(paths[0]))
        return actual.resolve(fixture.root, ...paths);
      return actual.resolve(...paths);
    },
  };
});

vi.mock('../server/facilitator-store.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/facilitator-store.js')>()),
  atomic,
}));

const credentials = await testCredentials();
const app = () => createApp({ ...credentials, store: memorySessions() }, {}, {}, false, false);
const portalHtml =
  '<!doctype html><title>Synthetic facilitator portal</title><link rel="manifest" href="/app/manifest.webmanifest">';
const crmHtml = '<!doctype html><title>Synthetic CRM</title>';
let temporary: string;

beforeAll(async () => {
  temporary = await mkdtemp(join(tmpdir(), 'oberon-static-'));
  fixture.root = join(temporary, '.nodeapp', 'instance', 'app_source');
  const publicApp = join(fixture.root, 'public', 'app');
  const client = join(fixture.root, 'dist', 'client');
  await mkdir(join(client, '.vite'), { recursive: true });
  await mkdir(join(client, 'assets'), { recursive: true });
  for (const name of ['portal', 'old', 'admin', 'shared'])
    await writeFile(join(client, 'assets', name + '.js'), name);
  for (const [name, entry] of [
    ['manifest', 'portal'],
    ['previous', 'old'],
  ])
    await writeFile(
      join(client, '.vite', name + '.json'),
      JSON.stringify({
        'portal.html': { file: 'assets/' + entry + '.js', imports: ['shared'] },
        shared: { file: 'assets/shared.js' },
        'index.html': { file: 'assets/admin.js' },
      }),
    );

  await mkdir(join(client, 'branding'), { recursive: true });
  await copyFile(
    'public/branding/portal-icon-192.png',
    join(client, 'branding', 'portal-icon-192.png'),
  );
  await copyFile(
    'public/branding/notification-badge.svg',
    join(client, 'branding', 'notification-badge.svg'),
  );
  await mkdir(publicApp, { recursive: true });
  await mkdir(join(client, 'app'), { recursive: true });
  await Promise.all([
    copyFile('public/app/manifest.webmanifest', join(publicApp, 'manifest.webmanifest')),
    copyFile('public/app/retire.js', join(publicApp, 'retire.js')),
    copyFile('public/app/sw.js', join(publicApp, 'sw.js')),
    writeFile(join(client, 'portal.html'), portalHtml),
    writeFile(join(client, 'index.html'), crmHtml),
    writeFile(join(publicApp, '.private'), 'private fixture'),
    writeFile(join(client, 'app', 'private.txt'), 'private fixture'),
  ]);
});

afterEach(() => {
  atomic.mockReset();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true });
  await pool.end();
});

function configurePortal() {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('FACILITATOR_ENABLED', 'true');
  vi.stubEnv('APP_URL', 'https://portal.example.test');
  vi.stubEnv('FACILITATOR_ORIGIN', 'https://portal.example.test');
  vi.stubEnv('FACILITATOR_RP_ID', 'portal.example.test');
}

it.each([
  ['manifest.webmanifest', /application\/manifest\+json/],
  ['sw.js', /javascript/],
] as const)('serves %s from a hidden ancestor while the portal is closed', async (file, mime) => {
  configurePortal();
  atomic.mockRejectedValue(new Error('Portal closed'));
  const http = request(app());
  await http.get('/app/facilitadores').expect(503);
  const response = await http.get('/app/' + file);
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toMatch(mime);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.text).toBe(await readFile('public/app/' + file, 'utf8'));
  if (file === 'sw.js') expect(response.headers['service-worker-allowed']).toBe('/app/');
});

it('serves the portal HTML only after the access gate passes', async () => {
  configurePortal();
  const http = request(app());
  atomic.mockRejectedValueOnce(new Error('Portal closed')).mockResolvedValue(undefined);
  const closed = await http.get('/app/facilitadores').expect(503);
  expect(closed.text).not.toContain(portalHtml);
  const open = await http.get('/app/facilitadores');
  expect(open.status).toBe(200);
  expect(open.type).toBe('text/html');
  expect(open.text).toBe(portalHtml);
  expect(open.headers['cache-control']).toBe('no-store');
});

it('keeps private files and portal aliases outside the public routes', async () => {
  configurePortal();
  atomic.mockResolvedValue(undefined);
  const http = request(app());
  for (const url of ['/app/.private', '/app/private.txt', '/app/missing', '/portal.html']) {
    const response = await http.get(url).expect(url === '/portal.html' ? 404 : 503);
    expect(response.text).not.toMatch(/Synthetic CRM|Synthetic facilitator portal|private fixture/);
  }
  const crm = await http.get('/').expect(200);
  expect(crm.text).toBe(crmHtml);
});

const crm = 'example.test';
const portalHost = 'app.example.test';
function split(open = true) {
  configurePortal();
  vi.stubEnv('APP_URL', 'https://' + crm);
  vi.stubEnv('FACILITATOR_ORIGIN', 'https://' + portalHost);
  vi.stubEnv('FACILITATOR_RP_ID', crm);
  vi.stubEnv('FACILITATOR_ENABLED', String(open));
  vi.stubEnv('FACILITATOR_POLICY_REVISION', '2');
  return request(app());
}
it('launches participants at their own entry without changing installed facilitators', async () => {
  const http = split();
  const page = await http.get('/app/participantes').set('Host', portalHost).expect(200);
  expect(page.text).toContain('/app/participant.webmanifest');
  const manifest = await http
    .get('/app/participant.webmanifest')
    .set('Host', portalHost)
    .expect(200);
  expect(JSON.parse(manifest.text)).toMatchObject({
    id: '/app/participantes',
    start_url: '/app/participantes',
    scope: '/app/participantes',
    display: 'standalone',
  });
  await http.get('/app/participant.webmanifest').set('Host', crm).expect(404);
  await http.get('/app/facilitadores').set('Host', portalHost).expect(200, portalHtml);
});
it('keeps CRM and the portal terminal even under a hidden deployment root', async () => {
  const http = split();
  await http.get('/').set('Host', crm).expect(200, crmHtml);
  await http.get('/app/facilitadores').set('Host', portalHost).expect(200, portalHtml);
  for (const name of ['portal', 'old', 'shared'])
    await http
      .get('/assets/' + name + '.js')
      .set('Host', portalHost)
      .expect(200, name);
  await http.get('/app/manifest.webmanifest').set('Host', portalHost).expect(200);
  await http.get('/app/sw.js').set('Host', portalHost).expect('Service-Worker-Allowed', '/app/');
  await http
    .get('/app/?next=unsafe')
    .set('Host', crm)
    .expect(307)
    .expect('Location', 'https://' + portalHost + '/app/#');
  await http
    .get('/app/')
    .set('Host', portalHost)
    .expect(307)
    .expect('Location', '/app/facilitadores');

  await http
    .get('/branding/portal-icon-192.png')
    .set('Host', portalHost)
    .expect(200)
    .expect('Content-Type', 'image/png');
  await http.get('/branding/icon-192.png').set('Host', portalHost).expect(404);
  await http
    .get('/branding/notification-badge.svg?v=diagnostic')
    .set('Host', portalHost)
    .expect(200)
    .expect('Content-Type', /image\/svg\+xml/);
  await http.post('/app/').set('Host', crm).expect(405);
  await http
    .get('/app/sw.js')
    .set('Host', crm)
    .expect(/unregister/);
  await split(false).get('/app/facilitadores').set('Host', portalHost).expect(503);
});
it.each([
  '/api/auth/session',
  '/api/portal/auth/session',
  '/api/people',
  '/api/integrations/ai',
  '/sw.js',
  '/manifest.webmanifest',
  '/portal.html',
  '/index.html',
  '/APP/',
  '/app%2ffacilitadores',
  '/assets/admin.js',
  '/app/auth/return',
])('denies portal fallback %s', async (path) => {
  await split().get(path).set('Host', portalHost).expect(404);
});
it('rejects unknown authority, contradictory proxy hints and mixed write contexts', async () => {
  const http = split();
  await http.get('/').set('Host', 'temporary.example.test').expect(421);
  await http.get('/').set('Host', crm).set('X-Forwarded-Host', portalHost).expect(421);
  await http.get('/').set('Host', crm).set('X-Forwarded-Proto', 'http').expect(421);
  await http
    .post('/api/auth/logout')
    .set('Host', crm)
    .set('Origin', 'https://' + portalHost)
    .expect(403);
  await http
    .post('/api/facilitators/admin')
    .set('Host', portalHost)
    .set('Origin', 'https://' + portalHost)
    .expect(403);
  await http
    .post('/api/facilitators/login')
    .set('Host', crm)
    .set('Origin', 'https://' + crm)
    .expect(403);
  await http
    .post('/api/facilitators/login')
    .set('Host', portalHost)
    .set('Origin', 'https://' + crm)
    .expect(403);
});

it('requires the managed HTTPS signal and fails closed on invalid deployment settings', async () => {
  split();
  vi.stubEnv('NODE_ENV', 'production');
  const http = request(app());
  await http.get('/app/').set('Host', portalHost).expect(421);
  await http.get('/app/').set('Host', portalHost).set('X-Forwarded-Proto', 'https').expect(307);
  vi.stubEnv('FACILITATOR_POLICY_REVISION', '');
  expect(app).toThrow('Invalid facilitator deployment');
  vi.stubEnv('FACILITATOR_ORIGIN', 'https://app.example.test.evil.invalid');
  expect(app).toThrow('Invalid FACILITATOR_ORIGIN');
});

it('retires only the old registration and icon cache after natural activation', async () => {
  const { runInNewContext } = await import('node:vm');
  const events: string[] = [];
  let activate: ((event: { waitUntil: (work: Promise<void>) => void }) => void) | undefined;
  const self = {
    addEventListener: (name: string, handler: typeof activate) => {
      expect(name).toBe('activate');
      activate = handler;
    },
    caches: {
      delete: async (name: string) => {
        events.push(name);
      },
    },
    registration: {
      unregister: async () => {
        events.push('unregister');
      },
    },
  };
  const response = await split().get('/app/sw.js').set('Host', crm).expect(200);
  runInNewContext(response.text, { self });
  expect(events).toEqual([]);
  if (!activate) throw Error('Missing retirement handler');
  let done: Promise<void> | undefined;
  activate({
    waitUntil: (work) => {
      done = work;
    },
  });
  await done;
  expect(events).toEqual(['oberon:portal:icons', 'unregister']);
});

it('can reverse the asset inventory without opening CRM chunks or redirecting writes', async () => {
  const dir = join(fixture.root, 'dist/client/.vite');
  const current = await readFile(join(dir, 'manifest.json'));
  const previous = await readFile(join(dir, 'previous.json'));
  try {
    await writeFile(join(dir, 'manifest.json'), previous);
    await writeFile(join(dir, 'previous.json'), current);
    const http = split();
    for (const name of ['old', 'portal'])
      await http
        .get('/assets/' + name + '.js')
        .set('Host', portalHost)
        .expect(200, name);
    await http.get('/assets/admin.js').set('Host', portalHost).expect(404);
    await http
      .post('/api/facilitators/login')
      .set('Host', portalHost)
      .set('Origin', 'https://' + portalHost)
      .set('Sec-Fetch-Site', 'same-site')
      .expect(403);
    await http
      .get('/app/auth/return')
      .set('Host', crm)
      .expect((result) => {
        expect(result.headers.location).toBeUndefined();
      });
  } finally {
    await writeFile(join(dir, 'manifest.json'), current);
    await writeFile(join(dir, 'previous.json'), previous);
  }
});

it('preserves guarded CRM writes without Origin and rejects sibling requests before login', async () => {
  const http = split();
  const login = () =>
    http.post('/api/auth/login').set('Host', crm).send({ password: credentials.password });
  await login().expect(200);
  await login().set('Sec-Fetch-Site', 'same-origin').expect(200);
  for (const site of ['same-site', 'cross-site'])
    await login().set('Sec-Fetch-Site', site).expect(403);
  for (const origin of ['null', 'https://' + portalHost])
    await login().set('Origin', origin).expect(403);
  await http.post('/api/people').set('Host', crm).send({}).expect(401);
  await http
    .post('/api/facilitators/available')
    .set('Host', crm)
    .set('X-Oberon-Context', 'crm')
    .expect(403);
  await http.post('/api/facilitators/login').set('Host', portalHost).expect(403);
  await http
    .post('/api/auth/google/login/start')
    .set('Host', crm)
    .set('Origin', 'https://' + portalHost)
    .expect(403);
  await http
    .post('/api/integrations/knowledge-proposals')
    .set('Host', crm)
    .set('Origin', 'https://' + portalHost)
    .expect(403);
});
