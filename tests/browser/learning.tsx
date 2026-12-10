import { createRoot } from 'react-dom/client';
import { FacilitatorWorkspace } from '../../client/portal/FacilitatorWorkspace';
import { learningRequest } from '../../shared/learning';
import { type Transport } from '../../client/portal/learning-session';
const items = new Map<
  string,
  {
    id: string;
    activity: number;
    number: number;
    revision: number;
    blocked: boolean;
    deleted: boolean;
    version: number;
    changed: boolean;
    publishedVersion: number | null;
    draft: unknown;
    title: string;
  }
>();
const withdrawal = new URLSearchParams(location.search).get('withdrawal');
const waitForEvent = (name: string) =>
  new Promise<void>((resolve) => window.addEventListener(name, () => resolve(), { once: true }));
let authority = true;
if (withdrawal) {
  const id = crypto.randomUUID();
  items.set(id, {
    id,
    activity: 1,
    number: 1,
    revision: 2,
    blocked: false,
    deleted: false,
    version: 1,
    changed: false,
    publishedVersion: 1,
    draft: { format: 1, title: 'Retiro QA', description: '', blocks: [], materials: [] },
    title: 'Retiro QA',
  });
  window.addEventListener('learning-qa-lose-authority', () => {
    authority = false;
  });
}
if (new URLSearchParams(location.search).has('r42')) {
  for (const number of [7, 19]) {
    const id = crypto.randomUUID();
    const title =
      'Una clase con un título extenso sobre prácticas y herramientas para cuidar los datos personales en internet';
    const materials = [
      { title: 'Guía externa', url: 'https://example.org/guia' },
      {
        title:
          'Material complementario de seguridad digital y prevención de fraudes para facilitadores.pdf',
        pdfId: crypto.randomUUID(),
      },
      ...(number === 19
        ? [{ title: 'Ejercicios para la próxima clase.pdf', pdfId: crypto.randomUUID() }]
        : []),
    ];
    items.set(id, {
      id,
      activity: 1,
      number,
      revision: 2,
      blocked: false,
      deleted: false,
      version: 1,
      changed: false,
      publishedVersion: number === 7 ? 1 : null,
      title,
      draft: { format: 1, title, description: 'Descripción de laboratorio', blocks: [], materials },
    });
  }
}
const send: Transport = async (action, body) => {
  if (action === 'classdownload') return new Blob(['%PDF-1.7'], { type: 'application/pdf' });
  if (action === 'classupload') {
    document.documentElement.dataset.pdfStarted = 'true';
    await waitForEvent('learning-qa-finish-pdf');
    if (withdrawal === 'pdf-pending') throw { status: 503 };
    return { pdfId: crypto.randomUUID(), title: 'PDF sintético' };
  }
  if (action === 'classregister') {
    const { mutation } = learningRequest.parse(body);
    if (mutation.kind === 'withdraw') document.documentElement.dataset.withdrawRegistered = 'true';
    return { state: 'pending', executable: true };
  }
  if (action === 'classresolve' && withdrawal) {
    return { state: withdrawal === 'conflict' ? 'obsolete' : 'unknown' };
  }
  if (action === 'classlist') return [...items.values()];
  if (action === 'classdetail') return items.get((body as { id: string }).id);
  const { mutation, activity } = learningRequest.parse(body);
  if (mutation.kind === 'create') {
    const row = {
      id: crypto.randomUUID(),
      activity,
      number: items.size + 1,
      revision: 1,
      blocked: false,
      deleted: false,
      version: 1,
      changed: true,
      publishedVersion: null,
      draft: mutation.content,
      title: mutation.content.title,
    };
    items.set(row.id, row);
    return row;
  }
  const row = items.get(mutation.id);
  if (!row) throw Error('Clase sintética ausente.');
  if (mutation.kind === 'save') {
    row.draft = mutation.content;
    row.title = mutation.content.title;
  }
  if (mutation.kind === 'publish') row.publishedVersion = ++row.version;
  if (mutation.kind === 'withdraw') {
    if (withdrawal) {
      document.documentElement.dataset.withdrawing = 'true';
      await waitForEvent('learning-qa-finish-withdrawal');
      if (withdrawal === 'uncertain') throw { status: 503 };
      if (withdrawal === 'conflict') throw { status: 409 };
      if (withdrawal === 'denied') throw { status: 403 };
    }
    row.publishedVersion = null;
  }
  row.changed = true;
  row.revision++;
  return row;
};
createRoot(document.getElementById('root')!).render(
  <FacilitatorWorkspace
    actor="synthetic"
    profile={{
      user: 'synthetic',
      displayName: 'Docente de prueba',
      expiresAt: Date.now() + 600000,
      canDelegate: false,
      pdfMaterials: true,
      activities: [{ id: 1, name: 'Taller' }],
    }}
    learning={send}
    canOperate={() => authority}
    loadAgenda={async () => ({ year: 2026, month: 12, groups: [] })}
    blocked={false}
    generation={0}
  />,
);
