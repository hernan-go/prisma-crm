import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { protectTransition } from './updates';

type State =
  'disabled' | 'checking' | 'off' | 'on' | 'blocked' | 'unsupported' | 'error' | 'saving';
const messages: Record<State, string> = {
  disabled: '',
  checking: 'Comprobando avisos…',
  off: 'El aviso muestra la actividad en la pantalla bloqueada, sin el mensaje. Sigue activo aunque venza la sesión, por hasta 90 días.',
  on: 'Vas a recibir avisos aunque venza la sesión. Al cerrar sesión, se desactivan en este dispositivo.',
  blocked:
    'Los avisos están bloqueados. Podés habilitarlos en los permisos del navegador o seguir usando la bandeja.',
  unsupported: 'Este navegador no admite avisos. Podés seguir usando la bandeja.',
  error:
    'No pudimos confirmar el estado de los avisos. Revisá tu conexión. La bandeja sigue disponible.',
  saving: 'Actualizando avisos…',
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
  const [reload, retry] = useState(0);
  const binding = useRef('');
  const publicKey = useRef('');
  const busy = useRef(false);
  useEffect(() => {
    let live = true;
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
        await request({ kind: 'unsubscribe' });
      }
      return Notification.permission === 'denied' ? 'blocked' : 'off';
    }
    void inspect().then(
      (value) => {
        if (live) set(value);
      },
      () => {
        if (live) set('error');
      },
    );
    return () => {
      live = false;
    };
  }, [request, reload]);
  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    set('saving');
    let release: (() => void) | undefined;
    try {
      const permission = state === 'off' ? Notification.requestPermission() : undefined;
      release = await protectTransition('write');
      const push = await manager();
      if (state === 'on') {
        await request({ kind: 'unsubscribe' });
        await (await push.getSubscription())?.unsubscribe();
        set('off');
        return;
      }
      if ((await permission) !== 'granted') {
        set(Notification.permission === 'denied' ? 'blocked' : 'off');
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
      busy.current = false;
    }
  }
  if (state === 'disabled') return null;
  return (
    <section className="push-consent" aria-labelledby="push-title">
      <h3 id="push-title">Avisos en este dispositivo</h3>
      <p role="status">{messages[state]}</p>
      {(state === 'on' || state === 'off') && (
        <button type="button" className="portal-secondary" onClick={() => void toggle()}>
          {state === 'on' ? 'Desactivar avisos' : 'Activar avisos'}
        </button>
      )}
      {state === 'error' && (
        <button
          type="button"
          className="portal-secondary"
          onClick={() => {
            set('checking');
            retry((n) => n + 1);
          }}
        >
          Volver a comprobar avisos
        </button>
      )}
    </section>
  );
}
