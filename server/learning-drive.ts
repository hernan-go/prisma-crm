import { readFile } from 'node:fs/promises';
import { sign } from 'node:crypto';
import { z } from 'zod';
import { AppError } from './errors.js';

export const driveId = z.string().regex(/^[A-Za-z0-9_-]{8,160}$/);
const unavailable = () => new AppError(503, 'Workspace no disponible.');
const credentials = z.object({
  type: z.literal('service_account'),
  client_email: z.email(),
  private_key: z.string().min(1),
});
const accessToken = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});
let cached: { key: string; expires: number; token: Promise<string> } | undefined;
export function driveConfig() {
  const id = driveId.safeParse(process.env.LEARNING_DRIVE_ID);
  const root = driveId.safeParse(process.env.LEARNING_DRIVE_ROOT_ID);
  const path = process.env.LEARNING_DRIVE_CREDENTIALS;
  if (process.env.LEARNING_DRIVE_ENABLED !== 'true' || !id.success || !root.success || !path)
    throw unavailable();
  return { id: id.data, root: root.data, path };
}
export function driveEnabled() {
  return process.env.LEARNING_DRIVE_ENABLED === 'true';
}
async function token(path: string) {
  if (cached?.key === path && Date.now() < cached.expires) return cached.token;
  const request = (async () => {
    const key = credentials.parse(JSON.parse(await readFile(path, 'utf8')));
    const url = 'https://oauth2.googleapis.com/token';
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const claim =
      encode({ alg: 'RS256', typ: 'JWT' }) +
      '.' +
      encode({
        iss: key.client_email,
        aud: url,
        scope: 'https://www.googleapis.com/auth/drive',
        iat: now,
        exp: now + 600,
      });
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion:
          claim +
          '.' +
          sign('RSA-SHA256', Buffer.from(claim), key.private_key).toString('base64url'),
      }),
    });
    if (!response.ok) throw unavailable();
    const parsed = accessToken.parse(await response.json());
    return parsed;
  })().then((parsed) => {
    if (cached?.token === request)
      cached.expires = Date.now() + Math.max(0, Math.min(3300, parsed.expires_in - 60)) * 1000;
    return parsed.access_token;
  });
  cached = { key: path, expires: Date.now() + 12000, token: request };
  try {
    return await request;
  } catch {
    if (cached?.token === request) cached = undefined;
    throw unavailable();
  }
}
export async function driveRequest(path: string, init?: RequestInit) {
  const { path: credential } = driveConfig();
  if (!/^\/(?:upload\/)?drive\/v3\//.test(path)) throw unavailable();
  try {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', 'Bearer ' + (await token(credential)));
    const response = await fetch('https://www.googleapis.com' + path, {
      ...init,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
    });
    if (response.status === 401) cached = undefined;
    return response;
  } catch {
    throw unavailable();
  }
}
export function driveDownload(id: string) {
  return driveRequest('/drive/v3/files/' + driveId.parse(id) + '?alt=media&supportsAllDrives=true');
}
export async function newDriveId() {
  const response = await driveRequest('/drive/v3/files/generateIds?count=1&space=drive');
  if (!response.ok) throw unavailable();
  return z.object({ ids: z.array(driveId).length(1) }).parse(await response.json()).ids[0];
}
const metadata = z.object({
  id: driveId,
  mimeType: z.string(),
  driveId,
  parents: z.array(driveId).default([]),
  trashed: z.boolean(),
  size: z.string().optional(),
  sha256Checksum: z.string().optional(),
  appProperties: z.record(z.string(), z.string()).optional(),
});
export async function driveMetadata(id: string) {
  const response = await driveRequest(
    '/drive/v3/files/' +
      driveId.parse(id) +
      '?supportsAllDrives=true&fields=id,mimeType,driveId,parents,trashed,size,sha256Checksum,appProperties',
  );
  if (response.status === 404) return undefined;
  if (!response.ok) throw unavailable();
  return metadata.parse(await response.json());
}
export type DriveMetadata = z.infer<typeof metadata>;
