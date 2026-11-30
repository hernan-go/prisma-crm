import { expect, it, vi } from 'vitest';
import {
  receiptMoney,
  displayReceiptNumber,
  receiptDateTime,
} from '../client/receipt-presentation';
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: vi.fn() }) }));

it('keeps decimal precision and consistent document identifiers', () => {
  expect(receiptMoney('12000.50')).toBe('$ 12.000,50');
  expect(receiptMoney('8000.00')).toBe('$ 8.000,00');
  expect(receiptMoney('9999999999.99')).toBe('$ 9.999.999.999,99');
  expect(receiptMoney(null)).toBe('No definido');
  expect(receiptMoney('0.00')).toBe('$ 0,00');
  expect(displayReceiptNumber('42')).toBe('000042');
  expect(displayReceiptNumber('1234567')).toBe('1234567');
  expect(receiptDateTime('2026-11-26 12:00:00')).toBe('26/11/2026 · 12:00');
});
it('replays the fixture correction through lost response, 403 and recovery without duplicate mutation', async () => {
  vi.stubGlobal('window', {});
  vi.stubGlobal(
    'location',
    new URL('http://localhost:5173/tests/browser/payment-receipts.html?uncertain-correction'),
  );
  vi.stubGlobal('document', { getElementById: () => ({}) });
  try {
    await import('./browser/payment-receipts');
    const request = window.fetch;
    const url = '/api/payments/12';
    const command = {
      method: 'PUT',
      headers: { 'Idempotency-Key': 'same-uuid', 'X-Correction-Reason': 'QA' },
      body: JSON.stringify({ amount: '13000.50' }),
    };
    await expect(request(url, command)).rejects.toThrow('perdida');
    expect((await request(url, command)).status).toBe(403);
    expect((await request(url, command)).status).toBe(200);
    expect((await request(url, command)).status).toBe(200);
    const status = await request('/api/payment-receipts/operation-status', {
      headers: { 'Idempotency-Key': 'same-uuid' },
    });
    expect(await status.json()).toEqual({ status: 'confirmed' });
    const payments = await (await request('/api/payments')).json();
    expect(payments).toHaveLength(2);
    expect(payments[0].amount).toBe('13000.50');
    const [account] = await (await request('/api/accounts')).json();
    expect(account.paid).toBe('21000.50');
    expect(account.balance).toBe('8999.50');
    await request('/api/payment-receipts/preview', {
      method: 'POST',
      body: JSON.stringify({
        paymentId: 12,
        observation: '',
        replaces: '40',
      }),
    });
    const substitute = await (
      await request('/api/payment-receipts/operations', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'issue',
          operationId: 'replacement-uuid',
          paymentId: 12,
          observation: '',
          replaces: '40',
          previewToken: 'qa',
        }),
      })
    ).json();
    expect(substitute.replaces).toBe('40');
    const previous = await (await request('/api/payment-receipts/40')).json();
    expect(previous.status).toBe('replaced');
    expect(previous.reason).toBe('Caso de corrección sintética');
    expect(previous.snapshot.amount).toBe('12000.50');
  } finally {
    vi.unstubAllGlobals();
  }
});
