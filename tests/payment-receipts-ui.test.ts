import { expect, it, vi } from 'vitest';
import {
  collectReceiptHistory,
  pendingReceiptPayments,
  replacementReceiptPayments,
  sendReceiptAttempt,
  ReceiptConflict,
  isUncertain,
  keepReceiptAttempt,
  sendCorrectionAttempt,
} from '../client/payment-receipt-requests';
import type { PaymentReceipt } from '../shared/payment-receipts';
import {
  forgetReceipt,
  pendingReceiptKeys,
  rememberReceipt,
  startReceiptWrite,
  verifyReceiptOperation,
} from '../client/receipt-operation-recovery';
import { ApiError } from '../client/api';

it('reenvía la misma corrección con motivo y UUID en los encabezados del contrato', async () => {
  const http = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal('fetch', http);
  try {
    const correction = {
      path: '/payments/2?period_id=1',
      method: 'DELETE',
      operationId: '4f48dfa0-fe42-4cdf-9b36-770135160201',
      reason: 'Corrección QA',
    } as const;
    await sendCorrectionAttempt(correction);
    await sendCorrectionAttempt(correction);
    for (const [url, init] of http.mock.calls) {
      expect(url).toBe('/api/payments/2?period_id=1');
      expect(init.method).toBe('DELETE');
      expect(init.headers.get('Idempotency-Key')).toBe(correction.operationId);
      expect(init.headers.get('X-Correction-Reason')).toBe(correction.reason);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it('distingue una respuesta incierta de rechazos confirmados por la API', () => {
  expect(isUncertain(new TypeError('offline'))).toBe(true);
  expect(isUncertain(new ApiError('no disponible', 503))).toBe(true);
  expect(isUncertain(new ApiError('sin permiso', 403))).toBe(false);
  expect(isUncertain(new ReceiptConflict('revisá'))).toBe(false);
  expect(keepReceiptAttempt(new ApiError('sesión vencida', 401), true)).toBe(true);
  expect(keepReceiptAttempt(new ApiError('sin permiso', 403), false)).toBe(false);
  expect(keepReceiptAttempt(new ReceiptConflict('revisá'), true)).toBe(false);
});

it('requires every history page before determining pending payments', async () => {
  const active = { number: '42', status: 'active', snapshot: { paymentId: 2 } } as PaymentReceipt;
  const ended = { number: '43', status: 'void', snapshot: { paymentId: 3 } } as PaymentReceipt;
  const read = vi
    .fn()
    .mockResolvedValueOnce({ items: [ended], nextBefore: '43' })
    .mockResolvedValueOnce({ items: [active], nextBefore: null });
  const history = await collectReceiptHistory(read);
  expect(read.mock.calls).toEqual([[undefined], ['43']]);
  expect(pendingReceiptPayments([{ id: 2 }, { id: 3 }, { id: 4 }], history)).toEqual([
    { id: 3 },
    { id: 4 },
  ]);
  read
    .mockResolvedValueOnce({ items: [ended], nextBefore: '43' })
    .mockRejectedValueOnce(new Error('offline'));
  await expect(collectReceiptHistory(read)).rejects.toThrow('offline');
});

it('replays exactly the command after an uncertain response and identifies a conflict', async () => {
  const command = {
    kind: 'issue',
    operationId: '4f48dfa0-fe42-4cdf-9b36-770135160201',
    paymentId: 2,
    observation: '',
    previewToken: 'signed',
  } as const;
  const post = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce({ number: '42' })
    .mockRejectedValueOnce(new ApiError('Revisá nuevamente el recibo.', 409))
    .mockRejectedValueOnce(
      new ApiError('Cerrá la sesión antes de cambiar de método o cuenta.', 409),
    );
  await expect(sendReceiptAttempt(command, post)).rejects.toThrow('offline');
  await expect(sendReceiptAttempt(command, post)).resolves.toEqual({ number: '42' });
  await expect(sendReceiptAttempt(command, post)).rejects.toBeInstanceOf(ReceiptConflict);
  const accessError = await sendReceiptAttempt(command, post).catch((error: unknown) => error);
  expect(keepReceiptAttempt(accessError, true)).toBe(true);
  expect(post.mock.calls).toEqual([[command], [command], [command], [command]]);
});

it('permite sustituir con el pago del predecesor vigente o uno pendiente, nunca con otro vigente', () => {
  const predecessor = {
    number: '41',
    status: 'active',
    snapshot: { paymentId: 1 },
  } as PaymentReceipt;
  const other = { number: '42', status: 'active', snapshot: { paymentId: 2 } } as PaymentReceipt;
  const all = [{ id: 1 }, { id: 2 }, { id: 3 }];
  expect(replacementReceiptPayments(all, [other, predecessor], predecessor)).toEqual([
    { id: 1 },
    { id: 3 },
  ]);
  expect(replacementReceiptPayments(all.slice(1), [other, predecessor], predecessor)).toEqual([
    { id: 3 },
  ]);
});

it('retains only opaque references across reload and queries without replaying a command', async () => {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
    clear: () => values.clear(),
  };
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ actor: 'shared-admin' }))
    .mockResolvedValueOnce(Response.json({ status: 'unconfirmed' }))
    .mockResolvedValueOnce(Response.json({ status: 'cancelled' }));
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('fetch', fetcher);
  try {
    await rememberReceipt(first, 'shared-admin');
    await expect(rememberReceipt(second, 'shared-admin')).rejects.toThrow('Resolvé');
    await expect(rememberReceipt(second, 'another-actor')).rejects.toThrow('Resolvé');
    const write = vi.fn(async () => ({}));
    await expect(startReceiptWrite(write)).rejects.toThrow('Resolvé');
    expect(write).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
    storage.setItem('receipt-operation:v1:' + second, '1');
    expect([...values]).toEqual([
      ['receipt-operation:v1:' + first, '1'],
      ['receipt-operation:v1:' + second, '1'],
    ]);
    expect(pendingReceiptKeys(storage)).toEqual([first, second].sort());
    expect(await verifyReceiptOperation(first, false)).toEqual({ status: 'unconfirmed' });
    expect(pendingReceiptKeys(storage)).toHaveLength(2);
    expect(fetcher.mock.calls[1][1]).toMatchObject({ method: 'GET', body: undefined });
    expect(await verifyReceiptOperation(first, true)).toEqual({ status: 'cancelled' });
    forgetReceipt(first);
    expect(pendingReceiptKeys(storage)).toEqual([second]);
    await expect(startReceiptWrite(write)).rejects.toThrow();
    forgetReceipt(second);
    const mixed = 'aBcDeFaB-1234-4321-8123-123456789abc';
    storage.setItem('receipt-operation:v1:' + mixed, '1');
    expect(pendingReceiptKeys(storage)).toEqual([mixed]);
    forgetReceipt(mixed);
    await startReceiptWrite(write);
    expect(write).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
