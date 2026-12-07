const tabs = new Map<boolean | 'learning', Promise<string>>();
export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const lease = (fingerprint: string) => 'oberon:facilitator:tab:' + fingerprint;
export const contextFingerprint = /^[0-9a-f]{64}$/;

export async function tabFingerprint(id: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  const fingerprint = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return fingerprint;
}

export async function reclaimTabs(
  contexts: string[],
  reclaim: (orphaned: string[]) => Promise<void>,
  orphaned: string[] = [],
): Promise<void> {
  const [id, ...rest] = contexts;
  if (!id) return orphaned.length ? reclaim(orphaned) : Promise.resolve();
  await navigator.locks.request(lease(id), { ifAvailable: true }, (lock) =>
    reclaimTabs(rest, reclaim, lock ? [...orphaned, id] : orphaned),
  );
}

export function claimTab(administration: boolean | 'learning') {
  const key =
    'oberon:facilitator:' +
    (administration === 'learning' ? 'learning' : administration ? 'crm' : 'portal');
  let pending = tabs.get(administration);
  if (!pending) {
    pending = new Promise<string>((resolve, reject) => {
      const claim = async (id: string, fresh: boolean) =>
        navigator.locks.request(lease(await tabFingerprint(id)), { ifAvailable: true }, (lock) => {
          if (!lock) {
            if (fresh) throw Error('No hay un contexto disponible.');
            void claim(crypto.randomUUID(), true).catch(reject);
            return;
          }
          const prior = sessionStorage.getItem(key);
          if (
            !administration &&
            prior !== id &&
            sessionStorage.getItem(key + '-personal') === 'active'
          ) {
            // Pin recovery to the displaced context, including retries after reload.
            sessionStorage.setItem(
              key + '-personal',
              prior && uuid.test(prior) ? prior : 'unknown',
            );
          }
          sessionStorage.setItem(key, id);
          resolve(id);
          return new Promise<void>(() => {});
        });
      const navigation = performance.getEntriesByType('navigation')[0] as
        PerformanceNavigationTiming | undefined;
      const previous = navigation?.type === 'reload' ? sessionStorage.getItem(key) : null;
      if (!navigator.locks) throw Error('Este navegador no admite acceso aislado.');
      void claim(previous && uuid.test(previous) ? previous : crypto.randomUUID(), !previous).catch(
        reject,
      );
    });
    tabs.set(administration, pending);
  }
  return pending;
}
