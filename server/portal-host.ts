import type { RequestHandler } from 'express';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { facilitatorContext } from './facilitator-store.js';

export function deployment() {
  const crm = process.env.APP_URL;
  const portal = process.env.FACILITATOR_ORIGIN;
  const production = process.env.NODE_ENV === 'production';
  if (!production && (!portal || portal === crm)) return;
  if (!crm || !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(crm) || new URL(crm).origin !== crm)
    throw Error('Invalid APP_URL');
  const host = new URL(crm).hostname;
  if (portal && portal !== 'https://app.' + host) throw Error('Invalid FACILITATOR_ORIGIN');
  const revision = process.env.FACILITATOR_POLICY_REVISION ?? '';
  const enabled = process.env.FACILITATOR_ENABLED === 'true';
  if (
    enabled &&
    (!portal || process.env.FACILITATOR_RP_ID !== host || !/^(0|[1-9]\d*)$/.test(revision))
  )
    throw Error('Invalid facilitator deployment');
  return { crm, portal, revision, enabled, production };
}

const chunk = z.object({
  file: z.string(),
  imports: z.array(z.string()).optional(),
  dynamicImports: z.array(z.string()).optional(),
  css: z.array(z.string()).optional(),
  assets: z.array(z.string()).optional(),
});
export function portalAssets(raw: unknown) {
  const manifest = z.record(z.string(), chunk).parse(raw);
  const files = new Set<string>(),
    visited = new Set<string>();
  function visit(key: string) {
    if (visited.has(key)) return;
    visited.add(key);
    const entry = manifest[key];
    if (!entry) throw Error('Incomplete portal build');
    for (const name of [entry.file, ...(entry.css ?? []), ...(entry.assets ?? [])]) {
      if (!/^assets\/[\w.-]+$/.test(name)) throw Error('Invalid portal asset');
      files.add('/' + name);
    }
    for (const dep of [...(entry.imports ?? []), ...(entry.dynamicImports ?? [])]) visit(dep);
  }
  visit('portal.html');
  return files;
}

