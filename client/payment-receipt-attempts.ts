import { useSyncExternalStore } from 'react';

interface ReceiptAttempt {
  id: string;
  personId: number;
  actor: string | undefined;
  label: string;
  run: () => Promise<{ receiptNumber?: string }>;
}
type Entry = ReceiptAttempt & { phase: 'sending' | 'pending'; confirmed?: boolean };
const empty: readonly Entry[] = [];

export function canResumeReceiptAttempt(
  attempt: Entry,
  actor: string | undefined,
  legacy: boolean,
) {
  if (legacy && actor === undefined && attempt.actor === 'shared-admin')
    return attempt.phase === 'pending';
  return (
    attempt.phase === 'pending' &&
    attempt.actor === actor &&
    (actor !== undefined || (legacy && attempt.confirmed === true))
  );
}

export function createReceiptAttemptStore() {
  let entries = empty;
  const listeners = new Set<() => void>();
  function publish(next: readonly Entry[]) {
    entries = next;
    listeners.forEach((listener) => listener());
  }
  return {
    getSnapshot: () => entries,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(attempt: ReceiptAttempt) {
      if (entries.some((entry) => entry.personId === attempt.personId)) return false;
      publish([...entries, { ...attempt, phase: 'sending' }]);
      return true;
    },
    confirmed(personId: number, id: string, refresh: ReceiptAttempt['run']) {
      publish(
        entries.map((entry) =>
          entry.personId === personId && entry.id === id
            ? { ...entry, confirmed: true, run: refresh }
            : entry,
        ),
      );
    },
    resume(personId: number, id: string, actor: string | undefined, legacy = false) {
      const attempt = entries.find((entry) => entry.personId === personId);
      if (!attempt || attempt.id !== id || !canResumeReceiptAttempt(attempt, actor, legacy)) return;
      publish(
        entries.map((entry) => (entry === attempt ? { ...attempt, phase: 'sending' } : entry)),
      );
      return attempt;
    },
    resolved(id: string) {
      publish(entries.filter((entry) => entry.id !== id));
    },
    finish(personId: number, id: string, retain: boolean) {
      const attempt = entries.find((entry) => entry.personId === personId && entry.id === id);
      if (!attempt || attempt.phase !== 'sending') return;
      publish(
        retain
          ? entries.map((entry) => (entry === attempt ? { ...attempt, phase: 'pending' } : entry))
          : entries.filter((entry) => entry !== attempt),
      );
    },
  };
}

export const receiptAttempts = createReceiptAttemptStore();
export function useReceiptAttempts() {
  return useSyncExternalStore(receiptAttempts.subscribe, receiptAttempts.getSnapshot, () => empty);
}
export function usePersonReceiptAttempt(personId: number) {
  return useReceiptAttempts().find((attempt) => attempt.personId === personId);
}

if (typeof window !== 'undefined') {
  const confirmLeave = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
  };
  receiptAttempts.subscribe(() => {
    if (receiptAttempts.getSnapshot().length) window.addEventListener('beforeunload', confirmLeave);
    else window.removeEventListener('beforeunload', confirmLeave);
  });
}
