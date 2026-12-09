import { hasUnresolvedIntent } from '../facilitator-intents';

type Protection = 'write' | 'draft' | 'communication' | 'playback' | 'delegation' | 'uncertain';
const lockName = 'oberon:portal:transition';
const attempted = 'oberon:portal:reload';
const holds = new Set<symbol>();
const draftLeases = new Set<symbol>();
let check = () => {};
let notifyPeers = () => {};
let protectionRevision = 0;
let navigating = false;
const activationLock = 'oberon:portal:activation';
export class TransitionBusy extends Error {
  constructor() {
    super('Actualización en curso o protección no disponible. Volvé a intentar.');
  }
}

// Always acquire in this order. Only startup and passive draft tracking may wait.
// Interactive callers must explicitly retry if a transition already owns either lock.
export async function protectTransition(reason: Protection, wait = false): Promise<() => void> {
  if (navigating || !navigator.locks) throw new TransitionBusy();
  const token = Symbol(reason);
  holds.add(token);
  protectionRevision++;
  const options: LockOptions = { mode: 'shared', ifAvailable: !wait };
  let finish!: () => void;
  const held = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const release = () => {
    if (!holds.delete(token)) return;
    protectionRevision++;
    draftLeases.delete(token);
    finish();
    notifyPeers();
    check();
  };
  return new Promise((resolve, reject) => {
    void navigator.locks
      .request(lockName, options, async (outer) => {
        if (!outer || navigating) throw new TransitionBusy();
        await navigator.locks.request(activationLock, options, async (inner) => {
          if (!inner || navigating) throw new TransitionBusy();
          // A terminated worker loses its Web Locks. Recheck browser-owned state
          // under both locks before admitting work, including natural activation.
          const active = (await navigator.serviceWorker?.getRegistration('/app/'))?.active;
          if (active?.state === 'activating') {
            if (!wait) throw new TransitionBusy();
            await terminal(active);
          }
          if (navigating) throw new TransitionBusy();
          if (reason === 'draft') draftLeases.add(token);
          resolve(release);
          await held;
        });
      })
      .catch(() => {
        release();
        reject(new TransitionBusy());
      });
  });
}

// The page holds the transition lock until the browser reports the terminal state.
// The worker independently guards activation if this page disappears after dispatch.
function terminal(worker: ServiceWorker, requestActivation = false) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => done(false), 30000);
    function done(ok: boolean) {
      window.clearTimeout(timer);
      worker.removeEventListener('statechange', changed);
      if (ok) resolve();
      else reject(Error('Portal activation did not complete'));
    }
    function changed() {
      if (worker.state === 'activated' || worker.state === 'redundant')
        done(worker.state === 'activated');
    }
    worker.addEventListener('statechange', changed);
    try {
      if (requestActivation) worker.postMessage('activate');
      changed();
    } catch {
      done(false);
    }
  });
}

function reload(next: string) {
  return new Promise<void>((resolve, reject) => {
    const previous = sessionStorage.getItem(attempted);
    sessionStorage.setItem(attempted, next);
    navigating = true;
    document.body.inert = true;
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', left);
    }
    function left() {
      cleanup();
      resolve();
    }
    // Cancel a stalled navigation before releasing peers. The old document
    // remains fenced and offers only an explicit fresh navigation.
    const timer = window.setTimeout(() => {
      cleanup();
      window.stop();
      const retry = document.createElement('a');
      retry.href = location.href;
      retry.textContent = 'No se completó la actualización. Volvé a abrir el portal.';
      const root = document.getElementById('root');
      if (root) root.inert = true;
      document.body.prepend(retry);
      document.body.inert = false;
      resolve();
    }, 30000);
    window.addEventListener('pagehide', left);
    try {
      location.reload();
    } catch (error) {
      cleanup();
      navigating = false;
      document.body.inert = false;
      if (previous === null) sessionStorage.removeItem(attempted);
      else sessionStorage.setItem(attempted, previous);
      reject(error);
    }
  });
}

function revision(doc: Document) {
  return doc.querySelector<HTMLMetaElement>('meta[name="portal-release"]')?.content;
}

async function candidate(current: string) {
  const options: RequestInit = {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  };
  const response = await fetch(location.pathname, options);
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return;
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const next = revision(doc);
  if (!next || !/^[a-f0-9]{64}$/.test(next)) return;
  if (next !== current) {
    const assets = doc.querySelectorAll(
      'script[src],link[rel="stylesheet"],link[rel="modulepreload"]',
    );
    if (!doc.querySelector('script[type="module"][src]')) return;
    await Promise.all(
      Array.from(assets, async (node) => {
        const path = node.getAttribute('src') ?? node.getAttribute('href') ?? '';
        if (!/^\/assets\/[\w.-]+\.(js|css)$/.test(path)) throw Error('Unexpected portal asset');
        const asset = await fetch(path, { ...options, credentials: 'omit' });
        const type = asset.headers.get('content-type') ?? '';
        if (
          !asset.ok ||
          !(path.endsWith('.css') ? type.includes('text/css') : type.includes('javascript')) ||
          !(await asset.arrayBuffer()).byteLength
        )
          throw Error('Incomplete portal release');
      }),
    );
  }
  return next;
}

