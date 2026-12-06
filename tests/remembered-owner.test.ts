import { afterEach, expect, it, vi } from 'vitest';
import {
  canRememberOwner,
  readRememberedOwner,
  saveRememberedOwner,
} from '../client/portal/remembered-owner';

afterEach(() => vi.unstubAllGlobals());

it('offers opt-in only on the independent portal', () => {
  vi.stubGlobal('location', { origin: 'https://app.oberon.com.ar' });
  expect(canRememberOwner(false)).toBe(true);
  expect(canRememberOwner(true)).toBe(false);
  vi.stubGlobal('location', { origin: 'https://oberon.com.ar' });
  expect(canRememberOwner(false)).toBe(false);
});

it('remembers, replaces and removes only a UUID', () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key),
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
  const first = '00000000-0000-4000-8000-00000000000a';
  const second = '00000000-0000-4000-8000-00000000000b';
  expect(readRememberedOwner()).toBe('');
  expect(saveRememberedOwner(first.toUpperCase())).toBe(true);
  expect(readRememberedOwner()).toBe(first);
  expect(saveRememberedOwner('synthetic-token')).toBe(false);
  expect(saveRememberedOwner(second)).toBe(true);
  expect([...data.values()]).toEqual([second]);
  expect(saveRememberedOwner('')).toBe(true);
  expect(data.size).toBe(0);
});

it('allows manual verification when storage is blocked', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(readRememberedOwner()).toBe('');
  expect(saveRememberedOwner('')).toBe(false);
});
