import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { protectTransition } from './updates';

type State =
  'disabled' | 'checking' | 'off' | 'permitted' | 'on' | 'blocked' | 'unsupported' | 'error';
const messages: Record<State, string> = {
  disabled: '',
  checking: 'Comprobando avisos…',
  off: 'El aviso muestra la actividad en la pantalla bloqueada, sin el mensaje. Sigue activo aunque venza la sesión, por hasta 90 días.',
  permitted:
    'El navegador permite avisos. Activá la suscripción para recibirlos en este dispositivo, incluso si vence tu sesión.',
  on: 'Vas a recibir avisos aunque venza la sesión. Al cerrar sesión, se desactivan en este dispositivo.',
  blocked:
    'Los avisos están bloqueados. Podés habilitarlos en los permisos del navegador o seguir usando la bandeja.',
  unsupported: 'Este navegador no admite avisos. Podés seguir usando la bandeja.',
  error:
    'No pudimos confirmar el estado de los avisos. Revisá tu conexión. La bandeja sigue disponible.',
};
const status = z.object({
  binding: z.string().regex(/^[a-f0-9]{64}$/),
  active: z.boolean(),
  publicKey: z.string().regex(/^[\w-]{87}$/),
});
type Call = (body: unknown) => Promise<unknown>;
async function manager() {
  const registration = await navigator.serviceWorker.getRegistration('/app/');
  if (!registration?.active || !registration.pushManager) throw Error('Service worker unavailable');
  return registration.pushManager;
}
export function PushConsent({ request }: { request: Call }) {
  const [state, set] = useState<State>('checking');
  const [saving, setSaving] = useState(false);
  const [reload, retry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  const showState = useCallback((next: State) => {
    if (
      (next === 'blocked' || next === 'unsupported') &&
      document.activeElement === control.current
    )
      heading.current?.focus();
    set(next);
  }, []);
  const binding = useRef('');
  const publicKey = useRef('');
  const operation = useRef<symbol | undefined>(undefined);
  const pendingReturn = useRef(false);
  const reconcileAfterOperation = useRef<() => void>(() => {});
  useEffect(() => {
    let live = true;
    let returnTimer: number | undefined;
    const inspection = Symbol();
    async function inspect(): Promise<State> {
      if (!('Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator))
        return 'unsupported';
      const previous = await (await manager()).getSubscription();
      const result = await request({ kind: 'pushStatus' });
      if (z.object({ disabled: z.literal(true) }).safeParse(result).success) return 'disabled';
      const info = status.parse(result);
      binding.current = info.binding;
      publicKey.current = info.publicKey;
      if (info.active) {
        if (
          previous &&
          Notification.permission === 'granted' &&
          status.parse(await request({ kind: 'pushStatus', endpoint: previous.endpoint })).active
        )
          return 'on';
        if (live) {
          const release = await protectTransition('write');
          try {
            if (live) await request({ kind: 'unsubscribe' });
          } finally {
            release();
          }
        }
      }
      const permission = Notification.permission;
      return permission === 'denied' ? 'blocked' : permission === 'granted' ? 'permitted' : 'off';
    }
    async function reconcile() {
      if (operation.current) return;
      operation.current = inspection;
      pendingReturn.current = false;
      try {
        const value = await inspect();
        if (live) showState(value);
      } catch {
        if (live) set('error');
      } finally {
        if (operation.current === inspection) operation.current = undefined;
        if (live) reconcileAfterOperation.current();
      }
    }
    function onReturn() {
      if (document.visibilityState !== 'visible') return;
      pendingReturn.current = true;
      scheduleReturn();
    }
    function scheduleReturn() {
      if (!pendingReturn.current || operation.current || returnTimer !== undefined) return;
      returnTimer = window.setTimeout(() => {
        returnTimer = undefined;
        if (live && document.visibilityState === 'visible') void reconcile();
      }, 100);
    }
    reconcileAfterOperation.current = scheduleReturn;
    void reconcile();
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      live = false;
      pendingReturn.current = false;
      reconcileAfterOperation.current = () => {};
      if (operation.current === inspection) operation.current = undefined;
      window.clearTimeout(returnTimer);
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [request, reload, showState]);
  async function toggle() {
    if (operation.current) return;
    operation.current = Symbol();
    setSaving(true);
    let release: (() => void) | undefined;
    try {
      const permission =
        state === 'on'
          ? undefined
          : Notification.permission === 'default'
            ? Notification.requestPermission()
            : Notification.permission;
      release = await protectTransition('write');
      const push = await manager();
      if (state === 'on') {
        await request({ kind: 'unsubscribe' });
        await (await push.getSubscription())?.unsubscribe();
        set(Notification.permission === 'granted' ? 'permitted' : 'off');
        return;
      }
      if ((await permission) !== 'granted') {
        showState(Notification.permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      // Fresh opt-in only. Never transfer an old browser endpoint to another account.
      const previous = await push.getSubscription();
      if (previous && !(await previous.unsubscribe()))
        throw Error('Could not remove previous subscription');
      const sub = await push.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey.current,
      });
      await request({ kind: 'subscribe', binding: binding.current, subscription: sub.toJSON() });
      set('on');
    } catch {
      set('error');
    } finally {
      release?.();
      operation.current = undefined;
      setSaving(false);
      reconcileAfterOperation.current();
    }
  }
  if (state === 'disabled') return null;
  return (
    <section className="push-consent" aria-labelledby="push-title">
      <h3 ref={heading} id="push-title" tabIndex={-1}>
        Avisos en este dispositivo
      </h3>
      <p role="status">{saving ? 'Actualizando avisos…' : messages[state]}</p>
      {(state === 'on' || state === 'off' || state === 'permitted' || state === 'error') && (
        <button
          ref={control}
          type="button"
          className="portal-secondary"
          aria-disabled={saving || undefined}
          onClick={() => {
            if (operation.current) return;
            if (state === 'error') retry((n) => n + 1);
            else void toggle();
          }}
        >
          {state === 'error'
            ? 'Volver a comprobar avisos'
            : state === 'on'
              ? 'Desactivar avisos'
              : 'Activar avisos'}
        </button>
      )}
    </section>
  );
}
