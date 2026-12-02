import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../../client/App';
import type {
  PaymentReceipt,
  ReceiptCommand,
  ReceiptPreviewInput,
  ReceiptSnapshot,
} from '../../shared/payment-receipts';
import '../../client/styles.css';
import Decimal from 'decimal.js';

// Keep the historical November catalog, payments and receipts on the same calendar.
if (typeof window.Date !== 'undefined') {
  window.Date = new Proxy(window.Date, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length ? args : ['2026-11-26T15:00:00Z'], newTarget);
    },
  });
}

const scenario = new URLSearchParams(location.search);
const person = {
  id: 1,
  person_id: 1,
  nombre: 'Persona',
  apellido: 'Sintética',
  public_id: 'QA-01',
  activo: 1,
  payments: [],
  history: [],
};
const people = [
  person,
  ...(scenario.has('density')
    ? Array.from({ length: 11 }, (_, index) => ({
        ...person,
        id: index + 2,
        person_id: index + 2,
        nombre: index === 0 ? 'Nombre compuesto de prueba' : `Cuenta ${index + 2}`,
        public_id: `QA-${index + 2}`,
      }))
    : []),
];
const payments = [
  {
    ...person,
    id: 12,
    date: '2026-11-25',
    method: 'cash',
    recipient: 'jesica',
    amount: '12000.50',
  },
  {
    ...person,
    id: 13,
    date: '2026-11-26',
    method: 'transfer',
    recipient: 'hernan',
    amount: '8000.00',
  },
  ...people.slice(1, 9).map((owner, index) => ({
    ...owner,
    id: 101 + index,
    date: '2026-11-25',
    method: 'cash',
    recipient: 'jesica',
    amount: index === 0 ? '31000.00' : '20000.50',
  })),
];
const accountFor = (owner: (typeof people)[number]) => {
  const paid = payments
    .filter((payment) => payment.person_id === owner.person_id)
    .reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0));
  return {
    ...owner,
    id: owner.person_id + 19,
    amount_due: '30000.00',
    paid: paid.toFixed(2),
    balance: new Decimal('30000.00').minus(paid).toFixed(2),
  };
};
const snapshot: ReceiptSnapshot = {
  version: 1,
  templateVersion: 'administrative-v1',
  resources: { profile: 'generic', version: 'generic-v1', manifestHash: 'synthetic' },
  personId: 1,
  publicId: 'QA-01',
  personName: 'Persona Sintética',
  paymentId: 12,
  accountId: 20,
  periodId: 1,
  period: { year: 2026, month: 11 },
  paymentDate: '2026-11-25',
  amount: '12000.50',
  method: 'cash',
  recipient: 'jesica',
  obligation: '30000.00',
  accumulated: '20000.50',
  balance: '9999.50',
  observation: '',
  activities: [1, 2, 3, 4].map((id) => ({
    enrollmentId: id,
    activityId: id,
    name: 'Actividad sintética ' + id,
    slots: [{ scheduleId: id, day: id, start: '18:00', end: '20:00' }],
  })),
};
function snapshotFor(payment: (typeof payments)[number], observation: string): ReceiptSnapshot {
  const account = accountFor(payment);
  return {
    ...snapshot,
    personId: payment.person_id,
    publicId: payment.public_id,
    personName: `${payment.nombre} ${payment.apellido}`,
    paymentId: payment.id,
    accountId: account.id,
    amount: payment.amount,
    paymentDate: payment.date,
    method: payment.method,
    recipient: payment.recipient,
    observation,
    accumulated: account.paid,
    balance: account.balance,
  };
}
function receipt(
  number: string,
  data: ReceiptSnapshot,
  replaces: string | null = null,
): PaymentReceipt {
  return {
    number,
    snapshot: data,
    status: 'active',
    issuedAt: '2026-11-26 12:00:00',
    actorId: 'qa',
    reason: null,
    endedAt: null,
    endedBy: null,
    replaces,
    replacedBy: null,
    reproduction: { available: true },
  };
}
const rows = [receipt('41', { ...snapshot, paymentId: 99, accountId: 19 })];
if (scenario.has('exports')) {
  const withActivities = (count: number): ReceiptSnapshot => ({
    ...snapshot,
    paymentId: 98,
    personName: 'Apellido compuesto de prueba, Nombre sintético de varias palabras',
    activities: Array.from({ length: count }, (_, index) => ({
      enrollmentId: index + 1000,
      activityId: index + 1000,
      name: 'Actividad sintética de extensión y composición variable ' + (index + 1),
      slots: [
        { scheduleId: null, day: 1, start: '18:00', end: '20:00' },
        { scheduleId: null, day: 3, start: '17:00', end: '18:30' },
      ],
    })),
  });
  rows.push(
    { ...receipt('42', snapshot), actorId: 'shared-admin' },
    { ...receipt('43', withActivities(6)), status: 'replaced', replacedBy: '44' },
    { ...receipt('44', withActivities(22), '43'), actorId: 'shared-admin' },
  );
}
rows[0].status = 'void';
rows[0].reason = 'Caso sintético sin vínculo operativo';
for (const payment of payments.filter((item) => item.person_id !== person.id)) {
  const historical = receipt(String(400 + payment.person_id), snapshotFor(payment, ''));
  historical.status = 'void';
  historical.reason = 'Historial sintético para probar el formato de cuentas';
  rows.push(historical);
}
if (scenario.has('uncertain-correction'))
  rows.push({
    ...receipt('40', snapshot),
    status: 'void',
    reason: 'Caso de corrección sintética',
  });
