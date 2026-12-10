import { createRoot } from 'react-dom/client';
import { FacilitatorAccess } from '../../client/FacilitatorAccess';
import { empty } from '../../client/portal/learning-session';

// Standalone loopback regression fixture. All identities, receipts and responses are synthetic.
const root = createRoot(document.getElementById('root')!);
const results = document.createElement('pre');
document.body.prepend(results);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(label: string, read: () => T | undefined | false) {
  const end = performance.now() + 8000;
  while (performance.now() < end) {
    const value = read();
    if (value) return value;
    await pause(30);
  }
  throw Error(label);
}
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label && !b.matches(':disabled'),
  );
const click = async (label: string) => (await until(label, () => button(label))).click();
function setInput(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const fieldType = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(fieldType.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const title = () =>
  document.querySelector<HTMLTextAreaElement>('.learning-title textarea') ?? undefined;
const id = crypto.randomUUID(),
  actor = crypto.randomUUID(),
  owner = crypto.randomUUID(),
  delegation = crypto.randomUUID();
const draft = { ...empty(), title: 'Initial' };
const row = {
  id,
  activity: 1,
  number: 1,
  revision: 1,
  version: 1,
  publishedVersion: null,
  blocked: false,
  deleted: false,
  changed: false,
};
const fixture = new URLSearchParams(location.search);
const loginOnly = fixture.has('login');
const agendaOnly = fixture.has('agenda');
const agendaActivities = [
  { id: 1, name: 'Taller grupal QA' },
  { id: 2, name: 'Taller individual QA' },
  { id: 3, name: 'Taller sin turnos QA' },
];
const sharedPerson = { id: 7, name: 'Persona compartida QA', phone: '5491100000000' };
const agendaGroups = {
  1: [
    {
      id: 10,
      day: 3,
      start: '09:00:00',
      end: '10:00:00',
      participants: [
        { id: 1, name: 'Persona grupal A', phone: '5491100000001' },
        { id: 2, name: 'Persona grupal B', phone: null },
      ],
    },
  ],
  2: [
    { id: 25, day: 3, start: '11:00:00', end: '12:00:00', participants: [] },
    { id: 24, day: 3, start: '10:00:00', end: '11:00:00', participants: [sharedPerson] },
    {
      id: 26,
      day: 5,
      start: '15:00:00',
      end: '16:00:00',
      participants: [{ id: 3, name: 'Persona viernes QA', phone: null }],
    },
    {
      id: 21,
      day: 3,
      start: '08:00:00',
      end: '09:00:00',
      participants: [{ id: 4, name: 'Persona individual A', phone: null }],
    },
    { id: 22, day: 3, start: '09:00:00', end: '10:00:00', participants: [sharedPerson] },
  ],
  3: [],
};

let signedIn = false;
let delegated = false,
  authority = 200,
  expiry = Date.now() + 180000,
  saves = 0,
  renewals = 0,
  exits = 0;
let saveMode: 'normal' | 'delay' | 'uncertain' | 'reject' = 'normal',
  finish: (() => void) | undefined;
function mockRequest(action: string, body: Record<string, unknown>, headers: Headers) {
  const profile = {
    user: actor,
    displayName: 'Docente QA',
    expiresAt: expiry,
    canDelegate: false,
    activities: agendaOnly ? agendaActivities : [{ id: 1, name: 'Taller' }],
  };
  switch (action) {
    case 'login':
      signedIn = true;
      return Response.json({});
    case 'workspace':
      if (loginOnly && !signedIn) return new Response(null, { status: 401 });
      if (delegated && !headers.has('X-Oberon-Authority'))
        return new Response(null, { status: 403 });
      return authority === 200
        ? Response.json({ ...profile, canDelegate: delegated })
        : new Response(null, { status: authority });
    case 'activity':
      return new Response('{}', { status: authority });
    case 'begin':
      return Response.json({
        challenge: 'dGVzdA',
        rpId: 'localhost',
        userVerification: 'preferred',
      });
    case 'finish':
      return Response.json({ proof: 'synthetic' });
    case 'profiles':
      return Response.json({
        profiles: [{ user_id: actor, display_name: 'Docente QA', suspended: 0 }],
        activities: profile.activities,
        assignments: [{ user_id: actor, activity_id: 1 }],
        delegations: [],
        sessions: [],
        instructors: [],
      });
    case 'delegate':
      if (body.kind === 'renew') {
        renewals++;
        expiry += 60000;
      }
      if (body.kind === 'exit') exits++;
      return Response.json({ id: delegation, warnAt: expiry - 1000, expiresAt: expiry });
    case 'agenda': {
      if (authority !== 200) return new Response(null, { status: authority });
      const activity = body.activity === 1 ? 1 : body.activity === 2 ? 2 : 3;
      return Response.json({
        groups: agendaOnly ? agendaGroups[activity] : [],
        year: 2026,
        month: 12,
      });
    }
    case 'classlist':
      return Response.json([{ ...row, title: draft.title }]);
    case 'classdetail':
      return Response.json({ ...row, draft });
    case 'classregister':
      return Response.json({ state: 'pending', executable: true });
    case 'classcancel':
      return Response.json({ state: 'cancelled' });
    case 'classresolve':
      return Response.json({ state: 'unknown' });
    case 'classsave': {
      saves++;
      if (saveMode === 'uncertain') throw Error('synthetic timeout');
      if (saveMode === 'reject') return new Response(null, { status: 429 });
      if (saveMode === 'delay')
        return new Promise<Response>((resolve) => {
          finish = () => resolve(Response.json(row));
        });
      return Response.json(row);
    }
    case 'available':
    case 'logout':
    case 'resume':
      return Response.json({});
    default:
      throw Error('Unexpected action ' + action);
  }
}
async function openClass() {
  await click('Clases');
  await click('Clase 1');
  return until('title', title);
}
async function validate() {
  let workspaceBarrier: Promise<void> | undefined;
  window.fetch = async (input, init) => {
    const url = new URL(String(input), location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/facilitators/'))
      throw Error('Unexpected URL');
    if (url.pathname.endsWith('/workspace')) await workspaceBarrier;
    return mockRequest(
      url.pathname.split('/').pop()!,
      JSON.parse(String(init?.body)),
      new Headers(init?.headers),
    );
  };
  const pass = (label: string) => {
    results.textContent += label + '\n';
  };
  const focus = () => window.dispatchEvent(new Event('focus'));
  root.render(<FacilitatorAccess key="personal" />);
  if (agendaOnly) {
    window.addEventListener('qa-revoke-agenda', () => {
      authority = 403;
      window.dispatchEvent(new Event('focus'));
    });
  }
  if (loginOnly || agendaOnly) return;
  let field = await openClass();
  field.focus();
  field.setSelectionRange(1, 3);
  let grant!: () => void;
  workspaceBarrier = new Promise<void>((resolve) => {
    grant = resolve;
  });
  focus();
  await pause(80);
  if (document.activeElement !== field || field.selectionStart !== 1 || field.selectionEnd !== 3)
    throw Error('Revalidation interrupted selection');
  if (field.matches(':disabled')) throw Error('Revalidation disabled the editor');
  if (button('Publicar clase')) throw Error('Revalidation allowed a protected action');
  if (document.querySelector('.learning-feedback')?.textContent?.trim())
    throw Error('Revalidation inserted an inline notice above the editor');
  grant();
  workspaceBarrier = undefined;
  await pause(80);
  pass('R2 · conserva selección y bloquea el guardado durante la comprobación');
  saveMode = 'delay';
  setInput(field, 'First');
  await until('delayed autosave', () => finish);
  setInput(field, 'Later');
  await pause(100);
  saveMode = 'normal';
  finish!();
  await until(
    'second autosave without revision change',
    () => saves === 2 && !document.querySelector('.learning-feedback')?.textContent?.trim(),
  );
  if (field.value !== 'Later') throw Error('lost edit');
  if (button('Guardar ahora') || button('Reintentar guardado'))
    throw Error('Clean editor still exposes a save action');
  pass('002 · segunda escritura automática, revisión 1');
  saveMode = 'reject';
  setInput(field, 'Local');
  await until('initial rejection', () => saves === 3);
  await pause(3300);
  if (saves !== 3) throw Error('retry loop');
  pass('002 · 429 persistente sin bucle');
  for (const code of [429, 503, 200]) {
    authority = code;
    focus();
    await until(
      'authority ' + code,
      () =>
        field === title() &&
        field.value === 'Local' &&
        field.matches(':disabled') === (code !== 200) &&
        (code === 200 || !button('Reintentar guardado')),
    );
    await pause(100);
    if (field !== title() || field.matches(':disabled') !== (code !== 200))
      throw Error('authority ' + code);
    pass('003 · ' + code + ' conserva la instancia y restringe/habilita edición');
  }
  authority = 403;
  focus();
  await until('403 removes content', () => !title() && !!button('Ingresar'));
  pass('003 · 403 retira el editor');
  authority = 200;
  expiry = Date.now() + 3500;
  root.render(<FacilitatorAccess key="expiry" />);
  field = await openClass();
  setInput(field, 'Expired');
  authority = 503;
  focus();
  await until('expiry removes content', () => !title() && !!button('Ingresar'));
  pass('003 · vencimiento efectivo retira el borrador tras 503');
  authority = 200;
  expiry = Date.now() + 120000;
  delegated = true;
  saveMode = 'uncertain';
  // A synthetic authenticator exercises the UI flow without hardware or a real credential.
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
  root.render(null);
  await until('previous access unmounted', () => !document.querySelector('input[name=user]'));
  root.render(<FacilitatorAccess key="delegate" />);
  const identity = await until('owner input', () =>
    document.querySelector<HTMLInputElement>('input[name=user]'),
  );
  setInput(identity, owner);
  await click('Verificar identidad');
  await until('open menu', () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Abrir menú"]'),
  ).then((b) => b.click());
  const select = await until('assigned profile', () =>
    document.querySelector<HTMLSelectElement>('dialog select'),
  );
  select.value = actor;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await until('delegated access', () =>
    Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.startsWith('Tomar acceso PWA de '),
    ),
  ).then((b) => b.click());
  await until('delegation active', () => button('Renovar'));
  field = await openClass();
  setInput(field, 'Pending');
  const leave = await until('exit control', () => button('Salir del control delegado'));
  leave.focus();
  leave.click();
  await until('discard dialog', () =>
    document.querySelector<HTMLDialogElement>('dialog.learning-confirm[open]'),
  );
  if (document.activeElement?.textContent?.trim() !== 'Volver')
    throw Error('discard initial focus');
  await click('Volver');
  await until('discard focus restored', () => document.activeElement === leave);
  if (exits || field.value !== 'Pending') throw Error('discard cancellation lost draft');
  pass('UX-03 · salida cancelada conserva borrador y foco');
  await click('Renovar');
  await until('renew dirty', () => renewals === 1 && !field.matches(':disabled'));
  if (field !== title() || field.value !== 'Pending') throw Error('lost dirty delegation');
  await until('pending receipt', () => button('Consultar recibo y completar operación'));
  await click('Salir del control delegado');
  if (exits || field !== title()) throw Error('exit crossed pending write');
  await click('Renovar');
  await until(
    'renew uncertain',
    () => renewals === 2 && !!button('Consultar recibo y completar operación'),
  );
  if (field !== title() || field.value !== 'Pending') throw Error('lost uncertain delegation');
  pass('004 · dos renovaciones, misma instancia y salida vetada en incertidumbre');
  authority = 503;
  focus();
  await until('delegate restricted', () => field.matches(':disabled') && !button('Renovar'));
  authority = 200;
  await pause(120);
  focus();
  await until('delegate verified', () => !!button('Renovar'));
  authority = 403;
  focus();
  await until('delegate revoked', () => !title());
  pass('003 · delegación 503 → 200 → 403');
  pass('R1 OK');
}
void validate().catch((error: unknown) => {
  results.textContent += 'FALLO · ' + String(error);
});
