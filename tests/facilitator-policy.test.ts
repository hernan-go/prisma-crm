import { describe, expect, it } from 'vitest';
import { delegatedWindow, facilitatorEmail, relyingParty } from '../server/facilitator-policy';

describe('facilitator authority boundaries', () => {
  it('normalizes email before enforcing uniqueness', () => {
    expect(facilitatorEmail.parse(' A@Example.org ')).toBe('a@example.org');
    expect(facilitatorEmail.safeParse('invalid').success).toBe(false);
  });

  it('requires an explicit exact origin and matching RP', () => {
    expect(relyingParty('https://example.org', 'example.org', true)).toEqual({
      origin: 'https://example.org',
      rpID: 'example.org',
    });
    expect(relyingParty('http://localhost:5173', 'localhost', false)).toBeDefined();
    for (const origin of [
      'http://example.org',
      'https://example.org/path',
      'https://other.org',
      undefined,
    ])
      expect(relyingParty(origin, 'example.org', true)).toBeUndefined();
    expect(relyingParty('http://localhost:5173', 'localhost', true)).toBeUndefined();
  });

  it('caps each window by actor expiry and the original verification', () => {
    const minute = 60000;
    expect(delegatedWindow(0, 0, 90 * minute)).toEqual({
      expiresAt: 15 * minute,
      warnAt: 13 * minute,
    });
    expect(delegatedWindow(59 * minute, 0, 90 * minute)).toEqual({
      expiresAt: 60 * minute,
      warnAt: 59 * minute,
    });
    expect(delegatedWindow(0, 0, 5 * minute)?.expiresAt).toBe(5 * minute);
    expect(delegatedWindow(60 * minute, 0, 90 * minute)).toBeNull();
    expect(delegatedWindow(5 * minute, 0, 5 * minute)).toBeNull();
    expect(delegatedWindow(0, 1, 5 * minute)).toBeNull();
  });
});
