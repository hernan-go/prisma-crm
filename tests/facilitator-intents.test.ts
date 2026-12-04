import { afterEach, expect, it, vi } from 'vitest';
import {
  forgetIntent,
  pendingEnrollments,
  pendingIntent,
  reserveIntent,
} from '../client/facilitator-intents';

afterEach(() => vi.unstubAllGlobals());

it('recovers the reference for the same identity and authority after page storage is discarded', async () => {
  const entries = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    get length() {
      return entries.size;
    },
    key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  });
  vi.stubGlobal('navigator', {
    locks: { request: async (_key: string, work: () => unknown) => work() },
  });
  const actor = crypto.randomUUID();
  const intent = await reserveIntent('personal', actor);
  vi.stubGlobal('sessionStorage', undefined);
  expect(pendingIntent('personal', actor)).toEqual(intent);
  expect(pendingIntent('personal', crypto.randomUUID())).toBeUndefined();
  expect(pendingIntent('delegation', actor)).toBeUndefined();
  expect([...entries.values()]).toEqual([intent.operation]);
  await expect(reserveIntent('personal', actor)).rejects.toThrow();
  await forgetIntent(intent);
  const next = await reserveIntent('personal', actor);
  await forgetIntent(intent);
  expect(pendingIntent('personal', actor)).toEqual(next);
  const registration = await reserveIntent('key', actor);
  expect(pendingEnrollments()).toEqual([registration.operation]);
});
