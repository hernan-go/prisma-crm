import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { claimTab, contextFingerprint, reclaimTabs, tabFingerprint, uuid } from './facilitator-tab';
import {
  forgetIntent,
  pendingEnrollments,
  pendingIntent,
  reserveIntent,
  type MutationScope,
  type Pending,
} from './facilitator-intents';
import { protectTransition, TransitionBusy } from './portal/updates';
import {
  canRememberOwner,
  readRememberedOwner,
  saveRememberedOwner,
} from './portal/remembered-owner';
import { FacilitatorWorkspace } from './portal/FacilitatorWorkspace';
import { readFacilitatorTheme } from './portal/facilitator-theme';
import type {
  FacilitatorAgenda,
  FacilitatorWorkspaceProfile,
} from '../shared/facilitator-workspace';

import './facilitator-access.css';

type Item = { id: number; name: string };
type Directory = {
  profiles: { user_id: string; display_name: string; suspended: number }[];
  instructors: Item[];
  activities: Item[];
  assignments: { user_id: string; activity_id: number }[];
  delegations: { id: string; user_id: string; activity_id: number }[];
  sessions: { id: string; user_id: string; expires_at: number }[];
};
type OperationState = { state: 'unknown' | 'confirmed' | 'cancelled' };
type WindowInfo = {
  id: string;
  expiresAt: number;
  warnAt: number;
  activity: number;
  name: string;
  user: string;
  displayName: string;
  activityName: string;
};
const ready = new Map<boolean, Promise<unknown>>();
export async function facilitatorRequest<T>(
  administration: boolean,
  action: string,
  body: unknown,
  proof = '',
  delegation = '',
  beforeDispatch?: () => void,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Oberon-Request': '1',
    'X-Oberon-Contract': '1',
    'X-Oberon-Tab': await claimTab(
      administration && action.startsWith('learning') ? 'learning' : administration,
    ),
  };
  if (action.startsWith('class') || action === 'learningadmin') headers['X-Oberon-Learning'] = '2';
  if (administration) headers['X-Oberon-Context'] = 'crm';
  if (proof) headers['X-Oberon-Authority'] = proof;
  if (delegation) headers['X-Oberon-Delegation'] = delegation;
  const fetchRequest = (route = action, payload = body) => {
    beforeDispatch?.();
    return fetch('/api/facilitators/' + route, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      cache: 'no-store',
      credentials: 'same-origin',
    });
  };
  const response = ['login', 'begin', 'finish', 'learningverify', 'learningfinish'].includes(action)
    ? await navigator.locks.request('oberon:facilitator:cookies', async () => {
        const first = await fetchRequest();
        if (first.status !== 429) return first;
        const limit = await first
          .clone()
          .json()
          .catch(() => null);
        if (
          limit?.code !== 'FACILITATOR_CONTEXT_LIMIT' ||
          !Array.isArray(limit.contexts) ||
          limit.contexts.length > 6
        )
          return first;
        const presented: unknown[] = limit.contexts;
        const contexts = presented.filter(
          (id): id is string => typeof id === 'string' && contextFingerprint.test(id),
        );
        let reclaimed = false;
        await reclaimTabs([...new Set(contexts)], async (orphaned) => {
          const result = await fetchRequest('reclaim', { contexts: orphaned });
          reclaimed = result.ok;
        });
        return reclaimed ? fetchRequest() : first;
      })
    : await fetchRequest();
  if (!response.ok) throw new RequestFailure(response.status);
  if (
    (action === 'classdownload' || action === 'learningadmin') &&
    response.headers.get('content-type')?.split(';')[0] === 'application/pdf'
  )
    return response.blob() as Promise<T>;
  if (
    action === 'learningadmin' &&
    response.headers.get('content-type')?.split(';')[0] === 'application/zip'
  )
    return response.blob() as Promise<T>;
  return response.json();
}
class RequestFailure extends Error {
  constructor(readonly status: number) {
    super('Solicitud rechazada o sin confirmar.');
  }
}
function temporarilyUnavailable(error: unknown) {
  return (
    !(error instanceof RequestFailure) ||
    error.status === 408 ||
    error.status === 429 ||
    error.status >= 500
  );
}
function workspaceScope(profile?: FacilitatorWorkspaceProfile) {
  return JSON.stringify([
    profile?.user,
    profile?.canDelegate,
    !!profile?.pdfMaterials,
    profile?.activities.map(({ id }) => id).sort((left, right) => left - right),
  ]);
}
function choices(items: Item[]) {
  return items.map((item) => (
    <option key={item.id} value={item.id}>
      {item.name}
    </option>
  ));
}
export function FacilitatorAccess({ administration = false }: { administration?: boolean }) {
  const send = useCallback(
    <T,>(action: string, body: unknown, proof = '', delegation = '') =>
      facilitatorRequest<T>(administration, action, body, proof, delegation),
    [administration],
  );
  const [pending, setPending] = useState<Pending>();
  const [cancellable, setCancellable] = useState<string>();
  const busyRef = useRef(false);
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'error'>('loading');
  const [availabilityAttempt, retryAvailability] = useState(0);
  const [proof, setProof] = useState('');
  const [directory, setDirectory] = useState<Directory>();
  const [selected, select] = useState('');
  const [personal, setPersonal] = useState<FacilitatorWorkspaceProfile>();
  const [ownerWorkspace, setOwnerWorkspace] = useState<FacilitatorWorkspaceProfile>();
  const [learningOffline, setLearningOffline] = useState(false);
  const [revalidating, renderRevalidation] = useState(false);
  const validationPending = useRef(false);
  const setRevalidating = useCallback((value: boolean) => {
    validationPending.current = value;
    renderRevalidation(value);
  }, []);
  const [agenda, setAgenda] = useState({ revision: 0, invalidatedAt: 0 });
  const refreshAgenda = useCallback((invalidate = false) => {
    setAgenda(({ revision, invalidatedAt }) => ({
      revision: revision + 1,
      invalidatedAt: invalidate ? revision + 1 : invalidatedAt,
    }));
  }, []);

  const rememberAvailable = canRememberOwner(administration);
  const [rememberedOwner, setRememberedOwner] = useState(() =>
    rememberAvailable ? readRememberedOwner() : '',
  );
  const [ownerInput, setOwnerInput] = useState(rememberedOwner);
  const [remember, setRemember] = useState(!!rememberedOwner);
  const [ownerId, setOwnerId] = useState('');

  const [delegated, renderDelegated] = useState<WindowInfo>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const workspaceProfile = proof ? ownerWorkspace : personal;
  const profileScope = workspaceScope(workspaceProfile);
  const activeProfile = delegated ?? workspaceProfile;
  const workspaceKey = JSON.stringify([
    delegated
      ? [delegated.user, delegated.id, delegated.activity, !!workspaceProfile?.pdfMaterials]
      : profileScope,
    !!proof,
    ownerId,
  ]);
  const authorityKey = useMemo(() => ({ workspaceId: crypto.randomUUID() }), [workspaceKey, proof]);
  const authority = useRef({ key: authorityKey, expiry: 0, offline: true });
  useLayoutEffect(() => {
    authority.current = {
      key: authorityKey,
      expiry: activeProfile?.expiresAt ?? 0,
      offline: learningOffline,
    };
    return () => {
      authority.current.expiry = 0;
    };
  }, [authorityKey, activeProfile?.expiresAt, learningOffline]);
  const currentAuthority = useCallback(
    () => authority.current.key === authorityKey && Date.now() < authority.current.expiry,
    [authorityKey],
  );
  const canOperate = useCallback(
    () =>
      currentAuthority() &&
      !authority.current.offline &&
      !validationPending.current &&
      !busyRef.current &&
      navigator.onLine,
    [currentAuthority],
  );
  const assertCanDispatch = useCallback(() => {
    if (!currentAuthority()) throw new RequestFailure(403);
    if (!canOperate()) throw new RequestFailure(503);
  }, [canOperate, currentAuthority]);
  const learning = useCallback(
    async <T,>(action: string, body: unknown) => {
      assertCanDispatch();
      const result = await facilitatorRequest<T>(
        administration,
        action,
        body,
        delegated ? '' : proof,
        delegated?.id,
        assertCanDispatch,
      );
      if (!currentAuthority()) throw new RequestFailure(403);
      return result;
    },
    [administration, assertCanDispatch, currentAuthority, proof, delegated?.id],
  );
  const loadAgenda = useCallback(
    (activity: number) => learning<FacilitatorAgenda>('agenda', { activity }),
    [learning],
  );
  // Transfer the already acquired write lease without a gap when work leaves
  // a delegation or an uncertain outcome. React rendering is not the barrier.
  const retained = useRef<(() => void) | undefined>(undefined);
  const delegatedRef = useRef<WindowInfo | undefined>(undefined);
  const uncertain = useRef(false);
  const resumeAttempted = useRef(false);
  function releaseIfSafe() {
    if (delegatedRef.current || uncertain.current) return;
    retained.current?.();
    retained.current = undefined;
  }
  function setDelegated(value: WindowInfo | undefined) {
    delegatedRef.current = value;
    renderDelegated(value);
    setRevalidating(false);
    releaseIfSafe();
  }
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      retained.current?.();
      retained.current = undefined;
    };
  }, []);
  useEffect(() => {
    let active = true;
    async function initialize() {
      const release = administration ? undefined : await protectTransition('write', true);
      try {
        if (!active) return;
        let init = ready.get(administration);
        if (!init) {
          init = send('logout', { kind: 'owner' });
          ready.set(administration, init);
        }
        try {
          await init;
        } catch (error) {
          if (active && release && (!(error instanceof RequestFailure) || error.status >= 500)) {
            uncertain.current = true;
            retained.current = release;
          }
          throw error;
        }
        await send('available', {});
        if (!active) return;
        if (!administration) {
          const prior = sessionStorage.getItem('oberon:facilitator:portal-personal');
          const readWorkspace = () =>
            send<FacilitatorWorkspaceProfile>('workspace', {}).catch((error) => {
              if (error instanceof RequestFailure && [401, 403].includes(error.status))
                return undefined;
              throw error;
            });
          let result = await readWorkspace();
          if (!result && (prior === null || uuid.test(prior)) && !resumeAttempted.current) {
            const expected = prior === null ? null : await tabFingerprint(prior);
            result = await navigator.locks.request('oberon:facilitator:cookies', async () => {
              const located = await send<{ context: string | null }>('resume', {
                kind: 'locate',
              }).catch((error) => {
                if (error instanceof RequestFailure && [403, 404].includes(error.status))
                  return undefined;
                throw error;
              });
              const context = located?.context;
              if (!active || typeof context !== 'string' || !contextFingerprint.test(context))
                return;
              if (expected !== null && context !== expected) return;
              let restored: FacilitatorWorkspaceProfile | undefined;
              await reclaimTabs([context], async () => {
                if (!active) return;
                resumeAttempted.current = true;
                try {
                  await send('resume', { kind: 'rotate', context });
                } catch (error) {
                  if (error instanceof RequestFailure && error.status === 403) return;
                  // The response may be lost after commit. Check the new context once.
                  try {
                    restored = await readWorkspace();
                  } catch {
                    uncertain.current = true;
                    retained.current = release;
                    throw error;
                  }
                  if (!restored && active)
                    setMessage('No pudimos recuperar la sesión. Volvé a ingresar.');
                  return;
                }
                restored = await readWorkspace();
              });
              return restored;
            });
          }
          if (!active) return;
          if (result) {
            sessionStorage.setItem('oberon:facilitator:portal-personal', 'active');
            setPersonal(result);
            uncertain.current = false;
            if (retained.current !== release) {
              retained.current?.();
              retained.current = undefined;
            }
          } else if (prior !== null) {
            setMessage(
              prior === 'active'
                ? 'Tu sesión personal venció o fue revocada. Volvé a ingresar.'
                : 'No pudimos recuperar la sesión. Volvé a ingresar.',
            );
          }
        }
        setAvailability('ready');
      } finally {
        if (retained.current !== release) release?.();
      }
    }
    void initialize().catch(() => {
      ready.delete(administration);
      if (active) setAvailability('error');
    });
    return () => {
      active = false;
    };
  }, [administration, availabilityAttempt, send]);
  const personalId = personal?.user ?? '';
  const verifiedOwner = proof ? ownerId : '';
  const ownerScope = administration ? 'admin' : 'delegation';
  const loadPending = useCallback(() => {
    setPending(
      pendingIntent('personal', personalId) ??
        pendingIntent(ownerScope, verifiedOwner) ??
        pendingIntent('key', verifiedOwner),
    );
  }, [personalId, ownerScope, verifiedOwner]);
  useEffect(() => {
    loadPending();
    window.addEventListener('storage', loadPending);
    return () => window.removeEventListener('storage', loadPending);
  }, [loadPending]);
  useEffect(() => {
    if (!delegated) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [delegated]);
  useEffect(() => {
    if (!delegated) return;
    let active = true;
    let checking = false;
    const isCurrent = () => active && authority.current.key === authorityKey;
    const check = async () => {
      if (
        !isCurrent() ||
        checking ||
        busyRef.current ||
        document.visibilityState === 'hidden' ||
        Date.now() >= delegated.expiresAt
      )
        return;
      checking = true;
      setRevalidating(true);
      try {
        await send('activity', { activity: delegated.activity }, '', delegated.id);
        if (isCurrent() && Date.now() < delegated.expiresAt) {
          setLearningOffline(false);
          refreshAgenda();
        }
      } catch (error) {
        if (isCurrent()) {
          if (temporarilyUnavailable(error) && Date.now() < delegated.expiresAt) {
            authority.current.offline = true;
            setLearningOffline(true);
            refreshAgenda(true);
            return;
          }
          if (!(error instanceof RequestFailure) || error.status >= 500) uncertain.current = true;
          authority.current.expiry = 0;
          setDelegated(undefined);
          setOwnerWorkspace(undefined);
          setDirectory(undefined);
          setProof('');
          setMessage('La delegación ya no está disponible. Volvé a verificar tu identidad.');
        }
      } finally {
        checking = false;
        if (isCurrent()) setRevalidating(false);
      }
    };
    const resume = () => {
      void check();
    };
    const expiryTimer = window.setTimeout(
      () => {
        if (!isCurrent()) return;
        active = false;
        authority.current.expiry = 0;
        setDelegated(undefined);
        setDirectory(undefined);
        setOwnerWorkspace(undefined);
        setProof('');
        setMessage('La delegación venció. Volvé a verificar tu identidad.');
      },
      Math.max(0, delegated.expiresAt - Date.now()),
    );
    const timer = window.setInterval(check, 30000);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.clearTimeout(expiryTimer);
      window.clearInterval(timer);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [delegated, send, setRevalidating, refreshAgenda, authorityKey]);
  useEffect(() => {
    if (delegated || (!proof && !personalId)) return;
    let active = true;
    let checking = false;
    const expiry = !administration && (proof ? ownerWorkspace?.expiresAt : personal?.expiresAt);
    const isCurrent = () => active && authority.current.key === authorityKey;
    const check = async () => {
      if (
        !isCurrent() ||
        checking ||
        busyRef.current ||
        document.visibilityState === 'hidden' ||
        (expiry && Date.now() >= expiry)
      )
        return;
      checking = true;
      if (!administration) setRevalidating(true);
      try {
        if (administration && proof) {
          const result = await send<Directory>('profiles', {}, proof);
          if (isCurrent()) setDirectory(result);
        } else {
          const result = await send<FacilitatorWorkspaceProfile>('workspace', {}, proof);
          if (isCurrent() && (!expiry || Date.now() < expiry)) {
            const sameScope = workspaceScope(result) === profileScope;
            authority.current.expiry = sameScope
              ? Math.min(authority.current.expiry, result.expiresAt)
              : 0;
            setLearningOffline(false);
            (proof ? setOwnerWorkspace : setPersonal)(result);
            refreshAgenda();
          }
        }
      } catch (error) {
        if (isCurrent()) {
          if (!administration && temporarilyUnavailable(error) && Date.now() < (expiry || 0)) {
            authority.current.offline = true;
            setLearningOffline(true);
            refreshAgenda(true);
            return;
          }
          authority.current.expiry = 0;
          setProof('');
          setDirectory(undefined);
          setPersonal(undefined);
          setOwnerWorkspace(undefined);
          setMessage(
            error instanceof RequestFailure && [401, 403].includes(error.status)
              ? 'Tu sesión venció o fue revocada. Volvé a ingresar.'
              : 'No pudimos revalidar tu sesión. Volvé a verificar tu acceso.',
          );
        }
      } finally {
        checking = false;
        if (isCurrent() && !administration) setRevalidating(false);
      }
    };
    const resume = () => {
      void check();
    };
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    const timer = window.setInterval(check, 60000);
    const expiryTimer = expiry
      ? window.setTimeout(
          () => {
            if (!isCurrent()) return;
            active = false;
            authority.current.expiry = 0;
            setPersonal(undefined);
            setOwnerWorkspace(undefined);
            setDirectory(undefined);
            setProof('');
            setLearningOffline(false);
            setRevalidating(false);
            setMessage('Tu sesión venció. Volvé a ingresar.');
          },
          Math.max(0, expiry - Date.now()),
        )
      : undefined;
    return () => {
      active = false;
      window.clearTimeout(expiryTimer);
      window.clearInterval(timer);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [
    administration,
    proof,
    personalId,
    setRevalidating,
    refreshAgenda,
    profileScope,
    authorityKey,
    personal?.expiresAt,
    ownerWorkspace?.expiresAt,
    delegated,
    send,
  ]);
  async function run(work: () => Promise<string>) {
    if (!administration && activeProfile && !canOperate()) {
      setMessage('Esperá a que se confirme el acceso antes de continuar.');
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage('');
    let release: (() => void) | undefined;
    try {
      if (!administration) release = await protectTransition('write');
      if (!mounted.current) return;
      if (
        !administration &&
        activeProfile &&
        (!currentAuthority() || validationPending.current || authority.current.offline)
      )
        throw new TransitionBusy();
      setMessage(await work());
      uncertain.current = false;
    } catch (error) {
      if (error instanceof TransitionBusy) {
        setMessage(error.message);
        return;
      }
      if (error instanceof RequestFailure && error.status === 412) {
        setMessage('Versión incompatible. Guardá tus cambios y volvé a abrir el portal.');
        return;
      }
      if (!(error instanceof RequestFailure) || error.status >= 500) uncertain.current = true;
      setMessage('Operación sin confirmar. Revisá tu acceso y el resultado antes de reintentar.');
    } finally {
      if (
        mounted.current &&
        release &&
        (delegatedRef.current || uncertain.current) &&
        !retained.current
      ) {
        retained.current = release;
      } else release?.();
      releaseIfSafe();
      busyRef.current = false;
      setBusy(false);
    }
  }
  function form(work: (data: FormData) => Promise<string>) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const target = event.currentTarget;
      const data = new FormData(target);
      void run(() => {
        target.reset();
        return work(data);
      });
    };
  }
  async function refresh(authority: string) {
    const result = await send<Directory>('profiles', {}, authority);
    setDirectory(result);
  }
  async function authenticate(kind: 'register' | 'verify', value: string, persist = false) {
    if (kind === 'register') {
      const result = await send<
        { enrollmentUser: string } & (
          | Parameters<typeof startRegistration>[0]['optionsJSON']
          | { state: 'confirmed' | 'cancelled'; operation: string }
        )
      >('begin', { kind, value, recovery: pendingEnrollments() });
      const { enrollmentUser, ...optionsJSON } = result;
      const previous = pendingIntent('key', enrollmentUser);
      if ('state' in optionsJSON) {
        await clearPending({
          actor: enrollmentUser,
          scope: 'key',
          operation: optionsJSON.operation,
        });
        return optionsJSON.state === 'confirmed'
          ? 'Credencial registrada.'
          : 'Enrolamiento cancelado.';
      }
      const response = await startRegistration({ optionsJSON });
      await mutate('key', 'finish', { kind, challenge: optionsJSON.challenge, response }, '', '', {
        actor: enrollmentUser,
        previous,
      });
      return 'Credencial registrada. Verificá tu identidad para continuar.';
    }
    const optionsJSON = await send<Parameters<typeof startAuthentication>[0]['optionsJSON']>(
      'begin',
      { kind, value },
    );
    const response = await startAuthentication({ optionsJSON });
    const result = await send<{ proof: string }>('finish', {
      kind,
      challenge: optionsJSON.challenge,
      response,
    });
    setOwnerId(value.toLowerCase());
    setProof(result.proof);
    if (administration) await refresh(result.proof);
    else {
      const signedIn = await send<FacilitatorWorkspaceProfile>('workspace', {}, result.proof);
      setOwnerWorkspace(signedIn);
      setLearningOffline(false);
      if (signedIn.canDelegate) await refresh(result.proof);
    }

    if (rememberAvailable && persist && !updateRememberedOwner(value)) {
      return 'Identidad verificada. El dispositivo no permitió recordar el UUID.';
    }
    return 'Identidad verificada.';
  }
  async function clearPending(intent: Pending) {
    await forgetIntent(intent);
    loadPending();
    setCancellable(undefined);
  }
  async function mutate<T>(
    scope: MutationScope,
    action: string,
    input: Record<string, unknown>,
    authority = '',
    delegation = '',
    enrollment?: { actor: string; previous?: Pending },
  ) {
    const actor = enrollment?.actor ?? (scope === 'personal' ? personalId : verifiedOwner);
    const intent = await reserveIntent(scope, actor, enrollment?.previous);
    if (!enrollment || actor === verifiedOwner) setPending(intent);
    setCancellable(undefined);
    try {
      const result = await send<T>(
        action,
        { ...input, operation: intent.operation },
        authority,
        delegation,
      );
      await clearPending(intent);
      return result;
    } catch (error) {
      if (
        !enrollment?.previous &&
        error instanceof RequestFailure &&
        [401, 403, 412, 422, 429].includes(error.status)
      ) {
        await clearPending(intent);
      } else if (scope === 'personal') setPersonal(undefined);
      throw error;
    }
  }
  async function resolvePending(intent: Pending, cancel = false) {
    if (intent.actor !== (intent.scope === 'personal' ? personalId : verifiedOwner))
      throw Error('Falta verificar la identidad.');
    const result = await send<OperationState>(
      'operation',
      { scope: intent.scope, operation: intent.operation, cancel },
      intent.scope === 'personal' ? '' : proof,
    );
    if (result.state === 'unknown') {
      setCancellable(intent.operation);
      return 'Todavía no hay un resultado confirmado. Podés volver a consultar o cancelar la operación.';
    }
    if (intent.scope === 'delegation') {
      await send('logout', { kind: 'owner' });
      setDelegated(undefined);
      setDirectory(undefined);
      setProof('');
    }
    await clearPending(intent);
    if (intent.scope === 'admin' && proof) await refresh(proof);
    return result.state === 'confirmed' ? 'Operación confirmada.' : 'Operación cancelada.';
  }
  async function admin(input: Record<string, unknown>) {
    const result = await mutate<{ user: string }>('admin', 'admin', input, proof);
    await refresh(proof);
    select(result.user);
    return 'Cambio registrado.';
  }
  const profile = directory?.profiles.find((p) => p.user_id === selected);
  if (availability !== 'ready')
    return administration ? null : (
      <main className="facilitator-access fac-login" data-theme={readFacilitatorTheme()}>
        <h1>Portal de facilitadores</h1>
        {availability === 'loading' ? (
          <p role="status">Comprobando tu sesión…</p>
        ) : (
          <>
            <p role="alert">El acceso de facilitadores no está disponible.</p>
            <button
              onClick={() => {
                setAvailability('loading');
                retryAvailability((count) => count + 1);
              }}
            >
              Volver a comprobar
            </button>
          </>
        )}
      </main>
    );

  const pendingControl = (
    <>
      {pending && (
        <section aria-label="Operación pendiente">
          <p>Operación pendiente · {pending.operation}</p>
          <button onClick={() => void run(() => resolvePending(pending))}>
            Consultar resultado
          </button>
          {cancellable === pending.operation && (
            <button onClick={() => void run(() => resolvePending(pending, true))}>
              Cancelar si sigue sin confirmar
            </button>
          )}
        </section>
      )}
    </>
  );
  const personalControls = (
    <fieldset disabled={busy} className="fac-controls" aria-label="Sesión personal">
      <details className="fac-security">
        <summary>Seguridad · cambiar contraseña</summary>
        <form
          onSubmit={form(async (d) => {
            await mutate('personal', 'password', {
              current: d.get('current'),
              password: d.get('password'),
            });
            setPersonal(undefined);
            sessionStorage.removeItem('oberon:facilitator:portal-personal');
            return 'Contraseña actualizada. Volvé a ingresar.';
          })}
        >
          <label>
            Contraseña actual
            <input name="current" type="password" autoComplete="current-password" required />
          </label>
          <label>
            Nueva contraseña
            <input
              name="password"
              type="password"
              minLength={12}
              autoComplete="new-password"
              required
            />
          </label>
          <button>Cambiar contraseña</button>
        </form>
      </details>
      <h3>Cierre de sesión</h3>
      <button
        onClick={() =>
          void run(async () => {
            await send('logout', { kind: 'personal' });
            setPersonal(undefined);
            sessionStorage.removeItem('oberon:facilitator:portal-personal');
            return 'Sesión cerrada.';
          })
        }
      >
        Cerrar sesión
      </button>
    </fieldset>
  );
  const loginForm = (
    <form
      onSubmit={form(async (d) => {
        await send('login', Object.fromEntries(d));
        setPersonal(await send<FacilitatorWorkspaceProfile>('workspace', {}));
        setLearningOffline(false);
        sessionStorage.setItem('oberon:facilitator:portal-personal', 'active');
        try {
          await send('resume', { kind: 'link' });
        } catch {
          return 'No pudimos guardar la reanudación en este navegador.';
        }
        return '';
      })}
    >
      <label>
        Correo
        <input type="email" name="email" autoComplete="username" required />
      </label>
      <label>
        Contraseña
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      <button>Ingresar</button>
    </form>
  );
  const delegationBanner = delegated && (
    <fieldset disabled={busy} className="fac-controls" aria-label="Control delegado">
      <section>
        <h3>Control delegado · {delegated.name}</h3>
        <p>Vence a las {new Date(delegated.expiresAt).toLocaleTimeString()}.</p>
        {now >= delegated.warnAt && (
          <p role="alert">
            {now >= delegated.expiresAt ? 'Ventana vencida.' : 'Quedan dos minutos o menos.'}
          </p>
        )}
        <button
          data-renew-delegation
          disabled={learningOffline || revalidating || now >= delegated.expiresAt}
          onClick={() =>
            void run(async () => {
              if (delegatedRef.current !== delegated || Date.now() >= delegated.expiresAt)
                return 'La ventana de delegación venció.';
              const result = await mutate<WindowInfo>(
                'delegation',
                'delegate',
                { kind: 'renew', id: delegated.id },
                '',
                delegated.id,
              );
              if (
                delegatedRef.current !== delegated ||
                Date.now() >= delegated.expiresAt ||
                result.id !== delegated.id ||
                Date.now() >= result.expiresAt
              )
                return 'La ventana de delegación ya no está disponible.';
              setDelegated({ ...delegated, ...result });
              return 'Ventana renovada.';
            })
          }
        >
          Renovar
        </button>
        <button
          onClick={() =>
            void run(async () => {
              if (Date.now() < delegated.expiresAt)
                await mutate(
                  'delegation',
                  'delegate',
                  { kind: 'exit', id: delegated.id },
                  '',
                  delegated.id,
                );
              setDelegated(undefined);
              if (ownerWorkspace?.canDelegate) await refresh(proof);
              return 'Saliste del control delegado.';
            })
          }
        >
          Salir del control delegado
        </button>
      </section>
    </fieldset>
  );

  function updateRememberedOwner(value: string) {
    if (!rememberAvailable || !saveRememberedOwner(value)) return false;
    setRememberedOwner(value.toLowerCase());
    setOwnerInput(value.toLowerCase());
    setRemember(!!value);
    return true;
  }

  const ownerCredentials = (
    <>
      <form
        onSubmit={form((d) => {
          const value = String(d.get('user')).trim();
          return authenticate('verify', value, rememberAvailable && d.has('remember-owner'));
        })}
      >
        <label>
          UUID institucional
          {rememberAvailable ? (
            <input
              name="user"
              value={ownerInput}
              onChange={(e) => setOwnerInput(e.target.value)}
              required
            />
          ) : (
            <input name="user" required />
          )}
        </label>

        {rememberAvailable && (
          <>
            <label className="fac-remember-owner">
              <input
                type="checkbox"
                name="remember-owner"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              Recordar este UUID en el dispositivo
            </label>
            {rememberedOwner && (
              <button
                type="button"
                onClick={() => {
                  if (!updateRememberedOwner(''))
                    setMessage('El dispositivo no permitió olvidar el UUID.');
                }}
              >
                Olvidar UUID guardado
              </button>
            )}
          </>
        )}
        <button>Verificar identidad</button>
      </form>
      <form onSubmit={form((d) => authenticate('register', String(d.get('ticket'))))}>
        <label>
          Autorización supervisada
          <input name="ticket" type="password" autoComplete="off" required />
        </label>
        <button>Registrar credencial</button>
      </form>
    </>
  );
  const ownerControls = (
    <fieldset disabled={busy} className="fac-controls" aria-label="Acceso de propietarios">
      {rememberAvailable && rememberedOwner && !proof && (
        <button
          type="button"
          onClick={() => void run(() => authenticate('verify', rememberedOwner))}
        >
          Verificar con mi passkey
        </button>
      )}
      <details open={administration || !!proof}>
        <summary>
          {proof && !administration ? 'Control delegado' : 'Acceso de propietarios'}
        </summary>

        {proof && !administration ? (
          <details>
            <summary>Credenciales del propietario</summary>
            {ownerCredentials}
          </details>
        ) : (
          ownerCredentials
        )}
        {proof && administration && (
          <button
            onClick={() =>
              void run(async () => {
                await send('logout', { kind: 'owner' });
                setDirectory(undefined);
                setProof('');
                setOwnerWorkspace(undefined);
                return 'Sesión cerrada.';
              })
            }
          >
            Cerrar sesión de propietario
          </button>
        )}
        {directory && (
          <>
            {administration && (
              <details>
                <summary>Alta de facilitador</summary>
                <form
                  onSubmit={form((d) =>
                    admin({
                      kind: 'create',
                      name: d.get('name'),
                      user: d.get('user') || null,
                      instructor: Number(d.get('instructor')),
                      email: d.get('email'),
                      password: d.get('password'),
                    }),
                  )}
                >
                  <label>
                    Nombre
                    <input required name="name" />
                  </label>
                  <label>
                    UUID de identidad existente, si corresponde
                    <input name="user" />
                  </label>
                  <label>
                    Perfil operativo
                    <select name="instructor" required>
                      {choices(directory.instructors)}
                    </select>
                  </label>
                  <label>
                    Correo de acceso
                    <input type="email" name="email" required />
                  </label>
                  <label>
                    Contraseña inicial
                    <input
                      type="password"
                      name="password"
                      autoComplete="new-password"
                      minLength={12}
                      required
                    />
                  </label>
                  <p>
                    Entregá la contraseña en privado tras verificar la identidad del destinatario.
                  </p>
                  <button>Crear acceso</button>
                </form>
              </details>
            )}
            <label>
              Facilitador
              <select value={selected} onChange={(e) => select(e.target.value)}>
                <option value="">Elegí un perfil</option>
                {directory.profiles.map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.display_name}
                    {p.suspended ? ' · suspendido' : ''}
                  </option>
                ))}
              </select>
            </label>
            {profile && (
              <>
                {administration && (
                  <>
                    <button
                      onClick={() =>
                        void run(() =>
                          admin({
                            kind: 'suspend',
                            user: selected,
                            enabled: !profile.suspended,
                          }),
                        )
                      }
                    >
                      {profile.suspended
                        ? 'Rehabilitar acceso personal'
                        : 'Suspender acceso personal'}
                    </button>
                    <form
                      onSubmit={form((d) =>
                        admin({
                          kind: 'reset',
                          user: selected,
                          password: d.get('password'),
                        }),
                      )}
                    >
                      <label>
                        Contraseña de reemplazo para entrega privada
                        <input
                          type="password"
                          name="password"
                          autoComplete="new-password"
                          minLength={12}
                          required
                        />
                      </label>
                      <button>Restablecer y cerrar sesiones personales</button>
                    </form>
                    {directory.delegations
                      .filter((d) => d.user_id === selected)
                      .map((d) => (
                        <button
                          key={d.id}
                          onClick={() =>
                            void run(() =>
                              admin({
                                kind: 'revokeDelegation',
                                user: selected,
                                delegation: d.id,
                              }),
                            )
                          }
                        >
                          Revocar delegación {d.id.slice(0, 8)} · actividad {d.activity_id}
                        </button>
                      ))}
                    {directory.sessions
                      .filter((s) => s.user_id === selected)
                      .map((s) => (
                        <button
                          key={s.id}
                          onClick={() =>
                            void run(() => admin({ kind: 'revoke', user: selected, session: s.id }))
                          }
                        >
                          Revocar sesión {s.id.slice(0, 8)} · vence{' '}
                          {new Date(Number(s.expires_at)).toLocaleString()}
                        </button>
                      ))}
                  </>
                )}
                {!administration &&
                  (profile.suspended ||
                    !directory.assignments.some((g) => g.user_id === selected)) && (
                    <p role="status">
                      {profile.suspended
                        ? 'Este perfil está suspendido.'
                        : 'Este perfil no tiene actividades asignadas.'}
                    </p>
                  )}
                {directory.activities.map((a) => {
                  const assigned = directory.assignments.some(
                    (g) => g.user_id === selected && g.activity_id === a.id,
                  );
                  return (
                    <div key={a.id}>
                      {administration && (
                        <button
                          onClick={() =>
                            void run(() =>
                              admin({
                                kind: 'assign',
                                user: selected,
                                activity: a.id,
                                enabled: !assigned,
                              }),
                            )
                          }
                        >
                          {assigned ? 'Desvincular' : 'Asignar'} {a.name}
                        </button>
                      )}
                      {!administration && !profile.suspended && assigned && (
                        <button
                          onClick={() =>
                            void run(async () => {
                              const result = await mutate<WindowInfo>(
                                'delegation',
                                'delegate',
                                {
                                  kind: 'start',
                                  user: selected,
                                  activity: a.id,
                                },
                                proof,
                              );
                              setNow(Date.now());
                              setDelegated({
                                ...result,
                                activity: a.id,
                                name: profile.display_name + ' · ' + a.name,
                                user: profile.user_id,
                                displayName: profile.display_name,
                                activityName: a.name,
                              });
                              return 'Control delegado activo.';
                            })
                          }
                        >
                          Tomar acceso PWA de {profile.display_name} · {a.name}
                        </button>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </>
        )}
      </details>
    </fieldset>
  );
  const workspace = delegated
    ? {
        user: delegated.user,
        pdfMaterials: ownerWorkspace?.pdfMaterials,
        displayName: delegated.displayName,
        expiresAt: delegated.expiresAt,
        canDelegate: false,
        activities: [{ id: delegated.activity, name: delegated.activityName }],
      }
    : workspaceProfile;
  const ownerAccount = proof && (
    <button
      disabled={busy}
      onClick={() =>
        void run(async () => {
          await send('logout', { kind: 'owner' });
          setDirectory(undefined);
          setProof('');
          setOwnerWorkspace(undefined);
          return 'Sesión cerrada.';
        })
      }
    >
      Cerrar sesión de propietario
    </button>
  );
  if (!administration && workspace) {
    return (
      <FacilitatorWorkspace
        key={authorityKey.workspaceId}
        profile={workspace}
        actor={proof ? ownerId : workspace.user}
        learning={learning}
        loadAgenda={loadAgenda}
        agendaRevision={agenda.revision}
        agendaInvalidatedAt={agenda.invalidatedAt}
        checking={revalidating}
        canOperate={canOperate}
        blocked={busy || learningOffline || Date.now() >= workspace.expiresAt}
        banner={delegationBanner}
        account={!delegated ? (proof ? ownerAccount : personalControls) : undefined}
        menu={!delegated && workspace.canDelegate ? ownerControls : undefined}
        notice={
          <>
            {message && <p role="status">{message}</p>}
            {!delegated && pendingControl}
          </>
        }
      />
    );
  }
  return (
    <section
      className={
        administration ? 'facilitator-access fac-crm-access' : 'facilitator-access fac-login'
      }
      data-theme={administration ? undefined : readFacilitatorTheme()}
      aria-label="Acceso de facilitadores"
    >
      {administration ? (
        <>
          <h2>Facilitadores</h2>
          <p>Gestión de accesos mediante identidad de propietario.</p>
        </>
      ) : (
        <>
          <div className="fac-login-brand">
            <img
              className="fac-login-logo"
              src="/branding/logo_prisma.svg"
              alt=""
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
            <span>PRISMA</span>
          </div>
          <h1>Portal de facilitadores</h1>
        </>
      )}
      <p role="status">{message}</p>
      <fieldset disabled={busy}>
        {pendingControl}
        {!administration && !proof && loginForm}
      </fieldset>
      {ownerControls}
    </section>
  );
}