// Prepare visible forms before the first keystroke. An open class already holds a draft lease.
// Autofill and non-cancellable input also set the synchronous local dirty veto.
function guardDrafts(dirty: () => boolean) {
  let release: (() => void) | undefined;
  let acquiring = false;
  const field = (target: EventTarget | null) =>
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
  let yielded = false;
  const notice = document.createElement('p');
  notice.setAttribute('role', 'status');
  let rejectedField: HTMLInputElement | HTMLTextAreaElement | undefined;
  function end() {
    release?.();
    release = undefined;
  }
  function sync() {
    if (
      dirty() ||
      (!document.hidden &&
        !yielded &&
        document.querySelector('input:not([type="hidden"]),textarea'))
    )
      prepare();
    else if (!field(document.activeElement) || document.hidden) end();
  }
  function prepare() {
    if (release || acquiring || navigating) return;
    acquiring = true;
    const input = document.activeElement;
    if (field(input)) input.setAttribute('aria-busy', 'true');
    void protectTransition('draft', true)
      .then((unlock) => {
        release = unlock;
        if (rejectedField?.isConnected) {
          notice.textContent = 'Edición disponible. Volvé a ingresar el cambio que no se aplicó.';
        } else notice.remove();
        sync();
      })
      .catch(() => {
        if (!notice.isConnected) {
          notice.textContent = 'No se pudo proteger la edición. Volvé a intentar.';
          document.body.prepend(notice);
        }
      })
      .finally(() => {
        acquiring = false;
        if (field(input)) input.removeAttribute('aria-busy');
      });
  }
  document.addEventListener(
    'focusin',
    (event) => {
      if (field(event.target)) {
        yielded = false;
        prepare();
      }
    },
    true,
  );
  document.addEventListener('focusout', () => queueMicrotask(sync), true);

  document.addEventListener(
    'beforeinput',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      if (draftLeases.size && !navigating) return;
      if (!event.cancelable) return;
      event.preventDefault();
      rejectedField = target;
      prepare();
      notice.textContent =
        'Preparando la edición segura. Esperá y volvé a ingresar el último cambio.';
      (target.closest('label') ?? target).insertAdjacentElement('afterend', notice);
    },
    true,
  );
  document.addEventListener(
    'input',
    (event) => {
      if (event.target === rejectedField && draftLeases.size && !navigating) {
        rejectedField = undefined;
        notice.remove();
      }
      sync();
    },
    true,
  );
  document.addEventListener('reset', () => queueMicrotask(sync), true);
  document.addEventListener('visibilitychange', sync);
  new MutationObserver(sync).observe(document.body, { childList: true, subtree: true });
  sync();
  // An empty focused form may yield to a real update without expiring while the user reads.
  return () => {
    if (!dirty()) {
      yielded = true;
      end();
    }
  };
}

export function startPortalUpdates() {
  const current = revision(document);
  if (!current || !('serviceWorker' in navigator)) return;
  let running = false;

  let retry = false;
  let checkedRelease = '';
  let checkedAt = 0;
  let contentionDelay = 500;
  let registration: ServiceWorkerRegistration | undefined;
  const channel =
    typeof BroadcastChannel === 'function' ? new BroadcastChannel(lockName) : undefined;

  const dirty = () =>
    Array.from(document.querySelectorAll('input,textarea')).some(
      (field) =>
        (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
        field.value !== field.defaultValue,
    );
  const yieldEmptyDraft = guardDrafts(dirty);
  channel?.addEventListener('message', (event) => {
    if (event.data === 'yield-empty') yieldEmptyDraft();
    else check();
  });

  async function inspect(version: string) {
    if (navigating || document.hidden || !navigator.onLine) return;
    if (running) {
      retry = true;
      return;
    }
    running = true;
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.register('/app/sw.js', {
          scope: '/app/',
          updateViaCache: 'none',
        });
        registration.addEventListener('updatefound', check);
      }
      if (!navigator.locks) return;
      const worker = registration;
      const epoch = protectionRevision;
      const next = await candidate(version);
      if (!next) return;
      // Avoid browser throttling from update() on every lock release or lifecycle event.
      if (checkedRelease !== next || Date.now() - checkedAt >= 120000) {
        if (!worker.installing && !worker.waiting) await worker.update();
        checkedRelease = next;
        checkedAt = Date.now();
        // The worker check may have taken time. Verify the document again before switching.
        retry = true;
        return;
      }
      worker.installing?.addEventListener('statechange', check, { once: true });
      if (worker.active?.state === 'activating')
        worker.active.addEventListener('statechange', check, { once: true });
      if (next === version) sessionStorage.removeItem(attempted);
      if (next === version && !worker.waiting) return;
      yieldEmptyDraft();
      await navigator.locks.request(lockName, { ifAvailable: true }, (lock) => {
        if (
          epoch !== protectionRevision ||
          holds.size ||
          dirty() ||
          hasUnresolvedIntent() ||
          document.hidden ||
          !navigator.onLine ||
          navigating
        )
          return;
        if (!lock) {
          channel?.postMessage('yield-empty');
          // A sibling can win the short exclusive transition without releasing a protection.
          window.setTimeout(check, contentionDelay + Math.random() * 250);
          contentionDelay = Math.min(contentionDelay * 2, 30000);
          return;
        }
        contentionDelay = 500;
        if (worker.installing) return;
        if (worker.waiting) {
          return terminal(worker.waiting, true);
        }
        if (
          worker.active?.state !== 'activated' ||
          next === version ||
          sessionStorage.getItem(attempted) === next
        )
          return;
        return reload(next);
      });
    } catch {
      // Keep the current document and retry only reads on the next signal.
      console.warn('Actualización del portal pendiente de verificación.');
    } finally {
      running = false;
      if (retry) {
        retry = false;
        window.setTimeout(check, 250);
      }
    }
  }
  check = () => void inspect(current);
  notifyPeers = () => channel?.postMessage('released');
  navigator.serviceWorker.addEventListener('controllerchange', check);
  for (const event of ['online', 'focus', 'pageshow', 'storage'])
    window.addEventListener(event, check);
  document.addEventListener('visibilitychange', check);
  window.setInterval(check, 120000);
  check();
}
