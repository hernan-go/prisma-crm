// Isolated Vite fixture. No institutional data, authentication, or server writes.
import { useEffect, useState } from 'react';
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
let sent: { activity: number; groups: number[]; title: string; message: string } | undefined;
async function learning(_action: string, raw: unknown) {
  const body = raw as {
    kind: string;
    activity: number;
    groups: number[];
    title: string;
    message: string;
  };
  switch (body.kind) {
    case 'scope': {
      const changed = scopeChanged || document.documentElement.dataset.partialScope === 'true';
      const delay = Number(document.documentElement.dataset.scopeDelay ?? 0);
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (changed && scenario.has('revoke')) throw Object.assign(Error('QA'), { status: 403 });
      if (body.activity === 2)
        return {
          activity: 2,
          activityName: 'Informática',
          mode: 'individual',
          groups: [{ id: 101, day: 1, start: '09:00', end: '10:30' }],
        };
      return {
        activity: 1,
        activityName,
        mode: 'group',
        groups: [
          { id: 1, day: 1, start: '10:00', end: '11:00' },
          ...(changed ? [] : [{ id: 2, day: 3, start: '10:00', end: '11:00' }]),
        ],
      };
    }
    case 'preview':
      if (scenario.has('scope-change') || scenario.has('revoke')) scopeChanged = true;
      return {
        activityName: body.activity === 2 ? 'Informática' : activityName,
        title: body.title,
        message: body.message,
        count: body.groups.length,
        confirmation,
      };
    case 'issue':
      document.documentElement.dataset.issueCount = String(
        Number(document.documentElement.dataset.issueCount ?? 0) + 1,
      );
      if (scenario.has('issue-error')) throw Error('Synthetic receipt unavailable');
      sent = body;
      return { status: 'issued', operation };
    case 'history':
      return sent && sent.activity === body.activity
        ? [
            {
              ...sample,
              title: sent.title,
              message: sent.message,
              activityName: sent.activity === 2 ? 'Informática' : activityName,
              opened: 1,
              count: sent.groups.length,
              recipients: [
                { person: 1, name: 'Ana Ejemplo', opened: sample.issued },
                { person: 2, name: 'Luis Ejemplo', opened: null },
              ].slice(0, sent.groups.length),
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
  const previous = {
    ...sample,
    operation: 'e3a709f6-068a-4ed1-9d42-348fb150fb66',
    title: 'Encuentro anterior',
    opened: sample.issued,
    message: 'A'.repeat(300),
  };
  window.fetch = async (input, init) => {
    if (input !== '/api/facilitators/inbox') return new Response(null, { status: 404 });
    const command = JSON.parse(String(init?.body)) as { kind: string; operation?: string };
    if (command.kind === 'open' && command.operation === previous.operation)
      return Response.json(previous);
    if (command.kind === 'open') first ??= Date.now();
    return Response.json(
      command.kind === 'open'
        ? { ...sample, opened: first }
        : [{ ...sample, opened: first }, previous],
    );
  };
}
const profile = {
  user: operation,
  displayName: 'Alex Ejemplo',
  expiresAt: Date.now() + 3600000,
  canDelegate: false,
  activities: [
    { id: 1, name: activityName },
    { id: 2, name: 'Informática' },
  ],
};
function Fixture() {
  const [checking, setChecking] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const check = (event: Event) => setChecking((event as CustomEvent<boolean>).detail);
    const expire = () => setExpired(true);
    window.addEventListener('qa-check', check);
    window.addEventListener('qa-expire', expire);
    return () => {
      window.removeEventListener('qa-check', check);
      window.removeEventListener('qa-expire', expire);
    };
  }, []);
  return participant ? (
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
      profile={expired ? { ...profile, expiresAt: 0 } : profile}
      checking={checking}
      actor={operation}
      learning={learning}
      blocked={false}
      loadAgenda={async () => ({
        year: 2026,
        month: 12,
        groups: [{ id: 1, day: 1, start: '09:00', end: '10:30', participants: [] }],
      })}
    />
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
