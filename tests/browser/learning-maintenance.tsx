import { createRoot } from 'react-dom/client';
import App from '../../client/App';
import '../../client/styles.css';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { empty } from '../../client/portal/learning-session';
const rows = [1, 2].map((number) => ({
  id: crypto.randomUUID(),
  activity: number,
  number,
  title: 'Clase sintética ' + number,
  revision: 1,
  version: 1,
  publishedVersion: null,
  blocked: false,
  deleted: false,
  changed: true,
}));
let lost = true;
let proof = 0,
  loseRegistration = true;
const registered = new Map<string, number>(),
  cancelled = new Set<string>();
const receipts = new Map<string, unknown>();
async function send(_action: string, raw: unknown) {
  const { command, input } = raw as {
    command: string;
    input: {
      operation: string;
      deleted: boolean;
      id: string;
      items: { id: string }[];
      mutation: { id: string; kind: string };
    };
  };
  if (command === 'list')
    return rows.filter((r) => r.deleted === input.deleted).map((r) => ({ ...r }));
  if (command === 'history') return [{ version: 1 }];
  if (command === 'version') return { ...empty(), title: 'Contenido histórico' };
  if (command === 'backup') return new Blob(['Respaldo sintético'], { type: 'application/zip' });
  if (command === 'check') return { expiresAt: Date.now() + 600000 };
  const id = input.operation;
  if (command === 'register' && !registered.has(id)) {
    registered.set(id, proof);
    if (input.items && loseRegistration) {
      loseRegistration = false;
      throw Error('Synthetic registration response loss');
    }
  }
  if (command === 'cancel' && registered.has(id) && !receipts.has(id)) cancelled.add(id);
  if (cancelled.has(id)) return { state: 'cancelled' };
  if (
    ['register', 'resolve', 'cancel'].includes(command) &&
    registered.has(id) &&
    !receipts.has(id)
  )
    return { state: 'pending', executable: registered.get(id) === proof };
  if (['mutate', 'recover'].includes(command) && registered.get(id) !== proof)
    throw Error('Missing registration');
  if (['register', 'cancel', 'resolve'].includes(command))
    return receipts.has(input.operation)
      ? { state: 'confirmed', result: receipts.get(input.operation) }
      : { state: 'unknown' };
  if (command === 'recover') {
    const result = input.items.map((i) => {
      const row = rows.find((r) => r.id === i.id)!;
      row.deleted = false;
      row.revision++;
      return { ...row };
    });
    receipts.set(input.operation, result);
    if (lost) {
      lost = false;
      throw Error('Synthetic response loss');
    }
    return result;
  }
  if (command === 'mutate') {
    const row = rows.find((r) => r.id === input.mutation.id)!;
    if (input.mutation.kind === 'delete') row.deleted = true;
    if (input.mutation.kind === 'block') row.blocked = true;
    if (input.mutation.kind === 'unblock') row.blocked = false;
    if (input.mutation.kind === 'restore') row.deleted = false;
    row.revision++;
    return { ...row };
  }
  throw Error('Unexpected fixture request');
}

Object.defineProperty(navigator.credentials, 'get', {
  configurable: true,
  value: async () => ({
    id: 'dGVzdA',
    rawId: new Uint8Array([1]).buffer,
    type: 'public-key',
    response: {
      clientDataJSON: new ArrayBuffer(1),
      authenticatorData: new ArrayBuffer(1),
      signature: new ArrayBuffer(1),
      userHandle: null,
    },
    getClientExtensionResults: () => ({}),
  }),
});

window.fetch = async (url, options) => {
  const action = String(url).split('/').pop();
  if (action === 'periods') return Response.json([]);
  if (action === 'learningadmin' && JSON.parse(String(options?.body)).command === 'identity')
    return Response.json({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Responsable de prueba',
    });
  if (action === 'learningverify')
    return Response.json({ challenge: 'dGVzdA', userVerification: 'required' });
  if (action === 'learningfinish')
    return Response.json({
      proof: String(++proof),
      owner: '11111111-1111-4111-8111-111111111111',
      expiresAt: Date.now() + 600000,
    });
  if (
    action === 'learningadmin' &&
    new Headers(options?.headers).get('X-Oberon-Authority') === String(proof)
  ) {
    const result = await send(action, JSON.parse(String(options?.body)));
    return result instanceof Blob ? new Response(result) : Response.json(result);
  }
  return Response.json({}, { status: 503 });
};
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/accesos-pwa']}>
      <App />
    </MemoryRouter>
  </QueryClientProvider>,
);
