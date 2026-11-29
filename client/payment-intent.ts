import { api, ApiError } from './api';
import type { PaymentInput } from '../shared/domain';
const prefix = 'payment-create:v1:';
export function pendingKeys(storage: Storage) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key.slice(prefix.length));
  }
  return keys.sort();
}
function forgetPayment(storage: Storage, key: string) {
  storage.removeItem(prefix + key);
}
export class PaymentIntent {
  phase: 'prepared' | 'sending' | 'confirmed' | 'cancelled' | 'failed' | 'uncertain' | 'conflict' =
    'prepared';
  get editable() {
    return this.phase === 'prepared' || this.phase === 'failed' || this.phase === 'cancelled';
  }
  cleanupWarning = '';
  readonly key = crypto.randomUUID();
  private readonly command: Readonly<PaymentInput>;
  constructor(body: PaymentInput) {
    this.command = Object.freeze({ ...body });
  }
  async send(
    storage: Storage,
    post = (body: Readonly<PaymentInput>, key: string) =>
      api<{ id: number }>('/payments', 'POST', body, { 'Idempotency-Key': key }),
  ) {
    if (this.phase !== 'prepared' && this.phase !== 'uncertain') return;
    const retry = this.phase === 'uncertain';
    const keys = pendingKeys(storage);
    if (!retry && keys.length) throw new Error('Verificá los pagos pendientes antes de continuar.');
    if (retry && !keys.includes(this.key)) {
      this.phase = 'conflict';
      throw new Error('La referencia ya fue conciliada. Verificá el movimiento.');
    }
    storage.setItem(prefix + this.key, '1');
    if (storage.getItem(prefix + this.key) !== '1')
      throw new Error('No se pudo conservar la referencia del pago.');
    this.phase = 'sending';
    let result: { id: number };
    try {
      result = await post(this.command, this.key);
      if (!Number.isSafeInteger(result.id) || result.id <= 0)
        throw new Error('Respuesta incierta.');
    } catch (e) {
      if (!retry && e instanceof ApiError && e.details?.code === 'PAYMENT_REJECTED') {
        this.phase = 'failed';
        this.cleanupWarning = cleanupPayment(storage, this.key);
      } else if (e instanceof ApiError && e.details?.code === 'PAYMENT_OPERATION_CANCELLED') {
        this.phase = 'cancelled';
        this.cleanupWarning = cleanupPayment(storage, this.key);
      } else
        this.phase =
          e instanceof ApiError &&
          ['PAYMENT_OPERATION_CONFLICT', 'IDEMPOTENCY_KEY_REUSED'].includes(e.details?.code ?? '')
            ? 'conflict'
            : 'uncertain';
      throw e;
    }
    this.phase = 'confirmed';
    this.cleanupWarning = cleanupPayment(storage, this.key);
    return result;
  }
}
export type PaymentResolution =
  { status: 'confirmed'; id: number } | { status: 'cancelled' } | { status: 'unconfirmed' };
function cleanupPayment(storage: Storage, key: string): string {
  try {
    forgetPayment(storage, key);
    return '';
  } catch {
    return 'El resultado está confirmado, pero no se pudo limpiar la referencia local. Verificá el registro; no vuelvas a cargar este pago.';
  }
}
export async function resolvePayment(key: string, cancel = false): Promise<PaymentResolution> {
  const result = await api<PaymentResolution>(
    cancel ? '/payments/creation-cancellation' : '/payments/creation-status',
    cancel ? 'POST' : 'GET',
    cancel ? { cancel: true } : undefined,
    { 'Idempotency-Key': key },
  );
  if (
    !result ||
    !['confirmed', 'cancelled', 'unconfirmed'].includes(result.status) ||
    (result.status === 'confirmed' && (!Number.isSafeInteger(result.id) || result.id <= 0))
  )
    throw new Error('Respuesta de resolución incierta. Conservá la referencia.');
  return result;
}
export function verifyPayment(key: string) {
  return resolvePayment(key);
}
export async function recoverPayment(storage: Storage, key: string, cancel = false) {
  const result = await resolvePayment(key, cancel);
  return { result, warning: result.status === 'unconfirmed' ? '' : cleanupPayment(storage, key) };
}
export async function refreshPaymentView(refresh: () => Promise<unknown>): Promise<string> {
  try {
    await refresh();
    return '';
  } catch {
    return 'No se pudo actualizar la vista. Recargala sin registrar nuevamente el pago.';
  }
}

export function paymentResolutionMessage(
  result: Exclude<PaymentResolution, { status: 'unconfirmed' }>,
) {
  return result.status === 'confirmed'
    ? 'Pago confirmado. ID histórico: ' + result.id + '. No se generó otro pago.'
    : 'Intento cancelado. No se generó un movimiento mediante esta intención.';
}
