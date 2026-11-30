import { afterEach, expect, it, vi } from 'vitest';
import {
  PaymentIntent,
  pendingKeys,
  recoverPayment,
  refreshPaymentView,
} from '../client/payment-intent';
import { ApiError } from '../client/api';
const body = {
  person_id: 1,
  period_id: 1,
  date: '2030-01-02',
  amount: '10',
  recipient: 'hernan' as const,
  method: 'cash' as const,
  notes: '',
};
function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    getItem: (k) => map.get(k) ?? null,
    key: (i) => Array.from(map.keys())[i] ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}
it('keeps the original command and key across timeout without accepting a double click', async () => {
  const store = memory();
  const intent = new PaymentIntent(body);
  let reject!: (e: Error) => void;
  const first = vi.fn(
    () =>
      new Promise<{ id: number }>((_, r) => {
        reject = r;
      }),
  );
  const sending = intent.send(store, first);
  await intent.send(store, first);
  expect(first).toHaveBeenCalledTimes(1);
  reject(new Error('timeout'));
  await expect(sending).rejects.toThrow();
  expect(pendingKeys(store)).toEqual([intent.key]);
  const next = new PaymentIntent({ ...body, amount: '15' });
  await expect(next.send(store, first)).rejects.toThrow('pendientes');
  const retry = vi.fn(async () => ({ id: 12 }));
  await intent.send(store, retry);
  expect(retry).toHaveBeenCalledWith(body, intent.key);
  expect(pendingKeys(store)).toEqual([]);
  expect((await next.send(store, retry))?.id).toBe(12);
  expect(next.key).not.toBe(intent.key);
});
it('fails closed on storage failure; preserves an uncertain operation after session loss', async () => {
  const s = memory();
  const intent = new PaymentIntent(body);
  const post = vi.fn(async () => ({ id: 1 }));
  vi.spyOn(s, 'setItem').mockImplementationOnce(() => {
    throw Error('storage');
  });
  await expect(intent.send(s, post)).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
  await expect(
    intent.send(s, async () => {
      throw Error('network');
    }),
  ).rejects.toThrow();
  await expect(
    intent.send(s, async () => {
      throw new ApiError('expired', 401);
    }),
  ).rejects.toThrow();
  expect(pendingKeys(s)).toEqual([intent.key]);
});

it('stores only independent opaque references and never reconstructs a command from storage', async () => {
  const s = memory();
  const first = new PaymentIntent(body);
  const fail = async () => {
    throw Error('timeout');
  };
  await expect(first.send(s, fail)).rejects.toThrow();
  const other = crypto.randomUUID();
  s.setItem('payment-create:v1:' + other, '1');
  expect(pendingKeys(s).sort()).toEqual([first.key, other].sort());
  expect(s.getItem('payment-create:v1:' + first.key)).toBe('1');
  const rebuilt = new PaymentIntent({ ...body, notes: 'different' });
  const send = vi.fn(async () => ({ id: 33 }));
  await expect(rebuilt.send(s, send)).rejects.toThrow('pendientes');
  expect(send).not.toHaveBeenCalled();
  await first.send(s, send);
  expect(pendingKeys(s)).toEqual([other]);
  await first.send(s, send);
  expect(send).toHaveBeenCalledTimes(1);
});
it('keeps confirmed and conclusive rejection separate even if local cleanup fails', async () => {
  const s = memory();
  const done = new PaymentIntent(body);
  vi.spyOn(s, 'removeItem').mockImplementationOnce(() => {
    throw Error('storage');
  });
  await expect(done.send(s, async () => ({ id: 3 }))).resolves.toMatchObject({ id: 3 });
  expect(done.phase).toBe('confirmed');
  const again = vi.fn(async () => ({ id: 4 }));
  await done.send(s, again);
  expect(again).not.toHaveBeenCalled();
  const declined = new PaymentIntent(body);
  const healthy = memory();
  await expect(
    declined.send(healthy, async () => {
      throw new ApiError('closed', 409, { code: 'PAYMENT_REJECTED' });
    }),
  ).rejects.toThrow();
  expect(declined.phase).toBe('failed');
  expect(pendingKeys(healthy)).toEqual([]);
});

