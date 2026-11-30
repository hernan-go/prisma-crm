import { z } from 'zod';
import { api } from './api';

const prefix = 'receipt-operation:v1:';
const changed = 'receipt-operation-changed';
const keySchema = z.uuid().regex(/^[a-f0-9-]+$/);

export function pendingReceiptKeys(storage: Storage) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i);
    if (name?.startsWith(prefix)) {
      const key = name.slice(prefix.length);
      if (keySchema.safeParse(key).success) keys.push(key);
    }
  }
  return keys.sort();
}

export const pendingReceiptWarning =
  'Resolvé los intentos pendientes de recibos antes de iniciar otra emisión, anulación, sustitución o corrección. Si cambiaste de autoridad, volvé a ingresar con la que inició el intento.';

export async function startReceiptWrite<T>(run: () => Promise<T>): Promise<T> {
  const start = async () => {
    if (pendingReceiptKeys(localStorage).length) throw new Error(pendingReceiptWarning);
    return run();
  };
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('receipt-operation-admission', start)
    : start();
}

export function rememberReceipt(key: string, actor: string) {
  return startReceiptWrite(() => reserveAndRemember(key, actor));
}

async function reserveAndRemember(key: string, actor: string) {
  const reserved = await api<{ actor: string }>(
    '/payment-receipts/operation-reservation',
    'POST',
    undefined,
    {
      'Idempotency-Key': keySchema.parse(key),
    },
  );
  if (reserved.actor !== actor)
    throw new Error('Cambió la sesión administrativa. Revisá la operación.');
  if (pendingReceiptKeys(localStorage).length) throw new Error(pendingReceiptWarning);
  const name = prefix + keySchema.parse(key);
  localStorage.setItem(name, '1');
  if (localStorage.getItem(name) !== '1') throw new Error('No se pudo conservar la referencia.');
  window.dispatchEvent(new Event(changed));
}

export function forgetReceipt(key: string) {
  localStorage.removeItem(prefix + key);
  window.dispatchEvent(new Event(changed));
}

export function watchReceiptKeys(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener('storage', listener);
  };
}

const resolution = z.discriminatedUnion('status', [
  z.object({ status: z.literal('unconfirmed') }).strict(),
  z.object({ status: z.literal('cancelled') }).strict(),
  z
    .object({
      status: z.literal('confirmed'),
      receiptNumber: z
        .string()
        .regex(/^[1-9][0-9]{0,19}$/)
        .optional(),
    })
    .strict(),
]);

export async function verifyReceiptOperation(key: string, cancel: boolean) {
  return resolution.parse(
    await api<unknown>(
      '/payment-receipts/' + (cancel ? 'operation-cancellation' : 'operation-status'),
      cancel ? 'POST' : 'GET',
      cancel ? { cancel: true } : undefined,
      { 'Idempotency-Key': keySchema.parse(key) },
    ),
  );
}
