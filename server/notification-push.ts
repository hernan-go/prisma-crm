import {
  createHmac,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
  createECDH,
  randomBytes,
} from 'node:crypto';
import { z } from 'zod';
import { execute, query, type Connection } from './db.js';
import { denied, digest, time } from './facilitator-store.js';
import { sessionDigest } from './identity.js';
import type { Pilot } from './notification-pilot.js';
import { AppError } from './errors.js';

export const installationCookie = '__Host-oberon_push';
export const consentLifetime = 90 * 86400000;
const bytes = (size: number) =>
  z
    .string()
    .regex(/^[\w-]+$/)
    .refine((value) => {
      const decoded = Buffer.from(value, 'base64url');
      return decoded.length === size && decoded.toString('base64url') === value;
    });
const configuration = z.strictObject({
  generation: z.uuid(),
  encryption: bytes(32),
  publicKey: bytes(65),
  privateKey: bytes(32),
  subject: z.string().regex(/^mailto:[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
});
export function pushConfig() {
  try {
    const config = configuration.parse(JSON.parse(process.env.NOTIFICATION_PUSH || 'null'));
    const curve = createECDH('prime256v1');
    curve.setPrivateKey(Buffer.from(config.privateKey, 'base64url'));
    if (
      curve.getPublicKey().toString('base64url') !== config.publicKey ||
      config.encryption === config.privateKey
    )
      return;
    return config;
  } catch {
    return undefined;
  }
}
type Config = z.infer<typeof configuration>;
const subscription = z.strictObject({
  endpoint: z
    .string()
    .max(2048)
    .regex(
      /^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm\/send|wp)\/|updates\.push\.services\.mozilla\.com\/wpush\/v2\/|web\.push\.apple\.com\/)[a-zA-Z0-9_:=.-]+$/,
    )
    .refine((url) => URL.canParse(url) && new URL(url).href === url),
  keys: z.strictObject({
    p256dh: bytes(65).refine((key) => {
      try {
        const e = createECDH('prime256v1');
        e.generateKeys();
        e.computeSecret(Buffer.from(key, 'base64url'));
        return true;
      } catch {
        return false;
      }
    }),
    auth: bytes(16),
  }),
  expirationTime: z.number().int().positive().nullable().optional(),
});
export const pushCommands = [
  z.strictObject({ kind: z.literal('pushStatus'), endpoint: z.string().max(2048).optional() }),
  z.strictObject({
    kind: z.literal('subscribe'),
    binding: z.string().regex(/^[a-f0-9]{64}$/),
    subscription,
  }),
  z.strictObject({ kind: z.literal('unsubscribe') }),
] as const;
type Binding = {
  pilot: string;
  generation: string;
  user_id: string;
  person_id: number;
  installation: Buffer;
  endpoint_hash: Buffer;
};
const aad = (row: Binding) =>
  Buffer.from(
    JSON.stringify([
      row.pilot,
      row.generation,
      row.user_id,
      row.person_id,
      row.installation.toString('hex'),
      row.endpoint_hash.toString('hex'),
    ]),
  );
