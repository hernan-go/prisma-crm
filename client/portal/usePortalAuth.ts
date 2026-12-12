import { useCallback, useEffect, useRef, useState } from 'react';
import { portalClient, PortalError } from './http';
import { protectTransition, TransitionBusy } from './updates';
import type { PortalState } from './contracts';
export function portalFailure(error: unknown): PortalState {
  const status = error instanceof PortalError ? error.status : 0;
  return {
    kind:
      (
        {
          400: 'attempt',
          401: 'expired',
          403: 'denied',
          404: 'unavailable',
          409: 'conflict',
          429: 'rateLimited',
          503: 'unavailable',
        } as const
      )[status as 400] ?? 'error',
  };
}
export function usePortalAuth(context: 'facilitator' | 'participant' = 'facilitator') {
  const [state, setState] = useState<PortalState>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const retained = useRef<(() => void) | undefined>(undefined);
  const clearProtection = useCallback(() => {
    retained.current?.();
    retained.current = undefined;
  }, []);
  const revision = useRef(0);
  const active = useRef(false);
  const mounted = useRef(true);
  const check = useCallback(async () => {
    if (active.current) return;
    const own = ++revision.current;
    setState({ kind: 'loading' });
    try {
      const session = await portalClient.session(context);
      if (!mounted.current || own !== revision.current) return;
      clearProtection();
      setState(
        session.authenticated
          ? session.expiresAt <= Date.now()
            ? { kind: 'expired' }
            : { kind: 'authenticated', identity: session.identity, expiresAt: session.expiresAt }
          : { kind: 'anonymous', csrf: session.csrf },
      );
    } catch (error) {
      if (mounted.current && own === revision.current) setState(portalFailure(error));
    }
  }, [clearProtection, context]);
  useEffect(() => {
    mounted.current = true;
    void check();
    const refresh = () => {
      if (document.visibilityState === 'visible') void check();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      mounted.current = false;
      clearProtection();
      ++revision.current;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [check, clearProtection]);
  useEffect(() => {
    if (state.kind !== 'authenticated') return;
    const timer = window.setTimeout(
      () => {
        ++revision.current;
        setState({ kind: 'expired' });
      },
      Math.max(0, state.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [state]);
  async function action(kind: 'login' | 'logout') {
    if (active.current) return;
    active.current = true;
    ++revision.current;
    setBusy(true);
    setNotice('');
    let loggedOut = false;
    let release: (() => void) | undefined;
    const retain = () => {
      if (mounted.current && !retained.current) {
        retained.current = release;
        release = undefined;
      }
    };
    try {
      release = await protectTransition('write');
      if (!mounted.current) return;
      if (kind === 'login') {
        if (state.kind !== 'anonymous') return;
        location.assign(await portalClient.start(state.csrf));
        retain();
      } else {
        // Hide prior identity immediately, but never claim a successful logout before persistence.
        setState({ kind: 'loading' });
        await portalClient.logout();
        loggedOut = true;
        clearProtection();
        setNotice('Cerraste tu sesión.');
      }
    } catch (error) {
      if (mounted.current) {
        if (error instanceof TransitionBusy) {
          setNotice(error.message);
          return;
        }
        retain();
        setState(portalFailure(error));
        if (kind === 'logout')
          setNotice('No pudimos confirmar el cierre de sesión. Volvé a intentar.');
      }
    } finally {
      release?.();
      active.current = false;
      if (mounted.current) {
        setBusy(false);
        if (loggedOut) void check();
      }
    }
  }
  return {
    state,
    busy,
    notice,
    onLogin: () => void action('login'),
    onLogout: () => void action('logout'),
    onRetry: () => void check(),
  };
}