it.each([400, 401, 403, 404, 409, 422])(
  'preserves an ambiguous HTTP %i reference',
  async (code) => {
    const storage = memory();
    const intent = new PaymentIntent(body);
    await expect(
      intent.send(storage, async () => {
        throw new ApiError('proxy', code);
      }),
    ).rejects.toThrow();
    expect(pendingKeys(storage)).toEqual([intent.key]);
    expect(intent.phase).toBe('uncertain');
  },
);
it('does not erase previous uncertainty after an application rejection', async () => {
  const storage = memory();
  const intent = new PaymentIntent(body);
  await expect(
    intent.send(storage, async () => {
      throw Error('lost');
    }),
  ).rejects.toThrow();
  await expect(
    intent.send(storage, async () => {
      throw new ApiError('rejected', 422, { code: 'PAYMENT_REJECTED' });
    }),
  ).rejects.toThrow();
  expect(pendingKeys(storage)).toEqual([intent.key]);
  expect(intent.phase).toBe('uncertain');
});
it('allows editing only before dispatch or after a conclusive result', async () => {
  const storage = memory();
  const intent = new PaymentIntent(body);
  const post = vi.fn(async () => ({ id: 5 }));
  vi.spyOn(storage, 'setItem').mockImplementationOnce(() => {
    throw Error('storage');
  });
  await expect(intent.send(storage, post)).rejects.toThrow();
  expect(intent.editable).toBe(true);
  expect(post).not.toHaveBeenCalled();
  storage.setItem('payment-create:v1:other', '1');
  await expect(intent.send(storage, post)).rejects.toThrow('pendientes');
  expect(intent.editable).toBe(true);
  storage.removeItem('payment-create:v1:other');
  await expect(
    intent.send(storage, async () => {
      throw Error('network');
    }),
  ).rejects.toThrow();
  expect(intent.editable).toBe(false);
});
it('recognizes cancellation without discarding another tab reference', async () => {
  const storage = memory();
  const intent = new PaymentIntent(body);
  await expect(
    intent.send(storage, async () => {
      throw Error('lost');
    }),
  ).rejects.toThrow();
  storage.setItem('payment-create:v1:other', '1');
  await expect(
    intent.send(storage, async () => {
      throw new ApiError('cancelled', 409, { code: 'PAYMENT_OPERATION_CANCELLED' });
    }),
  ).rejects.toThrow();
  expect(intent.phase).toBe('cancelled');
  expect(pendingKeys(storage)).toEqual(['other']);
});
afterEach(() => {
  vi.unstubAllGlobals();
});
it('retains unresolved and malformed responses, recovers lost cancellation with the same key', async () => {
  const storage = memory();
  const key = crypto.randomUUID();
  storage.setItem('payment-create:v1:' + key, '1');
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(Error('lost cancellation response'))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'unconfirmed' })))
    .mockResolvedValueOnce(new Response('<html>proxy</html>', { status: 403 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'confirmed', id: -1 })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'cancelled' })));
  vi.stubGlobal('fetch', fetcher);
  await expect(recoverPayment(storage, key, true)).rejects.toThrow();
  expect(pendingKeys(storage)).toEqual([key]);
  expect((await recoverPayment(storage, key)).result.status).toBe('unconfirmed');
  expect(pendingKeys(storage)).toEqual([key]);
  await expect(recoverPayment(storage, key)).rejects.toThrow();
  await expect(recoverPayment(storage, key)).rejects.toThrow();
  expect(pendingKeys(storage)).toEqual([key]);
  expect((await recoverPayment(storage, key, true)).result.status).toBe('cancelled');
  expect(pendingKeys(storage)).toEqual([]);
  for (const call of fetcher.mock.calls)
    expect(new Headers(call[1].headers).get('Idempotency-Key')).toBe(key);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ cancel: true });
});
it('preserves financial confirmation through cleanup and refresh failure and recovers the residue', async () => {
  const storage = memory();
  const key = crypto.randomUUID();
  storage.setItem('payment-create:v1:' + key, '1');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ status: 'confirmed', id: 12 }))),
  );
  vi.spyOn(storage, 'removeItem').mockImplementationOnce(() => {
    throw Error('storage');
  });
  const recovered = await recoverPayment(storage, key);
  expect(recovered.result).toEqual({ status: 'confirmed', id: 12 });
  expect(recovered.warning).toContain('no vuelvas');
  expect(pendingKeys(storage)).toEqual([key]);
  expect(
    await refreshPaymentView(async () => {
      throw Error('query');
    }),
  ).toContain('sin registrar');
  expect((await recoverPayment(storage, key)).result).toEqual(recovered.result);
  expect(pendingKeys(storage)).toEqual([]);
});

it('describes each terminal result without implying a new payment', async () => {
  const { paymentResolutionMessage } = await import('../client/payment-intent');
  expect(paymentResolutionMessage({ status: 'confirmed', id: 42 })).toBe(
    'Pago confirmado. ID histórico: 42. No se generó otro pago.',
  );
  expect(paymentResolutionMessage({ status: 'cancelled' })).toBe(
    'Intento cancelado. No se generó un movimiento mediante esta intención.',
  );
});

it('resolves two simultaneous pending references independently', async () => {
  const storage = memory();
  const confirmed = crypto.randomUUID();
  const cancelled = crypto.randomUUID();
  for (const key of [confirmed, cancelled]) storage.setItem('payment-create:v1:' + key, '1');
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'confirmed', id: 7 })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'cancelled' })));
  vi.stubGlobal('fetch', fetcher);
  expect((await recoverPayment(storage, confirmed)).result).toEqual({ status: 'confirmed', id: 7 });
  expect(pendingKeys(storage)).toEqual([cancelled]);
  expect((await recoverPayment(storage, cancelled, true)).result).toEqual({ status: 'cancelled' });
  expect(pendingKeys(storage)).toEqual([]);
  expect(
    fetcher.mock.calls.map((call) => new Headers(call[1].headers).get('Idempotency-Key')),
  ).toEqual([confirmed, cancelled]);
});