function seal(value: z.infer<typeof subscription>, config: Config, row: Binding) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(config.encryption, 'base64url'), nonce);
  cipher.setAAD(aad(row));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
}
export function unseal(row: Binding & { sealed: Buffer }, config: Config) {
  const data = row.sealed;
  const cipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(config.encryption, 'base64url'),
    data.subarray(0, 12),
  );
  cipher.setAAD(aad(row));
  cipher.setAuthTag(data.subarray(12, 28));
  return subscription.parse(
    JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString()),
  );
}
export function hasPush(db: Connection) {
  return query("SELECT name FROM schema_migrations WHERE name='034.sql'", [], db).then(
    (rows) => rows.length === 1,
  );
}
export async function managePush(
  db: Connection,
  p: Pilot,
  principal: { person: number; user: string; expires: number },
  token: string,
  installation: string | undefined,
  input: z.infer<(typeof pushCommands)[number]>,
  control: Buffer,
) {
  if (!installation || !/^[0-9a-f]{64}$/.test(installation)) throw denied();
  const key = digest(installation);
  const config = pushConfig();
  const now = await time(db);
  if (now >= principal.expires) throw denied();
  if (!(await hasPush(db))) throw new AppError(503, 'Avisos no disponibles.');
  if (input.kind === 'unsubscribe') {
    await execute(
      'DELETE FROM notification_push_subscriptions WHERE installation=? AND user_id=?',
      [key, principal.user],
      db,
    );
    return { active: false };
  }
  if (!config) {
    if (input.kind === 'pushStatus' && !process.env.NOTIFICATION_PUSH) return { disabled: true };
    throw new AppError(503, 'Avisos no disponibles.');
  }
  const { generation, publicKey } = config;
  const [existing] = await query<{ endpoint_hash: Buffer }>(
    'SELECT endpoint_hash FROM notification_push_subscriptions WHERE pilot=? AND generation=? AND installation=? AND user_id=? AND person_id=? AND expires_at>? FOR UPDATE',
    [p.pilot, generation, key, principal.user, principal.person, now],
    db,
  );
  const binding = createHmac('sha256', control)
    .update(
      JSON.stringify([
        'push',
        generation,
        p.pilot,
        principal.user,
        principal.person,
        installation,
        sessionDigest(token),
      ]),
    )
    .digest('hex');
  if (input.kind === 'pushStatus')
    return {
      binding,
      active:
        !!existing &&
        (input.endpoint === undefined || existing.endpoint_hash.equals(digest(input.endpoint))),
      publicKey,
    };
  if (!timingSafeEqual(Buffer.from(input.binding, 'hex'), Buffer.from(binding, 'hex')))
    throw denied();
  const value = input.subscription;
  const expires = Math.min(now + consentLifetime, value.expirationTime ?? Infinity);
  if (expires <= now) throw denied();
  const endpoint = digest(value.endpoint);
  if (existing?.endpoint_hash.equals(endpoint)) return { active: true };
  const [other] = await query(
    'SELECT id FROM notification_push_subscriptions WHERE endpoint_hash=? AND installation<>? FOR UPDATE',
    [endpoint, key],
    db,
  );
  if (other) throw denied();
  const sealed = seal(value, config, {
    pilot: p.pilot,
    generation,
    user_id: principal.user,
    person_id: principal.person,
    installation: key,
    endpoint_hash: endpoint,
  });
  await execute('DELETE FROM notification_push_subscriptions WHERE installation=?', [key], db);
  await execute(
    'INSERT INTO notification_push_subscriptions(pilot,generation,user_id,person_id,installation,endpoint_hash,session_hash,sealed,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [
      p.pilot,
      generation,
      principal.user,
      principal.person,
      key,
      endpoint,
      sessionDigest(token),
      sealed,
      now,
      expires,
    ],
    db,
  );
  return { active: true };
}

export async function enqueuePush(db: Connection, p: Pilot, mid: number, issued: number) {
  const config = pushConfig();
  if (!config) return;
  if (!(await hasPush(db))) throw denied();
  const rows = await query<{ id: number; person_id: number; user_id: string }>(
    `SELECT s.id,s.user_id,s.person_id FROM notification_push_subscriptions s
 JOIN notification_pilot_recipients r ON r.person_id=s.person_id AND r.message_id=?
 WHERE s.pilot=? AND s.generation=? AND s.expires_at>? FOR UPDATE`,
    [mid, p.pilot, config.generation, issued],
    db,
  );
  for (const row of rows) {
    if (!p.recipients.some((r) => r.person === row.person_id && r.user === row.user_id))
      throw denied();
    await execute(
      'INSERT INTO notification_push_jobs(message_id,person_id,subscription_id,due_at,expires_at) VALUES (?,?,?,?,?)',
      [mid, row.person_id, row.id, issued, issued + 300000],
      db,
    );
  }
}