let serial = scenario.has('exports') ? 45 : 42;
let lastPreview: ReceiptSnapshot | undefined;
let uncertain = scenario.has('uncertain');
let conflict = scenario.has('conflict');
const operations = new Map<string, { command: string; result: PaymentReceipt }>();
const cancelled = new Set<string>();
const reserved = new Set<string>();
const corrections = new Map<string, string>();
let failCorrectionRecovery = scenario.has('uncertain-correction');
const fail = (status: number, message: string) => Response.json({ message }, { status });

window.fetch = async (input, init) => {
  const url = new URL(String(input), location.href);
  const path = url.pathname;
  const method = init?.method ?? 'GET';
  if (url.origin !== location.origin || !path.startsWith('/api/'))
    throw new Error('QA: destino bloqueado');
  if (path === '/api/auth/session')
    return Response.json({
      authenticated: true,
      configured: true,
      method: scenario.has('legacy') ? 'legacy' : 'identity',
      identity: { userId: 'qa', displayName: 'Operador QA', roles: ['admin'] },
    });
  if (path === '/api/periods')
    return Response.json([
      { id: 1, year: 2026, month: 11, status: scenario.has('closed') ? 'closed' : 'open' },
    ]);
  if (path === '/api/accounts') return Response.json(people.map(accountFor));
  if (path === '/api/payments' && method === 'GET') return Response.json(payments);
  if (path === '/api/periods/1/memberships') {
    const personId = url.searchParams.get('person_id');
    if (personId) return Response.json(people.filter(({ id }) => String(id) === personId));
    return Response.json(people.slice(1, 5).map(({ id }) => ({ id, telefono: `341000000${id}` })));
  }
  const owner = people.find(({ id }) => path === `/api/people/${id}`);
  if (owner)
    return Response.json({
      ...owner,
      accounts: [{ ...accountFor(owner), year: 2026, month: 11 }],
      payments: payments
        .filter(({ person_id }) => person_id === owner.id)
        .map((payment) => ({ ...payment, year: 2026, month: 11 })),
    });
  if (['/api/enrollments', '/api/activities'].includes(path)) return Response.json([]);
  if (path.startsWith('/api/payment-receipts') && scenario.has('forbidden'))
    return fail(403, 'Requiere sesión administrativa individual.');
  const key = new Headers(init?.headers).get('Idempotency-Key') ?? '';
  if (path === '/api/payment-receipts/operation-reservation') {
    reserved.add(key);
    return Response.json({ actor: scenario.has('legacy') ? 'shared-admin' : 'qa' });
  }
  if (
    path === '/api/payment-receipts/operation-status' ||
    path === '/api/payment-receipts/operation-cancellation'
  ) {
    const receipt = operations.get(key)?.result;
    if (receipt || corrections.has(key))
      return Response.json({ status: 'confirmed', receiptNumber: receipt?.number });
    if (path.endsWith('cancellation') && reserved.has(key)) cancelled.add(key);
    return Response.json({ status: cancelled.has(key) ? 'cancelled' : 'unconfirmed' });
  }
  if (path === '/api/payment-receipts') {
    if (scenario.has('history-error')) return fail(503, 'Historial sintético no disponible.');
    const personId = url.searchParams.get('person_id');
    const items = rows.filter((row) => !personId || row.snapshot.personId === Number(personId));
    return Response.json({ items: items.reverse(), nextBefore: null });
  }
  if (path === '/api/payment-receipts/preview') {
    const data = JSON.parse(String(init?.body)) as ReceiptPreviewInput;
    const payment = payments.find((p) => p.id === data.paymentId);
    if (!payment) return fail(404, 'Pago sintético inexistente.');
    lastPreview = snapshotFor(payment, data.observation);
    return Response.json({
      snapshot: lastPreview,
      predecessor: null,
      sourceRevision: 'qa',
      expiresAt: Date.now() + (scenario.has('expires') ? 2500 : 300000),
      previewToken: 'qa',
    });
  }
  if (path === '/api/payment-receipts/operations') {
    const raw = String(init?.body);
    const data = JSON.parse(raw) as ReceiptCommand;
    if (cancelled.has(data.operationId)) return fail(409, 'La operación fue cancelada.');
    const old = operations.get(data.operationId);
    if (old)
      return old.command === raw
        ? Response.json(old.result)
        : fail(409, 'El contenido del intento cambió.');
    if (conflict) {
      conflict = false;
      return fail(409, 'Las fuentes cambiaron. Revisá nuevamente el recibo.');
    }
    let result: PaymentReceipt;
    if (data.kind === 'issue' && lastPreview) {
      result = receipt(String(serial++), lastPreview, data.replaces ?? null);
      if (data.replaces) {
        const replaced = rows.find((r) => r.number === data.replaces);
        if (replaced) {
          if (replaced.status === 'active')
            Object.assign(replaced, {
              reason: 'Sustitución administrativa',
              endedAt: '2026-11-26 12:00:00',
              endedBy: 'qa',
            });
          Object.assign(replaced, {
            status: 'replaced',
            replacedBy: result.number,
          });
        }
      }
      rows.push(result);
    } else if (data.kind === 'void') {
      const existing = rows.find((r) => r.number === data.receiptNumber);
      if (!existing) return fail(404, 'Recibo sintético inexistente.');
      Object.assign(existing, { status: 'void', reason: data.reason });
      result = existing;
    } else return fail(422, 'Falta preparar la vista previa.');
    operations.set(data.operationId, { command: raw, result: { ...result } });
    if (uncertain) {
      uncertain = false;
      throw new TypeError('Respuesta sintética perdida.');
    }
    return Response.json(result);
  }
  if (/^\/api\/payment-receipts\/\d+$/.test(path)) {
    const found = rows.find((r) => r.number === path.split('/').at(-1));
    return found ? Response.json(found) : fail(404, 'Recibo sintético inexistente.');
  }
  if (/^\/api\/payments\/\d+$/.test(path) && (method === 'DELETE' || method === 'PUT')) {
    const headers = new Headers(init?.headers);
    const id = headers.get('Idempotency-Key');
    const command = JSON.stringify([
      String(url),
      method,
      init?.body,
      headers.get('X-Correction-Reason'),
    ]);
    if (id && corrections.has(id)) {
      if (corrections.get(id) !== command)
        return fail(409, 'Contenido distinto para la misma clave.');
      if (failCorrectionRecovery) {
        failCorrectionRecovery = false;
        return fail(403, 'Falta de permiso sintética durante la recuperación.');
      }
      return Response.json({ ok: true });
    }
    const index = payments.findIndex((p) => p.id === Number(path.split('/').at(-1)));
    const history = rows.filter((r) => r.snapshot.paymentId === payments[index]?.id);
    if (history.some((r) => r.status === 'active')) return fail(409, 'Anulá el recibo vigente.');
    if (history.length && (!headers.has('Idempotency-Key') || !headers.has('X-Correction-Reason')))
      return fail(422, 'Falta el motivo o la clave.');
    if (index < 0) return fail(404, 'Pago sintético inexistente.');
    if (method === 'DELETE') payments.splice(index, 1);
    else Object.assign(payments[index], JSON.parse(String(init?.body)));
    if (id) {
      corrections.set(id, command);
      if (scenario.has('uncertain-correction') && corrections.size === 1)
        throw new TypeError('Respuesta de corrección sintética perdida.');
    }
    return Response.json({ ok: true });
  }
  return fail(404, 'Ruta fuera del fixture sintético.');
};

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[scenario.has('person') ? '/personas/1' : '/pagos']}>
      <App />
    </MemoryRouter>
  </QueryClientProvider>,
);