async function loadAssets() {
  const root = resolve('dist/client');
  const files = portalAssets(
    JSON.parse(await readFile(resolve(root, '.vite/manifest.json'), 'utf8')),
  );
  try {
    const previous = portalAssets(
      JSON.parse(await readFile(resolve(root, '.vite/previous.json'), 'utf8')),
    );
    for (const file of previous) files.add(file);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  return files;
}

const common = ['available', 'begin', 'finish', 'logout', 'reclaim', 'profiles', 'operation'];
const crmActions = new Set([
  ...common,
  'admin',
  'learningadmin',
  'learningverify',
  'learningfinish',
]);
const portalActions = new Set([
  ...common,
  'login',
  'resume',
  'password',
  'delegate',
  'me',
  'workspace',
  'agenda',
  'notifications',
  'inbox',
  'classlist',
  'classdetail',
  'classcreate',
  'classsave',
  'classpublish',
  'classwithdraw',
  'classreceipt',
  'classregister',
  'classcancel',
  'classresolve',
  'classtrash',
  'classhistory',
  'classversion',
  'classdelete',
  'classrestore',
  'classcheckpoint',
  'classupload',
  'classfinish',
  'classdownload',
  'activity',
]);
const entries = ['/app', '/app/', '/app/facilitadores'];

export function hostBoundary(
  config: NonNullable<ReturnType<typeof deployment>>,
  open: () => Promise<boolean>,
): RequestHandler {
  let assets: Promise<Set<string>> | undefined;
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const host = req.get('host');
    const forwarded = req.get('x-forwarded-host'),
      proto = req.get('x-forwarded-proto');
    if (
      !host ||
      req.headersDistinct.host?.length !== 1 ||
      (forwarded !== undefined && forwarded !== host) ||
      (proto !== undefined && proto !== 'https') ||
      (config.production && config.portal && proto !== 'https')
    )
      return res.sendStatus(421);
    const origin = 'https://' + host;
    const portal = origin === config.portal;
    if (!portal && origin !== config.crm) return res.sendStatus(421);
    const path = req.path;
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (
      !req.originalUrl.startsWith('/') ||
      path.includes('\\') ||
      path.includes('//') ||
      /(?:^|\/)\.{1,2}(?:\/|$)/.test(path)
    )
      return res.sendStatus(404);
    const available = () => facilitatorContext.run({ origin, revision: config.revision }, open);
    const redirect = (destination: string) =>
      res.set('Referrer-Policy', 'no-referrer').redirect(307, destination);
    if (!read && req.method !== 'OPTIONS' && !entries.includes(path)) {
      const source = req.get('origin');
      const site = req.get('sec-fetch-site');
      const strict = portal || path.startsWith('/api/facilitators/');
      // Origin-less CRM and service requests still pass through their own guards.
      if (
        ((strict || source !== undefined) && source !== origin) ||
        (site !== undefined && site !== 'same-origin' && (strict || site !== 'none'))
      )
        return res.sendStatus(403);
    }
    if (/^\/api\/facilitators(?:\/|$)/i.test(path)) {
      if (req.method !== 'POST') return res.sendStatus(405);
      const action = /^\/api\/facilitators\/([a-z]+)$/.exec(path)?.[1];
      if (
        !action ||
        !(portal ? portalActions : crmActions).has(action) ||
        req.get('x-oberon-context') !== (portal ? undefined : 'crm')
      )
        return res.sendStatus(403);
      if (!config.enabled) return res.sendStatus(503);
      res.locals.facilitator = { origin, revision: config.revision };
      return next();
    }
    if (!portal) {
      if (path === '/app/sw.js' && read)
        return res
          .set('Service-Worker-Allowed', '/app/')
          .sendFile('retire.js', { root: resolve('public/app') });
      if (entries.includes(path)) {
        if (!read) return res.sendStatus(405);
        if (!config.enabled || !(await available())) return res.sendStatus(503);
        return redirect(config.portal + (path === '/app' ? '/app/' : path) + '#');
      }
      if (
        /^\/app(?:\/|$)/i.test(path) &&
        !['/app/auth/return', '/app/auth/recovery'].includes(path)
      )
        return res.sendStatus(404);
      return next();
    }
    if (
      path === '/api/portal/auth/logout-csrf' ||
      path === '/api/portal/auth/logout' ||
      path === '/app/auth/recovery'
    ) {
      // A disabled pilot must still allow same-origin session revocation.
      if (!process.env.PORTAL_CSRF_KEY) return res.sendStatus(404);
      res.locals.participantOrigin = config.portal;
      return next();
    }
    if (
      /^\/api\/portal\/auth\/(?:session|google\/(?:start|callback|finish))$/.test(path) ||
      path === '/app/auth/return'
    ) {
      if (!config.enabled) return res.sendStatus(503);
      if (
        !process.env.NOTIFICATION_PILOT ||
        process.env.NOTIFICATION_PILOT === 'purge-only' ||
        !process.env.PARTICIPANT_GOOGLE_REDIRECT_URI
      )
        return res.sendStatus(404);
      res.locals.participantOrigin = config.portal;
      return next();
    }
    if (!read) return res.sendStatus(entries.includes(path) ? 405 : 404);
    if (!config.enabled) return res.sendStatus(503);
    if (path === '/' || path === '/app') return redirect('/app/');
    if (path === '/app/')
      return (await available()) ? redirect('/app/facilitadores') : res.sendStatus(503);
    if (path === '/app/participantes' || path === '/app/participant.webmanifest') return next();
    if (path === '/app/facilitadores')
      return facilitatorContext.run({ origin, revision: config.revision }, next);
    if (['/app/sw.js', '/app/manifest.webmanifest'].includes(path)) return next();
    if (
      [
        '/branding/portal-icon-192.png',
        '/branding/portal-icon-512.png',
        '/branding/notification-badge.svg',
        '/branding/logo_prisma.svg',
      ].includes(path)
    )
      return res.sendFile(path.slice(1), { root: resolve('dist/client') });
    if (/^\/assets\/[\w.-]+$/.test(path) && (await (assets ??= loadAssets())).has(path))
      return res.sendFile(path.slice(1), { root: resolve('dist/client') }, (err) => {
        if (err && !res.headersSent) res.sendStatus(404);
      });
    return res.sendStatus(404);
  };
}
