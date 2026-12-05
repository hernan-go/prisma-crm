/* global sessionStorage */
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
// Run after npm run build with QA_PLAYWRIGHT pointing to the local Playwright module.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
const { chromium } = await import(process.env.QA_PLAYWRIGHT ?? 'playwright');
const chrome = await chromium.launch({ channel: 'chrome' });
try {
  const browser = await chrome.newContext({ serviceWorkers: 'block' });
  const url = 'http://localhost/app/facilitadores';
  let personal;
  const fingerprint = () => createHash('sha256').update(personal).digest('hex');
  const profile = {
    user: randomUUID(),
    displayName: 'Facilitadora QA',
    activities: [],
    canDelegate: false,
    expiresAt: Date.now() + 600000,
  };
  // Exercise the built client, real sessionStorage and Web Locks without a database.
  await browser.route('**/*', async (route) => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    if (origin !== new URL(url).origin) return route.abort();
    if (request.url() === url) return route.fulfill({ path: 'dist/client/portal.html' });
    if (/^\/assets\/[\w.-]+$/.test(pathname))
      return route.fulfill({ path: 'dist/client' + pathname });
    if (!pathname.startsWith('/api/facilitators/')) return route.abort();
    const tab = request.headers()['x-oberon-tab'];
    assert(tab);
    const body = request.postDataJSON();
    const ok = (json = {}) => route.fulfill({ json });
    const deny = () => route.fulfill({ status: 403, json: {} });
    switch (pathname.split('/').pop()) {
      case 'logout':
        assert.equal(body.kind, 'owner');
        return ok();
      case 'available':
        return ok();
      case 'workspace':
        personal ??= tab;
        return personal === tab ? ok(profile) : deny();
      case 'resume':
        if (body.kind === 'locate') return ok({ context: fingerprint() });
        assert.equal(body.kind, 'rotate');
        if (body.context !== fingerprint()) return deny();
        personal = tab;
        return ok();
      default:
        throw Error('Unexpected fixture request');
    }
  });
  const page = await browser.newPage();
  await page.goto(url);
  await page.getByRole('heading', { name: 'Hola, Facilitadora QA' }).waitFor();
  const home = (p) => p.getByRole('heading', { name: 'Hola, Facilitadora QA' });
  const key = 'oberon:facilitator:portal';
  const snapshot = (p) =>
    p.evaluate((k) => [sessionStorage.getItem(k), sessionStorage.getItem(k + '-personal')], key);
  const old = await snapshot(page);
  assert.equal(old[1], 'active');
  await page.reload();
  await home(page).waitFor();
  assert.deepEqual(await snapshot(page), old);
  const open = async (state) => {
    const p = await browser.newPage();
    const calls = [];
    p.on('request', (r) => {
      if (r.url().endsWith('/resume')) calls.push(r.postDataJSON().kind);
    });
    if (state)
      await p.addInitScript(
        ([k, [id, flag]]) => {
          sessionStorage.setItem(k, id);
          sessionStorage.setItem(k + '-personal', flag);
        },
        [key, state],
      );
    await p.goto(url);
    await home(p)
      .or(p.getByRole('button', { name: 'Ingresar', exact: true }))
      .first()
      .waitFor();
    const ok = await home(p).isVisible();
    if (state) assert.notEqual((await snapshot(p))[0], state[0]);
    console.log('navigate', state ? 'restored' : 'fresh', ok, calls);
    return { p, ok, calls };
  };
  const busy = await open(old);
  assert(!busy.ok && !busy.calls.includes('rotate'));
  await busy.p.close();
  await page.close();
  const mismatch = await open([randomUUID(), 'active']);
  assert(!mismatch.ok && !mismatch.calls.includes('rotate'));
  await mismatch.p.close();
  const invalid = await open(['invalid', 'active']);
  assert(!invalid.ok && !invalid.calls.length);
  await invalid.p.close();
  const pair = await Promise.all([open(old), open(old)]);
  assert.equal(pair.filter((x) => x.ok).length, 1);
  assert.equal(pair.flatMap((x) => x.calls).filter((x) => x === 'rotate').length, 1);
  await pair.find((x) => !x.ok).p.close();
  const restored = pair.find((x) => x.ok);
  await restored.p.close();
  const fresh = await open();
  assert(fresh.ok);
  await fresh.p.close();
  assert(restored.ok, 'F1: restored context skipped resume');
  assert.deepEqual(restored.calls, ['locate', 'rotate']);
} finally {
  await chrome.close();
}
