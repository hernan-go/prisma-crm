/* global process, console, navigator, window, document, Event, AbortSignal */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import express from 'express';
const { chromium } = await import(process.env.QA_PLAYWRIGHT ?? 'playwright');
const html = await readFile('dist/client/portal.html', 'utf8');
const worker = await readFile('public/app/sw.js', 'utf8');
const key = 'oberon:portal:transition';
const app = express();
let version = 0,
  writes = 0;
let activation = Promise.withResolvers(),
  finish = Promise.withResolvers();
let navigation = Promise.withResolvers(),
  arrived = Promise.withResolvers();
app.get('/peer', (_req, res) => res.send('<body>peer</body>'));
app.get('/app/', async (req, res) => {
  if (version && req.get('sec-fetch-mode') === 'navigate') {
    arrived.resolve();
    await navigation.promise;
  }
  res
    .set('Cache-Control', 'no-store')
    .send(
      version
        ? html.replace(
            /name="portal-release" content="[a-f0-9]+"/,
            'name="portal-release" content="' + 'a'.repeat(64) + '"',
          )
        : html,
    );
});
app.get('/app/sw.js', (_req, res) =>
  res
    .type('js')
    .set('Cache-Control', 'no-store')
    .send(
      worker +
        (version ? "\nself.addEventListener('activate',e=>e.waitUntil(fetch('/gate')));" : ''),
    ),
);
app.get('/gate', async (_req, res) => {
  activation.resolve();
  await finish.promise;
  res.send('ok');
});
app.get('/api/portal/auth/session', (_req, res) =>
  res.json({
    authenticated: true,
    identity: { displayName: 'QA', context: 'facilitator' },
    expiresAt: Date.now() + 600000,
  }),
);
app.get('/api/portal/auth/logout-csrf', (_req, res) => res.json({ csrf: 'synthetic' }));
const started = Promise.withResolvers(),
  completeWrite = Promise.withResolvers();
app.post('/api/portal/auth/logout', async (_req, res) => {
  writes++;
  started.resolve();
  await completeWrite.promise;
  res.json({ authenticated: false });
});
app.use(express.static('dist/client'));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const wait = (p) =>
  Promise.race([
    p,
    new Promise((_, reject) =>
      AbortSignal.timeout(45000).addEventListener('abort', () => reject(Error('Barrier timeout')), {
        once: true,
      }),
    ),
  ]);
try {
  const context = await browser.newContext();
  const peer = await context.newPage(),
    page = await context.newPage();
  await peer.goto(origin + '/peer');
  await page.goto(origin + '/app/');
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  const logout = page.getByRole('button', { name: /cerrar sesi/i });
  await logout.waitFor();
  const exclusive = () =>
    peer.evaluate(
      async (name) =>
        (await navigator.locks.query()).held.some((l) => l.name === name && l.mode === 'exclusive'),
      key,
    );
  await peer.evaluate(
    (name) =>
      new Promise((resolve) => {
        void navigator.locks.request(
          name,
          () =>
            new Promise((end) => {
              window.unlock = end;
              resolve();
            }),
        );
      }),
    key,
  );
  await logout.click();
  await page
    .getByText(/Cerraste tu sesión|Actualización en curso|No pudimos confirmar el cierre/)
    .first()
    .waitFor();
  const overlap = writes;
  // A draft cannot start while another tab owns the transition.
  assert(
    await page.evaluate(() => {
      const input = document.createElement('input');
      document.body.append(input);
      input.focus();
      const blocked = !input.dispatchEvent(
        new window.InputEvent('beforeinput', { bubbles: true, cancelable: true, data: 'x' }),
      );
      input.remove();
      return blocked;
    }),
  );
  await peer.evaluate(() => window.unlock());
  await page.waitForFunction(
    async (name) => !(await navigator.locks.query()).held.some((l) => l.name === name),
    key,
  );
  assert.equal(overlap, 0);
  await logout.click();
  await wait(started.promise);
  const probe = (name) =>
    peer.evaluate((n) => navigator.locks.request(n, { ifAvailable: true }, (lock) => !!lock), name);
  assert.equal(await probe(key), false);
  version = 1;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration()).waiting,
  );
  assert.equal(await probe(key), false);
  // Inject a dispatch failure after the write ends. The next explicit check must recover.
  await page.evaluate(() => {
    const proto = window.ServiceWorker.prototype;
    const send = proto.postMessage;
    proto.postMessage = function (...args) {
      if (args[0] === 'activate' && !window.allowActivation) {
        window.dispatchFailed = true;
        throw Error('Synthetic dispatch failure');
      }
      return send.apply(this, args);
    };
  });
  completeWrite.resolve();
  await page.waitForFunction(() => window.dispatchFailed);
  assert(await probe(key));
  await page.evaluate(() => {
    window.allowActivation = true;
    window.dispatchEvent(new Event('focus'));
  });
  await wait(activation.promise);
  const activating = await exclusive();
  assert.equal(await probe('oberon:portal:activation'), false);
  finish.resolve();
  await wait(arrived.promise);
  const reloading = await exclusive();
  assert.equal(await probe(key), false);
  navigation.resolve();
  await page.waitForFunction(
    () => navigator.serviceWorker.controller?.state === 'activated' && !document.body.inert,
  );
  assert.equal(writes, 1);
  console.log({ overlap, activating, reloading });
  assert.deepEqual(
    { overlap, activating, reloading },
    { overlap: 0, activating: true, reloading: true },
  );
  await page.close();
  assert(await probe('oberon:portal:activation'));
  await context.close();

  // A worker must retain protection even if its requesting page disappears.
  version = 0;
  activation = Promise.withResolvers();
  finish = Promise.withResolvers();
  const isolated = await browser.newContext();
  const initiator = await isolated.newPage(),
    survivor = await isolated.newPage();
  await initiator.goto(origin + '/app/');
  await initiator.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await survivor.goto(origin + '/app/');
  await survivor.getByRole('button', { name: /cerrar sesi/i }).waitFor();
  version = 1;
  await initiator.evaluate(() => window.dispatchEvent(new Event('focus')));
  await wait(activation.promise);
  await initiator.close();
  const barrier = 'oberon:portal:activation';
  await survivor.waitForFunction(
    async (name) => !(await navigator.locks.query()).held.some((l) => l.name === name),
    key,
  );
  assert(
    await survivor.evaluate(
      async (name) =>
        (await navigator.locks.query()).held.some((l) => l.name === name && l.mode === 'exclusive'),
      barrier,
    ),
  );
  await survivor.getByRole('button', { name: /cerrar sesi/i }).click();
  await survivor.getByText(/Actualización en curso/).waitFor();
  assert.equal(writes, 1);
  finish.resolve();
  await survivor.waitForFunction(
    async (name) => !(await navigator.locks.query()).held.some((l) => l.name === name),
    barrier,
  );
  await survivor.waitForFunction(
    () => document.querySelector('meta[name="portal-release"]')?.content === 'a'.repeat(64),
  );
  assert.equal(writes, 1);
  await survivor.getByRole('button', { name: /cerrar sesi/i }).click();
  await survivor.getByText(/Cerraste tu sesión/).waitFor();
  assert.equal(writes, 2);
  console.log(
    'Write first, rejected overlap, dispatch failure, activation, reload, initiator closure and recovery passed',
  );
  await isolated.close();
} finally {
  completeWrite.resolve();
  finish.resolve();
  navigation.resolve();
  await browser.close();
  server.closeAllConnections();
  server.close();
}
