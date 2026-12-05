/* global process, URL, fetch, console, navigator, location, window, Event, document, caches */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { once } from 'node:events';
import { readFile, mkdtemp } from 'node:fs/promises';
import { build } from 'vite';
import express from 'express';
import { memorySessions, testCredentials } from '../tests/auth-helper.ts';
import { execute, query, pool } from '../server/db.ts';
import { assertDisposableConnection, disposableDatabase } from '../server/disposable-database.ts';
import { migrate } from '../server/migrate.ts';
import { hashPassword } from '../server/auth.ts';
import { supervise } from '../server/facilitator-webauthn.ts';
import { mutationOperation } from '../server/facilitator-store.ts';
import { createApp } from '../server/app.ts';

const { chromium } = await import(process.env.QA_PLAYWRIGHT ?? 'playwright');
const origin = process.env.APP_URL;
assert.match(origin, /^http:\/\/localhost:\d+$/);
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DB_HOST, '127.0.0.1');
assert.match(process.env.DB_PORT, /^\d+$/);
assert.notEqual(Number(process.env.DB_PORT), 3306);
const url = origin + '/app/facilitadores';
const owner = randomUUID(),
  first = randomUUID(),
  emailA = 'synthetic@example.test';
const personalPassword = randomUUID(),
  nextPassword = randomUUID();
