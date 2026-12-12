// Isolated Vite fixture. No institutional data, authentication, or server writes.
import { createRoot } from 'react-dom/client';
import { FacilitatorWorkspace } from '../../client/portal/FacilitatorWorkspace';
import { PortalView } from '../../client/portal/PortalView';
import '../../client/portal/portal.css';
import '../../client/portal/learning.css';

const activityName = 'Inclusión Digital +50';
const operation = 'd3a709f6-068a-4ed1-9d42-348fb150fb66';
const sample = {
  operation,
  activityName,
  title: 'Cambio de horario',
  message: 'El próximo encuentro empieza a las 10. ¡Nos vemos! 👋',
  issued: Date.now(),
  opened: null,
};
const confirmation = {
  operation,
  expires: Date.now() + 300000,
  audience: 'synthetic',
  signature: 'synthetic',
};
const scenario = new URLSearchParams(location.search);
let scopeChanged = false;
let sent = false;
async function learning(_action: string, raw: unknown) {
  const body = raw as { kind: string; title: string; message: string };
  switch (body.kind) {
    case 'scope':
      return {
        activity: 1,
        activityName,
        groups: [
          { id: 1, day: 1, start: '10:00', end: '11:00' },
          ...(scopeChanged ? [] : [{ id: 2, day: 3, start: '10:00', end: '11:00' }]),
        ],
      };
    case 'preview':
      if (scenario.has('scope-change')) scopeChanged = true;
      return { activityName, title: body.title, message: body.message, count: 2, confirmation };
    case 'issue':
      sent = true;
      return { status: 'issued', operation };
    case 'history':
      return sent
        ? [
            {
              ...sample,
              opened: 1,
              count: 2,
              recipients: [
                { person: 1, name: 'Ana Ejemplo', opened: sample.issued },
                { person: 2, name: 'Luis Ejemplo', opened: null },
              ],
            },
          ]
        : [];
    default:
      throw Error('Unexpected synthetic command');
  }
}
const participant = scenario.has('participant');
if (participant) {
  let first: number | null = null;
  window.fetch = async (input, init) => {
    if (input !== '/api/facilitators/inbox') return new Response(null, { status: 404 });
    const command = JSON.parse(String(init?.body)) as { kind: string };
    if (command.kind === 'open') first ??= Date.now();
    return Response.json(
      command.kind === 'open' ? { ...sample, opened: first } : [{ ...sample, opened: first }],
    );
  };
}
createRoot(document.getElementById('root')!).render(
  participant ? (
    <PortalView
      participant
      state={{
        kind: 'authenticated',
        identity: { context: 'participant', displayName: 'Ana Ejemplo' },
        expiresAt: Date.now() + 60000,
      }}
      busy={false}
      onLogin={() => {}}
      onLogout={() => location.reload()}
      onRetry={() => location.reload()}
    />
  ) : (
    <FacilitatorWorkspace
      profile={{
        user: operation,
        displayName: 'Alex Ejemplo',
        expiresAt: Date.now() + 60000,
        canDelegate: false,
        activities: [{ id: 1, name: activityName }],
      }}
      actor={operation}
      learning={learning}
      blocked={false}
      loadAgenda={async () => ({ year: 2026, month: 12, groups: [] })}
    />
  ),
);
