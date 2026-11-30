import { api, ApiError } from './api';
import type {
  PaymentReceipt,
  ReceiptArtwork,
  ReceiptCommand,
  ReceiptPreviewInput,
  ReceiptSnapshot,
} from '../shared/payment-receipts';

export interface ReceiptPreview {
  artwork?: ReceiptArtwork;
  snapshot: ReceiptSnapshot;
  predecessor: { number: string; status: PaymentReceipt['status'] } | null;
  sourceRevision: string;
  expiresAt: number;
  previewToken: string;
}
interface HistoryPage {
  items: PaymentReceipt[];
  nextBefore: string | null;
}
export async function collectReceiptHistory(read: (before?: string) => Promise<HistoryPage>) {
  const items: PaymentReceipt[] = [];
  const seen = new Set<string>();
  let before: string | undefined;
  do {
    const page = await read(before);
    items.push(...page.items);
    before = page.nextBefore ?? undefined;
    if (before && seen.has(before)) throw new Error('No se pudo completar el historial.');
    if (before) seen.add(before);
  } while (before);
  return items;
}
export function receiptHistory(personId: number, periodId?: number) {
  return collectReceiptHistory((before) => {
    const params = new URLSearchParams({ person_id: String(personId) });
    if (periodId) params.set('period_id', String(periodId));
    if (before) params.set('before', before);
    return api<HistoryPage>(`/payment-receipts?${params}`);
  });
}
export function pendingReceiptPayments<T extends { id: number }>(
  payments: T[],
  history: PaymentReceipt[],
) {
  const active = new Set(
    history.filter((r) => r.status === 'active').map((r) => r.snapshot.paymentId),
  );
  return payments.filter((p) => !active.has(p.id));
}
export function replacementReceiptPayments<T extends { id: number }>(
  payments: T[],
  history: PaymentReceipt[],
  predecessor: PaymentReceipt,
) {
  return pendingReceiptPayments(
    payments,
    history.filter((receipt) => receipt.number !== predecessor.number),
  );
}
export const receiptDetail = (number: string) => api<PaymentReceipt>(`/payment-receipts/${number}`);
export const prepareReceipt = (input: ReceiptPreviewInput) =>
  api<ReceiptPreview>('/payment-receipts/preview', 'POST', input);

export class ReceiptConflict extends Error {}
export function isUncertain(error: unknown) {
  return (
    !(error instanceof ApiError || error instanceof ReceiptConflict) ||
    (error instanceof ApiError && error.status >= 500)
  );
}
export function keepReceiptAttempt(error: unknown, recovering: boolean) {
  return isUncertain(error) || (recovering && !(error instanceof ReceiptConflict));
}
export async function sendReceiptAttempt(
  command: ReceiptCommand,
  post = (body: ReceiptCommand) =>
    api<PaymentReceipt>('/payment-receipts/operations', 'POST', body),
) {
  try {
    return await post(command);
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 409 &&
      [
        'Revisá nuevamente el recibo.',
        'Preview inválido.',
        'El preview venció o pertenece a otra sesión administrativa.',
        'Las fuentes cambiaron. Revisá nuevamente el recibo.',
        'El pago ya tiene recibo vigente.',
        'Solo se puede anular un recibo vigente.',
        'La sustitución requiere la misma persona y período y un último recibo sin reemplazo.',
      ].includes(error.message)
    )
      throw new ReceiptConflict(error.message);
    throw error;
  }
}

export type CorrectionAttempt = {
  path: string;
  method: 'PUT' | 'DELETE';
  body?: unknown;
  operationId: string;
  reason: string;
};
export async function sendCorrectionAttempt(attempt: CorrectionAttempt) {
  try {
    return await api<unknown>(attempt.path, attempt.method, attempt.body, {
      'Idempotency-Key': attempt.operationId,
      'X-Correction-Reason': attempt.reason,
    });
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 409 &&
      [
        'Anulá el recibo vigente antes de corregir o borrar el movimiento.',
        'El período está cerrado. Reabrilo para modificarlo.',
        'El pago no corresponde a esta persona y período.',
        'El registro no corresponde al período seleccionado.',
        'No se puede quitar del período: tiene inscripciones, pagos o un importe a cobrar definido que deben conservarse.',
      ].includes(error.message)
    )
      throw new ReceiptConflict(error.message);
    throw error;
  }
}

export const correctionNotice =
  'Los recibos históricos se conservarán con su número, contenido y estado, aunque se quite este registro.';
