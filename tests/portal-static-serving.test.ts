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
const portalHtml = '<!doctype html><title>Synthetic facilitator portal</title>';
const crmHtml = '<!doctype html><title>Synthetic CRM</title>';
let temporary: string;

beforeAll(async () => {
  temporary = await mkdtemp(join(tmpdir(), 'oberon-static-'));
  fixture.root = join(temporary, '.nodeapp', 'instance', 'app_source');
  const publicApp = join(fixture.root, 'public', 'app');
  const client = join(fixture.root, 'dist', 'client');
  await mkdir(publicApp, { recursive: true });
  await mkdir(join(client, 'app'), { recursive: true });
  await Promise.all([
    copyFile('public/app/manifest.webmanifest', join(publicApp, 'manifest.webmanifest')),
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
