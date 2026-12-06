import { z } from 'zod';

export const facilitatorEmail = z.string().trim().toLowerCase().max(254).pipe(z.email());

export function relyingParty(
  origin: string | undefined,
  rpID: string | undefined,
  production: boolean,
  crmOrigin?: string,
) {
  if (!origin || !rpID || !URL.canParse(origin)) return undefined;
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.hostname !== rpID &&
      !(crmOrigin === 'https://' + rpID && origin === 'https://app.' + rpID))
  )
    return undefined;
  const local = rpID === 'localhost';
  if (production && local) return undefined;
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return undefined;
  return { origin, rpID };
}

export function delegatedWindow(now: number, verifiedAt: number, actorExpiresAt: number) {
  if (![now, verifiedAt, actorExpiresAt].every(Number.isSafeInteger) || verifiedAt > now)
    return null;
  const expiresAt = Math.min(now + 15 * 60000, verifiedAt + 60 * 60000, actorExpiresAt);
  if (expiresAt <= now) return null;
  return { expiresAt, warnAt: Math.max(now, expiresAt - 2 * 60000) };
}
