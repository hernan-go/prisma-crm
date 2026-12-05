import { uuid } from './facilitator-tab';

export type MutationScope = 'admin' | 'personal' | 'delegation' | 'key';
export type Pending = { actor: string; operation: string; scope: MutationScope };
const prefix = 'oberon:facilitator:operation:';

export function hasUnresolvedIntent() {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix) && uuid.test(localStorage.getItem(key) ?? '')) return true;
  }
  return false;
}

function pendingKey(scope: MutationScope, actor: string) {
  if (!uuid.test(actor)) throw Error('Falta verificar la identidad.');
  return prefix + scope + ':' + actor.toLowerCase();
}

export function pendingIntent(scope: MutationScope, actor: string) {
  if (!actor) return undefined;
  const operation = localStorage.getItem(pendingKey(scope, actor));
  return operation && uuid.test(operation) ? { scope, actor, operation } : undefined;
}

export function pendingEnrollments() {
  const refs: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix + 'key:')) continue;
    const operation = localStorage.getItem(key);
    if (operation && uuid.test(operation)) refs.push(operation);
  }
  return refs.slice(0, 8);
}

export function reserveIntent(scope: MutationScope, actor: string, retry?: Pending) {
  const key = pendingKey(scope, actor);
  return navigator.locks.request(key, () => {
    const existing = pendingIntent(scope, actor);
    if (existing?.operation !== retry?.operation) throw Error('Hay una operación pendiente.');
    const operation = retry?.operation ?? crypto.randomUUID();
    localStorage.setItem(key, operation);
    return { scope, actor, operation };
  });
}

export function forgetIntent(intent: Pending) {
  const key = pendingKey(intent.scope, intent.actor);
  return navigator.locks.request(key, () => {
    if (localStorage.getItem(key) === intent.operation) localStorage.removeItem(key);
  });
}
