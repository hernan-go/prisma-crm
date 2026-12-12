import express, { type ErrorRequestHandler, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { query } from './db.js';
import type { PaymentAuthority } from './payment-authority.js';
import { AppError } from './errors.js';
import { relyingParty } from './facilitator-policy.js';
import {
  atomic,
  facilitatorContext,
  crmBinding,
  audit,
  denied,
  digest,
  logout,
  mutationOperation,
  owner,
  privileged,
  reinforced,
  secret,
  session,
} from './facilitator-store.js';
import { administer, changePassword, login } from './facilitator-accounts.js';
import { changeDelegation, delegationCommand, withActivity } from './facilitator-access.js';
import { begin, finish } from './facilitator-webauthn.js';
import { facilitatorAgenda, workspaceProfile } from './facilitator-workspace.js';
import {
  linkPersonalResume,
  locatePersonalResume,
  rotatePersonalResume,
} from './facilitator-resume.js';

import {
  learningVerification,
  inspectLearning,
  learningHistory,
  learningVersion,
  recoverLearning,
  resolveLearningIntent,
  listLearning,
  mutateLearning,
  readLearningDraft,
  resolveLearning,
} from './learning.js';
import { sendLearningBackup } from './learning-backup-http.js';
import { beginLearningPdf, confirmLearningPdf, readLearningPdf } from './learning-materials.js';
import { learningId, learningRequest } from '../shared/learning.js';
import { randomBytes } from 'node:crypto';
import { installationCookie, consentLifetime } from './notification-push.js';
import { facilitatorNotifications, participantNotifications } from './notifications.js';
import { portalBrowserCredentials } from './portal-http.js';
const classActions = [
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
];
const activityInput = z.strictObject({ activity: z.number().int().positive() });
export function configuredRP() {
  const production = process.env.NODE_ENV === 'production';
  if (
    process.env.FACILITATOR_ENABLED !== 'true' ||
    !['production', 'development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return undefined;
  const rp = relyingParty(
    process.env.FACILITATOR_ORIGIN,
    process.env.FACILITATOR_RP_ID,
    production,
    process.env.APP_URL,
  );
  return rp && (rp.origin === process.env.APP_URL || process.env.APP_URL === 'https://' + rp.rpID)
    ? rp
    : undefined;
}
function cookieContexts(req: Request, prefix: string) {
  return [
    ...new Set(
      (req.headers.cookie ?? '').split(';').flatMap((part) => {
        const name = part.trim().split('=', 1)[0];
        if (!name.startsWith(prefix)) return [];
        const id = /^(?:personal|owner|browser)_(.+)$/.exec(name.slice(prefix.length))?.[1];
        return id && z.uuid().safeParse(id).success ? [id] : [];
      }),
    ),
  ];
}
function cookie(req: Request, name: string) {
  const values = (req.headers.cookie ?? '')
    .split(';')
    .map((v) => v.trim())
    .filter((v) => v.startsWith(name + '='));
  if (!values.length) return '';
  if (values.length !== 1) throw denied();
  return z
    .string()
    .regex(/^[\w-]{43}$/)
    .parse(values[0].slice(name.length + 1));
}
const resumeCommand = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('link') }),
  z.strictObject({ kind: z.literal('locate') }),
  z.strictObject({ kind: z.literal('rotate'), context: z.string().regex(/^[0-9a-f]{64}$/) }),
]);
export function facilitatorRouter(crmGuard: RequestHandler, crmOrigin?: string) {
  const router = express.Router();
  const rp = configuredRP();
  const secure = rp?.origin.startsWith('https:') ?? true;
  const prefix = (secure ? '__Host-' : '') + 'oberon_facilitator_';
  const options = { secure, httpOnly: true, sameSite: 'strict' as const, path: '/' };
  const limited = {
    windowMs: 60000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Esperá antes de volver a intentar.' },
  };
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use((req, res, next) => {
    if (!rp) return res.status(503).json({ message: 'Acceso no disponible.' });
    // Unversioned 6A clients speak revision 1. Reject unknown contracts before side effects.
    if ((req.get('x-oberon-contract') ?? '1') !== '1')
      return res.status(412).json({ message: 'Actualizá el portal para continuar.' });
    if (
      req.method !== 'POST' ||
      (crmOrigin && !res.locals.facilitator) ||
      req.get('origin') !== (res.locals.facilitator?.origin ?? rp.origin) ||
      req.get('x-oberon-request') !== '1' ||
      !req.is('application/json') ||
      req.get('sec-fetch-site') === 'cross-site'
    )
      throw denied();
    next();
  });
  const ordinary = express.json({ limit: '32kb' });
  const education = express.json({ limit: '288kb', inflate: false });
  router.use(rateLimit({ ...limited, limit: 120 }), (req, res, next) => {
    const path = req.path.slice(1);
    if (
      (classActions.includes(path) || path.startsWith('learning')) &&
      req.get('content-encoding') &&
      req.get('content-encoding') !== 'identity'
    )
      return res.sendStatus(415);
    return (
      ['classcreate', 'classsave', 'classresolve', 'classregister', 'classcancel'].includes(path)
        ? education
        : ordinary
    )(req, res, next);
  });
  router.use(
    ['/login', '/begin', '/finish', '/learningverify', '/learningfinish', '/resume'],
    rateLimit(limited),
  );
  router.use(
    '/login',
    rateLimit({
      ...limited,
      limit: 8,
      keyGenerator: (req) =>
        digest(
          String(req.body?.email ?? '')
            .trim()
            .toLowerCase(),
        ).toString('hex'),
    }),
  );
  router.post(
    '/:action',
    (req, res, next) => {
      if (
        req.params.action === 'admin' ||
        (req.get('x-oberon-context') === 'crm' &&
          !['logout', 'reclaim'].includes(req.params.action))
      )
        return crmGuard(req, res, next);
      next();
    },
    (_req, res, next) =>
      res.locals.facilitator ? facilitatorContext.run(res.locals.facilitator, next) : next(),
    async (req, res) => {
      if (!rp) throw denied();
      const ceremony = { ...rp, origin: facilitatorContext.getStore()?.origin ?? rp.origin };
      const tab = z.uuid().parse(req.get('x-oberon-tab'));
      const ownerCookie = prefix + 'owner_' + tab,
        browserCookie = prefix + 'browser_' + tab;
      const personalCookie = prefix + 'personal_' + tab;
      const resumeCookie = prefix + 'resume_' + tab;
      const personal = cookie(req, personalCookie),
        actor = cookie(req, ownerCookie),
        browser = cookie(req, browserCookie);
      const proof = req.get('x-oberon-authority') ?? '';
      const delegated = req.get('x-oberon-delegation');
      const action = req.params.action;
      const crm: PaymentAuthority | undefined = res.locals.paymentAuthority;
      const maintenance = ['learningadmin', 'learningverify', 'learningfinish'].includes(action);
      if (
        maintenance &&
        (crm?.kind !== 'identity' ||
          delegated ||
          !crmOrigin ||
          req.get('host') !== new URL(crmOrigin).host ||
          req.get('origin') !== crmOrigin ||
          req.get('x-oberon-context') !== 'crm')
      )
        throw denied();
      if (action === 'learningadmin') {
        if (crm?.kind !== 'identity') throw denied();
        const authority = { kind: 'admin' as const, token: actor, proof, crm };
        const { command, input } = z
          .strictObject({ command: z.string(), input: z.unknown() })
          .parse(req.body);
        if (
          ['register', 'cancel', 'mutate', 'recover'].includes(command) &&
          req.get('x-oberon-learning') !== '2'
        )
          return res.sendStatus(412);
        switch (command) {
          case 'register':
          case 'cancel':
            return res.json(await resolveLearningIntent(authority, input, command));
          case 'download': {
            const file = await readLearningPdf(authority, input);
            return res.attachment(file.filename).type('application/pdf').send(file.bytes);
          }
          case 'backup':
            if (input !== null) throw denied();
            return sendLearningBackup(authority, res);
          case 'identity':
            return res.json(
              await atomic(async (db) => {
                await crmBinding(db, crm, crm.owner);
                await owner(db, crm.owner);
                const [identity] = await query<{ display_name: string }>(
                  'SELECT display_name FROM identity_users WHERE id=?',
                  [crm.owner],
                  db,
                );
                if (!identity) throw denied();
                return { id: crm.owner, name: identity.display_name };
              }, false),
            );
          case 'check':
            return res.json(await learningVerification(authority));
          case 'list':
            return res.json(await listLearning(authority, input));
          case 'history':
            return res.json(await learningHistory(authority, input));
          case 'version':
            return res.json(await learningVersion(authority, input));
          case 'resolve':
            return res.json(await resolveLearningIntent(authority, input));
          case 'recover':
            return res.json(await recoverLearning(authority, input));
          case 'inspect':
            return res.json(await inspectLearning(authority, input));
          case 'mutate': {
            const parsed = learningRequest.parse(input);
            if (
              !['block', 'unblock', 'delete', 'restore', 'checkpoint'].includes(
                parsed.mutation.kind,
              )
            )
              throw denied();
            return res.json(await mutateLearning(authority, parsed));
          }
          default:
            throw denied();
        }
      }
      if (
        crm &&
        !maintenance &&
        !['available', 'begin', 'finish', 'admin', 'profiles', 'operation'].includes(action)
      )
        throw denied();
      if (
        delegated &&
        (proof ||
          !['activity', 'agenda', 'delegate', 'notifications', ...classActions].includes(action))
      )
        throw denied();
      if (action === 'notifications' || action === 'inbox') {
        if (crm || req.get('x-oberon-context') || !res.locals.facilitator) throw denied();
        if (action === 'notifications') {
          return res.json(
            await facilitatorNotifications(
              delegated || proof ? actor : personal,
              delegated ?? null,
              proof,
              req.body,
            ),
          );
        }
        const credentials = portalBrowserCredentials(req);
        if (
          actor ||
          personal ||
          proof ||
          delegated ||
          credentials.crmTokens.length ||
          credentials.legacyPresent ||
          credentials.portalTokens.length !== 1 ||
          !req.headers.cookie
            ?.split(';')
            .some((part) => part.trim().startsWith('__Host-prisma_portal='))
        )
          throw denied();
        const installation =
          credentials.installation ??
          (req.body?.kind === 'pushStatus' ? randomBytes(32).toString('hex') : undefined);
        const result = await participantNotifications(
          credentials.portalTokens[0],
          req.body,
          installation,
        );
        if (
          installation &&
          ((!credentials.installation && req.body?.kind === 'pushStatus') ||
            req.body?.kind === 'subscribe')
        )
          res.cookie(installationCookie, installation, {
            httpOnly: true,
            secure: true,
            sameSite: 'strict',
            path: '/',
            maxAge: consentLifetime,
          });
        return res.json(result);
      }
      if (classActions.includes(action)) {
        if (crm || req.get('x-oberon-context')) throw denied();
        const authority = {
          kind: 'facilitator' as const,
          token: delegated || proof ? actor : personal,
          delegation: delegated ?? null,
          proof,
        };
        if (action === 'classhistory') return res.json(await learningHistory(authority, req.body));
        if (action === 'classversion') return res.json(await learningVersion(authority, req.body));
        if (action === 'classresolve')
          return res.json(await resolveLearningIntent(authority, req.body));
        if (action === 'classlist' || action === 'classtrash') {
          const input = activityInput.extend({ after: learningId.optional() }).parse(req.body);
          return res.json(
            await listLearning(authority, { ...input, deleted: action === 'classtrash' }),
          );
        }
        if (action === 'classdetail') {
          const { activity, id, comparing } = activityInput
            .extend({ id: learningId, comparing: z.boolean().optional() })
            .parse(req.body);
          return res.json(await readLearningDraft(authority, activity, id, comparing));
        }
        if (action === 'classreceipt') {
          const { activity, operation } = activityInput
            .extend({ operation: learningId })
            .parse(req.body);
          const receipt = await resolveLearning(authority, activity, operation);
          return res.json(receipt?.[0] ?? null);
        }
        if (req.get('x-oberon-learning') !== '2') return res.sendStatus(412);
        if (action === 'classupload')
          return res.json(await beginLearningPdf(authority, req.body, req.get('origin')!));
        if (action === 'classfinish')
          return res.json(await confirmLearningPdf(authority, req.body));
        if (action === 'classdownload') {
          const file = await readLearningPdf(authority, req.body);
          return res.attachment(file.filename).type('application/pdf').send(file.bytes);
        }
        if (action === 'classregister' || action === 'classcancel')
          return res.json(
            await resolveLearningIntent(
              authority,
              req.body,
              action === 'classregister' ? 'register' : 'cancel',
            ),
          );
        const input = learningRequest.parse(req.body);
        if (action !== 'class' + input.mutation.kind) throw denied();
        return res.json(await mutateLearning(authority, input));
      }
      if (action === 'logout') {
        const kind = z.enum(['personal', 'owner']).parse(req.body?.kind);
        if (kind === 'owner' ? !actor && !browser : !personal) return res.json({ ok: true });
        await logout(kind === 'owner' ? actor : personal, kind, browser);
        res.clearCookie(kind === 'owner' ? ownerCookie : personalCookie, options);
        if (kind === 'owner') res.clearCookie(browserCookie, options);
        if (kind === 'personal') res.clearCookie(resumeCookie, options);
        return res.json({ ok: true });
      }
      if (action === 'reclaim') {
        const contexts = z
          .strictObject({
            contexts: z
              .array(z.string().regex(/^[0-9a-f]{64}$/))
              .min(1)
              .max(6),
          })
          .parse(req.body).contexts;
        const presented = new Map(
          cookieContexts(req, prefix).map((id) => [digest(id).toString('hex'), id]),
        );
        const targets = [...new Set(contexts)].map((fingerprint) => {
          const id = presented.get(fingerprint);
          if (!id || id === tab) throw denied();
          return id;
        });
        for (const id of targets) {
          const names = ['personal', 'owner', 'browser'].map((kind) => prefix + kind + '_' + id);
          const [personalToken, ownerToken, browserToken] = names.map((name) => cookie(req, name));
          if (ownerToken || browserToken) await logout(ownerToken, 'owner', browserToken);
          if (personalToken) await logout(personalToken, 'personal');
          for (const name of names) res.clearCookie(name, options);
          if (cookie(req, prefix + 'resume_' + id))
            res.clearCookie(prefix + 'resume_' + id, options);
        }
        return res.json({ ok: true });
      }
      if (
        ['login', 'begin', 'finish', 'learningverify', 'learningfinish'].includes(action) &&
        !personal &&
        !actor &&
        !browser
      ) {
        const contexts = cookieContexts(req, prefix);
        if (contexts.length >= 6) {
          return res.status(429).json({
            code: 'FACILITATOR_CONTEXT_LIMIT',
            contexts: contexts.slice(0, 6).map((id) => digest(id).toString('hex')),
          });
        }
      }
      if (!maintenance) await atomic(async () => undefined);
      switch (action) {
        case 'available':
          return res.json({ available: true });
        case 'login': {
          const hadResume = !!cookie(req, resumeCookie);
          const token = await login(req.body, personal);
          res.cookie(personalCookie, token, { ...options, maxAge: 8 * 3600000 });
          if (hadResume) res.clearCookie(resumeCookie, options);
          return res.json({ ok: true });
        }
        case 'resume': {
          if (actor || browser || proof) throw denied();
          const command = resumeCommand.parse(req.body);
          if (command.kind === 'link') {
            const linked = await linkPersonalResume(personal);
            res.cookie(resumeCookie, linked.resume, {
              ...options,
              expires: new Date(linked.expiresAt),
            });
            return res.json({ ok: true });
          }
          if (personal || cookie(req, resumeCookie)) throw denied();
          const contexts = cookieContexts(req, prefix);
          if (contexts.length > 6) throw denied();
          const candidates = contexts
            .filter((id) => id !== tab)
            .flatMap((id) => {
              const candidate = cookie(req, prefix + 'personal_' + id);
              const resume = cookie(req, prefix + 'resume_' + id);
              return candidate ? [{ tab: id, personal: candidate, resume }] : [];
            });
          if (command.kind === 'locate') return res.json(await locatePersonalResume(candidates));
          const rotated = await rotatePersonalResume(candidates, command.context);
          const expires = new Date(rotated.expiresAt);
          res.clearCookie(prefix + 'personal_' + rotated.previousTab, options);
          res.clearCookie(prefix + 'resume_' + rotated.previousTab, options);
          res.cookie(personalCookie, rotated.personal, { ...options, expires });
          res.cookie(resumeCookie, rotated.resume, { ...options, expires });
          return res.json({ ok: true });
        }
        case 'password':
          await changePassword(personal, req.body);
          res.clearCookie(personalCookie, options);
          if (cookie(req, resumeCookie)) res.clearCookie(resumeCookie, options);
          return res.json({ ok: true });
        case 'learningverify':
        case 'begin': {
          const payload =
            maintenance && crm?.kind === 'identity' && req.body?.value === undefined
              ? { ...req.body, value: crm.owner }
              : req.body;
          const input = z
            .strictObject({
              kind: z.enum(['register', 'verify']),
              value: z.string().min(1).max(128),
              recovery: z.array(z.uuid()).max(8).optional(),
            })
            .parse(payload);
          if (maintenance && (input.kind !== 'verify' || input.value !== crm?.owner))
            throw denied();
          const binding = browser || secret();
          const result = await begin(
            ceremony,
            input.kind,
            maintenance && crm?.kind === 'identity' ? crm.owner : input.value,
            binding,
            crm,
            input.recovery,
            maintenance ? actor : undefined,
          );
          if ('challenge' in result)
            res.cookie(browserCookie, binding, { ...options, maxAge: 120000 });
          return res.json(result);
        }
        case 'learningfinish':
        case 'finish': {
          if (!browser) throw denied();
          const input = z
            .strictObject({
              kind: z.enum(['register', 'verify']),
              challenge: z.string().max(256),
              response: z.unknown(),
              operation: z.uuid().optional(),
            })
            .parse(req.body);
          if (maintenance && input.kind !== 'verify') throw denied();
          const result = await finish(
            ceremony,
            input.kind,
            input.challenge,
            browser,
            actor,
            input.response,
            crm,
            input.operation,
            maintenance,
          );
          if (result.token) {
            const validity =
              maintenance && crm
                ? await learningVerification({
                    kind: 'admin',
                    token: result.token,
                    proof: result.proof!,
                    crm,
                  })
                : {};
            res.cookie(ownerCookie, result.token, { ...options, maxAge: 3600000 });
            return res.json({
              proof: result.proof,
              ...validity,
              ...(maintenance ? { owner: crm?.owner } : {}),
            });
          }
          return res.json({ registered: true });
        }
        case 'admin':
          if (!crm) throw denied();
          return res.json(await administer(actor, req.body, proof, crm));
        case 'operation': {
          const { scope, operation, cancel } = z
            .strictObject({
              scope: z.enum(['admin', 'personal', 'delegation', 'key']),
              operation: z.uuid(),
              cancel: z.boolean().optional(),
            })
            .parse(req.body);
          if ((scope === 'admin' && !crm) || (crm && ['personal', 'delegation'].includes(scope)))
            throw denied();
          return res.json(
            await atomic(async (db) => {
              const current =
                scope === 'personal'
                  ? await session(db, personal, 'personal')
                  : await reinforced(db, actor, proof, crm);
              if (scope === 'admin') await privileged(db, current);
              const cancelled = scope + '.cancelled';
              const eventId = mutationOperation(current.user_id, scope, operation);
              const [event] = await query<{ event: string; actor_id: string }>(
                'SELECT event,actor_id FROM facilitator_events WHERE operation_id=? FOR UPDATE',
                [eventId],
                db,
              );
              if (event) {
                const prefix = {
                  admin: 'profile.',
                  personal: 'password.',
                  delegation: 'delegation.',
                  key: 'key.',
                }[scope];
                if (
                  event.actor_id !== current.user_id ||
                  !(event.event === cancelled || event.event.startsWith(prefix))
                )
                  throw denied();
                return { state: event.event === cancelled ? 'cancelled' : 'confirmed' };
              }
              if (!cancel) return { state: 'unknown' };
              await audit(db, current.user_id, cancelled, current.user_id, null, null, eventId);
              return { state: 'cancelled' };
            }),
          );
        }
        case 'profiles':
          return res.json(
            await atomic(async (db) => {
              const current = await privileged(db, await reinforced(db, actor, proof, crm));
              if (!crm && !(await owner(db, current.user_id)).can_delegate) throw denied();
              return {
                profiles: await query(
                  'SELECT p.user_id,u.display_name,p.instructor_id,p.suspended FROM facilitator_profiles p JOIN identity_users u ON u.id=p.user_id ORDER BY u.display_name',
                  [],
                  db,
                ),
                instructors: !crm
                  ? []
                  : await query(
                      'SELECT id,name FROM instructors WHERE active=1 ORDER BY name',
                      [],
                      db,
                    ),
                activities: await query(
                  'SELECT id,name FROM activities WHERE active=1 ORDER BY name',
                  [],
                  db,
                ),
                assignments: await query(
                  `SELECT f.user_id,f.activity_id FROM facilitator_assignments f
                 JOIN facilitator_profiles p ON p.user_id=f.user_id
                 JOIN instructors i ON i.id=p.instructor_id
                 JOIN identity_users u ON u.id=f.user_id
                 JOIN identity_user_roles r ON r.user_id=u.id AND r.role='facilitator'
                 WHERE f.enabled=1 AND (? OR (i.active=1 AND u.status='enabled'))`,
                  [!!crm],
                  db,
                ),
                sessions: !crm
                  ? []
                  : await query(
                      "SELECT id,user_id,expires_at FROM facilitator_sessions WHERE kind='personal' AND revoked_at IS NULL AND expires_at>UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000",
                      [],
                      db,
                    ),
                delegations: !crm
                  ? []
                  : await query(
                      'SELECT d.id,d.user_id,d.activity_id FROM facilitator_delegations d JOIN facilitator_sessions s ON s.id=d.session_id JOIN facilitator_assignments a ON a.user_id=d.user_id AND a.activity_id=d.activity_id AND a.enabled=1 AND a.revision=d.assignment_revision WHERE d.revoked_at IS NULL AND s.revoked_at IS NULL AND d.expires_at>UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000',
                      [],
                      db,
                    ),
              };
            }),
          );
        case 'delegate': {
          const command = delegationCommand.parse(req.body);
          if (command.kind !== 'start' && delegated !== command.id) throw denied();
          return res.json(await changeDelegation(actor, command, proof));
        }
        case 'me':
          return res.json(
            await atomic(async (db) => {
              const s = await session(db, personal, 'personal');
              return {
                user: s.user_id,
                activities: await query(
                  'SELECT a.id,a.name FROM facilitator_assignments f JOIN activities a ON a.id=f.activity_id WHERE f.user_id=? AND f.enabled=1 AND a.active=1 ORDER BY a.name',
                  [s.user_id],
                  db,
                ),
              };
            }),
          );
        case 'workspace':
          z.strictObject({}).parse(req.body);
          return res.json(await workspaceProfile(personal, actor, proof));
        case 'agenda': {
          const { activity } = z
            .strictObject({ activity: z.number().int().positive() })
            .parse(req.body);
          return res.json(
            await withActivity(
              delegated || proof ? actor : personal,
              delegated ?? null,
              activity,
              (db, scope) => facilitatorAgenda(db, scope.effective, scope.activity),
              proof,
            ),
          );
        }
        case 'activity': {
          const activity = z.number().int().positive().parse(req.body?.activity);
          return res.json(
            await withActivity(
              delegated ? actor : personal,
              delegated ?? null,
              activity,
              async (db, scope) => {
                const [row] = await query<{ name: string; display_name: string }>(
                  'SELECT a.name,u.display_name FROM activities a JOIN identity_users u ON u.id=? WHERE a.id=?',
                  [scope.effective, activity],
                  db,
                );
                return { ...scope, ...row };
              },
            ),
          );
        }
        default:
          return res.sendStatus(404);
      }
    },
  );
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    const type = (error as { type?: string })?.type;
    if (type === 'entity.too.large') {
      res.sendStatus(413);
      return;
    }
    if (type === 'entity.parse.failed') {
      res.sendStatus(400);
      return;
    }
    const code = (error as { code?: string })?.code;
    const status =
      error instanceof AppError
        ? error.status
        : error instanceof z.ZodError
          ? 422
          : code === 'ER_DUP_ENTRY'
            ? 409
            : 503;
    res.status(status).json({
      message:
        status === 401
          ? 'Correo o contraseña incorrectos.'
          : status === 409
            ? 'Operación duplicada o datos en conflicto.'
            : status === 503
              ? 'Servicio no disponible. Verificá el resultado antes de reintentar.'
              : 'Solicitud no autorizada o inválida.',
    });
  };
  router.use(errors);
  router.use((_req, res) => res.sendStatus(404));
  return router;
}