let server, browser, reverse;
try {
  const db = await pool.getConnection();
  try {
    await assertDisposableConnection((sql) => query(sql, [], db));
    assert.equal((await query('SHOW TABLES', [], db)).length, 1);
    const grants = (await query('SHOW GRANTS', [], db)).map((row) => String(Object.values(row)[0]));
    assert.equal(grants.length, 2);
    assert(grants.some((g) => g.startsWith('GRANT USAGE ON *.* TO ')));
    assert(
      grants.some(
        (g) =>
          g.startsWith('GRANT ALL PRIVILEGES ON `' + disposableDatabase() + '`.* TO ') &&
          !g.includes('WITH GRANT OPTION'),
      ),
    );
  } finally {
    db.release();
  }
  await migrate('027.sql');
  await execute(
    "INSERT INTO identity_users(id,display_name,status) VALUES (?, 'Synthetic owner','enabled'), (?, 'Synthetic A','enabled')",
    [owner, first],
  );
  await execute("INSERT INTO identity_user_roles VALUES (?,'admin'),(?,'facilitator')", [
    owner,
    first,
  ]);
  await execute('UPDATE identity_institution SET initialized=1,admin_one=? WHERE id=1', [owner]);
  await execute('UPDATE portal_access_state SET enabled=1,pilot_sealed=1 WHERE id=1');
  await execute("INSERT INTO instructors(id,name) VALUES (1,'Synthetic A')");
  await execute("INSERT INTO activities(id,name,mode) VALUES (1,'Actividad sintética A','group')");
  await execute(
    'INSERT INTO facilitator_profiles(user_id,instructor_id,email,password_hash) VALUES (?,1,?,?)',
    [first, emailA, await hashPassword(personalPassword)],
  );
  await execute('INSERT INTO facilitator_assignments(user_id,activity_id,enabled) VALUES (?,1,1)', [
    first,
  ]);

  const previous = await mkdtemp(resolve('tmp/portal-build-'));
  await build({
    logLevel: 'error',
    build: { outDir: previous },
    plugins: [
      {
        name: 'previous-portal-fixture',
        enforce: 'pre',
        transform(code, id) {
          if (id.replaceAll('\\', '/').endsWith('/client/portal/main.tsx'))
            return code + "\ndocument.documentElement.dataset.previous='yes';";
        },
      },
    ],
  });
  const worker = await readFile('public/app/sw.js', 'utf8');
  let prior = true,
    interrupt = false,
    interrupted = 0,
    writes = 0;
  const credentials = await testCredentials();
  const outer = express();
  // Switch the published files only after the normal admission handler selects the shell.
  outer.use((req, res, next) => {
    if (req.path === '/api/facilitators/password') writes++;
    if (req.path === '/app/sw.js' && prior)
      return res
        .set('Cache-Control', 'no-store')
        .type('js')
        .send(worker + '\n// previous');
    if (interrupt && /^\/assets\/portal-.*\.js$/.test(req.path)) {
      interrupted++;
      req.socket.destroy();
      return;
    }
    const send = res.sendFile.bind(res);
    res.sendFile = (file, ...args) =>
      send(
        prior && file === resolve('dist/client/portal.html')
          ? resolve(previous, 'portal.html')
          : file,
        ...args,
      );
    next();
  });
  outer.use('/assets', express.static(resolve(previous, 'assets')));
  outer.use(createApp({ ...credentials, store: memorySessions() }, {}, {}, false, false));
  server = outer.listen(Number(new URL(origin).port), '127.0.0.1');
  await once(server, 'listening');
  assert.match(await (await fetch(url)).text(), /name="portal-release"/);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  console.log('Chrome', browser.version());
  const controlled = (page, path) =>
    page.waitForFunction(
      (p) => navigator.serviceWorker.controller?.scriptURL === location.origin + p,
      path,
    );
  const signal = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const current = (page) =>
    page.waitForFunction(
      () =>
        !document.documentElement.dataset.previous &&
        document.querySelector('.facilitator-access, .fac-workspace'),
    );
  const previousPage = (page) =>
    page.waitForFunction(
      () =>
        document.documentElement.dataset.previous === 'yes' &&
        document.querySelector('.facilitator-access, .fac-workspace'),
    );
  const waiting = async (page) => {
    await signal(page);
    await page.waitForFunction(
      async () => !!(await navigator.serviceWorker.getRegistration()).waiting,
      undefined,
      { timeout: 90000 },
    );
  };
  const settle = async (page) => {
    await signal(page);
    await page.waitForTimeout(1200);
  };
  reverse = await chromium.launchPersistentContext('', { channel: 'chrome', headless: true });
  const p = await reverse.newPage();
  await p.goto(origin + '/app');
  await controlled(p, '/app/sw.js');
  const cdpInstall = await reverse.newCDPSession(p);
  await cdpInstall.send('Page.enable');
  const manifest = await cdpInstall.send('Page.getAppManifest');
  assert.equal(JSON.parse(manifest.data).id, '/app/');
  const errors = (await cdpInstall.send('Page.getInstallabilityErrors')).installabilityErrors.map(
    (e) => e.errorId,
  );
  console.log('Installability', errors);
  assert.deepEqual(errors, []);
  const crm = await reverse.newPage();
  await crm.goto(origin);
  await controlled(crm, '/sw.js');
  await p.reload();
  await controlled(p, '/app/sw.js');
  assert.deepEqual(
    await p.evaluate(async () =>
      (await navigator.serviceWorker.getRegistrations())
        .map((r) => new URL(r.scope).pathname)
        .sort(),
    ),
    ['/', '/app/'],
  );
  await reverse.close();

  const context = await browser.newContext();
  context.setDefaultTimeout(60000);
  const active = await context.newPage();
  active.on('pageerror', (error) => console.log('Page error', error.name));
  active.on('console', (message) => {
    if (message.text().startsWith('Actualización')) console.log(message.text());
  });
  await active.goto(origin);
  await controlled(active, '/sw.js');
  assert.equal(
    (
      await context.request.post(origin + '/api/auth/login', {
        data: { password: credentials.password },
      })
    ).status(),
    200,
  );
  await context.setOffline(true);
  await assert.rejects(active.goto(origin + '/app/'));
  await context.setOffline(false);
  await active.goto(origin + '/app/');
  await controlled(active, '/app/sw.js');
  await previousPage(active);
  assert(await active.evaluate(() => !!navigator.locks));
  const entry = (page) => page.locator('script[type="module"][src]').first().getAttribute('src');
  const previousAsset = await entry(active);
  const peer = await context.newPage();
  await peer.goto(url);
  await previousPage(peer);
  const email = peer.getByLabel('Correo', { exact: true });
  const fill = async (input, value) => {
    await input.focus();
    await input
      .page()
      .waitForFunction(() => document.activeElement?.getAttribute('aria-busy') !== 'true');
    await input.fill(value);
  };
  await fill(email, emailA);
  let loads = 0;
  active.on('load', () => loads++);
  prior = false;
  await waiting(active);
  await previousPage(active);
  assert.equal(await email.inputValue(), emailA);
  interrupt = true;
  const failed = active.waitForEvent('requestfailed', {
    predicate: (request) => /\/assets\/portal-.*\.js$/.test(request.url()),
  });
  await signal(active);
  await failed;
  await fill(email, '');
  await email.blur();
  await settle(active);
  assert(interrupted > 0);
  await previousPage(active);
  interrupt = false;
  await signal(active);
  await current(active);
  await signal(peer);
  await current(peer);
  await settle(active);
  assert.equal(loads, 1);
  const currentAsset = await entry(active);
  assert.notEqual(previousAsset, currentAsset);
  for (const path of [previousAsset, currentAsset]) {
    const asset = await context.request.get(origin + path);
    assert.equal(asset.status(), 200);
    assert.match(asset.headers()['content-type'], /javascript/);
  }
  console.log('Both orders, offline boundary, draft, interrupted download, two tabs, one reload');
  const login = async (page, password) => {
    await fill(page.getByLabel('Correo', { exact: true }), emailA);
    await fill(page.getByLabel('Contraseña', { exact: true }), password);
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await page.getByRole('heading', { name: 'Hola, Synthetic A' }).waitFor();
  };
  await login(active, personalPassword);
  assert.equal(await peer.getByRole('heading', { name: 'Hola, Synthetic A' }).count(), 0);
  const incompatible = await active.evaluate(
    async () =>
      (
        await fetch('/api/facilitators/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Oberon-Request': '1',
            'X-Oberon-Contract': '999',
          },
          body: '{}',
        })
      ).status,
  );
  assert.equal(incompatible, 412);
  let operation = '';
  await active.route(
    '**/api/facilitators/password',
    async (route) => {
      operation = route.request().postDataJSON().operation;
      assert.equal((await route.fetch()).status(), 200);
      await route.abort('connectionreset');
    },
    { times: 1 },
  );
  await active.getByRole('button', { name: 'Cuenta', exact: true }).click();
  await fill(active.getByLabel('Contraseña actual'), personalPassword);
  await fill(active.getByLabel('Nueva contraseña'), nextPassword);
  await active.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await active.getByText(/Operación sin confirmar/).waitFor();
  prior = true;
  await waiting(peer);
  await current(peer);
  await login(active, nextPassword);
  await active.getByText('Operación pendiente · ' + operation).waitFor();
  await active.getByRole('button', { name: 'Consultar resultado' }).click();
  await previousPage(active);
  await signal(peer);
  await previousPage(peer);
  assert.equal(writes, 1);
  assert.equal(
    (
      await query('SELECT event FROM facilitator_events WHERE operation_id=?', [
        mutationOperation(first, 'personal', operation),
      ])
    ).length,
    1,
  );
  await active.getByRole('button', { name: 'Cuenta', exact: true }).click();
  await active.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await active.getByRole('button', { name: 'Ingresar', exact: true }).waitFor();
  await active.reload();
  await active.getByRole('button', { name: 'Ingresar', exact: true }).waitFor();
  await previousPage(active);
  assert.equal(
    (await (await context.request.get(origin + '/api/auth/session')).json()).authenticated,
    true,
  );
  assert.deepEqual(await active.evaluate(() => caches.keys()), ['oberon:portal:icons']);
  const cached = await active.evaluate(async () =>
    (await (await caches.open('oberon:portal:icons')).keys()).map((key) => key.url),
  );
  assert(cached.length >= 1 && cached.length <= 2);
  assert(
    cached.every((url) =>
      /^\/branding\/icon-(192|512)\.png\?v=[a-f0-9]{64}$/.test(url.slice(origin.length)),
    ),
  );
  console.log(
    'Rollback, uncertain operation reconciled once, CRM session retained, only pinned icons cached',
  );
  const ownerPage = await context.newPage();
  await ownerPage.goto(url);
  await previousPage(ownerPage);
  const cdp = await context.newCDPSession(ownerPage);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await ownerPage.getByText('Acceso de propietarios', { exact: true }).click();
  const ticket = await supervise(owner, 'enroll', true, {
    operator: owner,
    evidence: randomUUID(),
    database: disposableDatabase(),
    serverUUID: process.env.TEST_DB_SERVER_UUID,
  });
  assert(ticket);
  await fill(ownerPage.getByLabel('Autorización supervisada'), ticket);
  await ownerPage.getByRole('button', { name: 'Registrar credencial' }).click();
  await ownerPage
    .getByText('Credencial registrada. Verificá tu identidad para continuar.')
    .waitFor();
  const { credentials: keys } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  assert.equal(keys.length, 1);
  await fill(ownerPage.getByLabel('UUID institucional'), owner);
  await ownerPage.getByRole('button', { name: 'Verificar identidad' }).click();
  await ownerPage.getByText('Identidad verificada.').waitFor();
  await ownerPage.getByRole('button', { name: 'Abrir menú' }).click();
  const drawer = ownerPage.getByRole('dialog', { name: 'Menú' });
  await drawer.getByRole('combobox').selectOption(first);
  await drawer.getByRole('button', { name: 'Controlar Actividad sintética A' }).click();
  await ownerPage.getByRole('heading', { name: /Control delegado/ }).waitFor();

  prior = false;
  await waiting(peer);
  await previousPage(peer);
  await ownerPage.getByRole('heading', { name: /Control delegado/ }).waitFor();
  await ownerPage.getByRole('button', { name: 'Salir del control delegado' }).click();
  try {
    await current(ownerPage);
  } catch (error) {
    console.log(
      'Transition diagnostics',
      await ownerPage.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return {
          visible: !document.hidden,
          active: registration?.active?.state,
          waiting: registration?.waiting?.state,
          protected: (await navigator.locks.query()).held.filter(
            (lock) => lock.name === 'oberon:portal:transition',
          ).length,
          pending: Object.keys(window.localStorage).some((key) =>
            key.startsWith('oberon:facilitator:operation:'),
          ),
          delegated:
            !!document.querySelector('.fac-delegated h3') &&
            document.querySelector('.fac-delegated h3').textContent.startsWith('Control delegado'),
          attempted: !!window.sessionStorage.getItem('oberon:portal:reload'),
        };
      }),
    );
    throw error;
  }
  await signal(peer);
  await current(peer);
  await execute('UPDATE portal_access_state SET enabled=0 WHERE id=1');
  assert.equal((await context.request.get(origin + '/app/')).status(), 503);
  assert.equal((await context.request.get(origin + '/')).status(), 200);
  assert.equal((await context.request.get(origin + '/app/sw.js')).status(), 200);
  console.log('Virtual CTAP2 delegation deferred transition until exit, portal closure isolated');
} finally {
  await reverse?.close();
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
}
