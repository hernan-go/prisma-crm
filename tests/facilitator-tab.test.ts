import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';

const contextKey = 'oberon:facilitator:portal';
const leasePrefix = 'oberon:facilitator:tab:';
const fingerprint = (id: string) => createHash('sha256').update(id).digest('hex');
const previous = '8b48f782-be68-4f2b-adfe-21841b22eea2';

async function page(type: string, leased = false) {
  vi.resetModules();
  const storage = new Map([[contextKey, previous]]);
  const held = new Set(leased ? [leasePrefix + fingerprint(previous)] : []);
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal('performance', { getEntriesByType: () => [{ type }] });
  vi.stubGlobal('navigator', {
    locks: {
      async request(name: string, _options: LockOptions, callback: LockGrantedCallback<unknown>) {
        if (held.has(name)) return callback(null);
        held.add(name);
        return callback({ name, mode: 'exclusive' });
      },
    },
  });
  const { claimTab, reclaimTabs } = await import('../client/facilitator-tab');
  return { claimTab, reclaimTabs, storage, held };
}

afterEach(() => vi.unstubAllGlobals());

it('reuses an exclusive context on reload and keeps it for requests in the document', async () => {
  const { claimTab, held } = await page('reload');
  await expect(claimTab(false)).resolves.toBe(previous);
  await expect(claimTab(false)).resolves.toBe(previous);
  expect([...held]).toEqual([leasePrefix + fingerprint(previous)]);
});

it('gives cloned storage a fresh context when the old one is leased', async () => {
  const { claimTab, storage, held } = await page('reload', true);
  const next = await claimTab(false);
  expect(next).not.toBe(previous);
  expect(storage.get(contextKey)).toBe(next);
  expect(held.size).toBe(2);
});

it('does not adopt copied context on a new navigation, even if the old tab closed', async () => {
  const { claimTab } = await page('navigate');
  await expect(claimTab(false)).resolves.not.toBe(previous);
});

it('reclaims only abandoned contexts while holding their leases through the request', async () => {
  const { reclaimTabs, held } = await page('navigate', true);
  const abandoned = fingerprint(crypto.randomUUID());
  const reclaim = vi.fn(async (ids: string[]) => {
    expect(ids).toEqual([abandoned]);
    expect(held.has(leasePrefix + abandoned)).toBe(true);
  });
  await reclaimTabs([fingerprint(previous), abandoned], reclaim);
  expect(reclaim).toHaveBeenCalledOnce();
  await reclaimTabs([fingerprint(previous)], reclaim);
  expect(reclaim).toHaveBeenCalledOnce();
});
