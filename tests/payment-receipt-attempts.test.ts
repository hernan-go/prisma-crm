import { expect, it, vi } from 'vitest';
import {
  canResumeReceiptAttempt,
  createReceiptAttemptStore,
} from '../client/payment-receipt-attempts';

it('notifies all controls and locks a person across operations and actors', () => {
  const store = createReceiptAttemptStore();
  const observe = vi.fn();
  const unsubscribe = store.subscribe(observe);
  const operation = { id: 'old', personId: 1, actor: 'qa', label: 'Emitir recibo', run: vi.fn() };
  expect(store.start(operation)).toBe(true);
  expect(store.start({ ...operation, id: 'new', actor: 'other', label: 'Eliminar pago' })).toBe(
    false,
  );
  expect(store.resume(1, 'old', 'qa')).toBeUndefined();
  store.finish(1, 'old', true);
  expect(store.resume(1, 'old', 'other')).toBeUndefined();
  expect(store.resume(1, 'old', 'qa')?.run).toBe(operation.run);
  expect(store.resume(1, 'old', 'qa')).toBeUndefined();
  store.finish(1, 'stale', false);
  expect(store.getSnapshot()[0]?.phase).toBe('sending');
  store.finish(1, 'old', false);
  expect(observe).toHaveBeenCalledTimes(4);
  expect(store.getSnapshot()).toEqual([]);
  unsubscribe();
});

it('keeps the person locked after confirmation and retries only reads', async () => {
  const store = createReceiptAttemptStore();
  const command = vi.fn().mockResolvedValue({ receiptNumber: '42' });
  const refresh = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ receiptNumber: '42' });
  store.start({ id: 'one', personId: 1, actor: 'qa', label: 'Issue', run: command });
  await command();
  store.confirmed(1, 'one', refresh);
  store.finish(1, 'one', true);
  expect(store.getSnapshot()[0].confirmed).toBe(true);
  expect(store.start({ id: 'two', personId: 1, actor: 'qa', label: 'Issue', run: command })).toBe(
    false,
  );
  await expect(store.resume(1, 'one', 'qa')!.run()).rejects.toThrow('offline');
  store.finish(1, 'one', true);
  await expect(store.resume(1, 'one', 'qa')!.run()).resolves.toEqual({ receiptNumber: '42' });
  store.finish(1, 'one', false);
  expect(command).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot()).toEqual([]);
});

it('allows an authenticated legacy session to refresh a confirmed correction only', async () => {
  const store = createReceiptAttemptStore();
  const command = vi.fn().mockResolvedValue({});
  const refresh = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
  store.start({ id: 'legacy', personId: 1, actor: undefined, label: 'Editar pago', run: command });
  store.finish(1, 'legacy', true);
  expect(canResumeReceiptAttempt(store.getSnapshot()[0], undefined, true)).toBe(false);
  expect(store.resume(1, 'legacy', undefined, true)).toBeUndefined();

  // A separate correction receives a successful command response before its refresh fails.
  store.start({
    id: 'confirmed',
    personId: 2,
    actor: undefined,
    label: 'Editar pago',
    run: command,
  });
  await command();
  store.confirmed(2, 'confirmed', refresh);
  await expect(refresh()).rejects.toThrow('offline');
  store.finish(2, 'confirmed', true);

  const confirmed = store.getSnapshot().find((entry) => entry.id === 'confirmed')!;
  expect(canResumeReceiptAttempt(confirmed, undefined, true)).toBe(true);
  expect(canResumeReceiptAttempt(confirmed, undefined, false)).toBe(false);
  expect(store.resume(2, 'confirmed', undefined)).toBeUndefined();
  expect(store.resume(2, 'confirmed', 'other')).toBeUndefined();
  await expect(store.resume(2, 'confirmed', undefined, true)!.run()).resolves.toEqual({});
  expect(store.resume(2, 'confirmed', undefined, true)).toBeUndefined();
  store.finish(2, 'confirmed', false);

  expect(command).toHaveBeenCalledTimes(1);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(store.getSnapshot().map((entry) => entry.id)).toEqual(['legacy']);
});

it('resumes an uncertain protected shared correction only under shared authority', () => {
  const store = createReceiptAttemptStore();
  store.start({
    id: 'shared',
    personId: 1,
    actor: 'shared-admin',
    label: 'Editar pago',
    run: async () => ({}),
  });
  store.finish(1, 'shared', true);
  expect(store.resume(1, 'shared', undefined)).toBeUndefined();
  expect(store.resume(1, 'shared', 'individual')).toBeUndefined();
  expect(store.resume(1, 'shared', undefined, true)).toBeDefined();
});
