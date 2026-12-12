import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { activityLabel, detail, noticeDate, summary } from './notification-contract';
import { PushConsent } from './PushConsent';
import { PortalError } from './http';
import './notifications.css';

async function inbox(body: unknown) {
  const response = await fetch('/api/facilitators/inbox', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      'X-Oberon-Request': '1',
      'X-Oberon-Tab': crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new PortalError(response.status);
  return response.json() as Promise<unknown>;
}
const list = z.array(summary);
export function ParticipantInbox({ onAccessLost }: { onAccessLost: () => void }) {
  const [rows, setRows] = useState<z.infer<typeof list>>();
  const [opened, setOpened] = useState<z.infer<typeof detail>>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const accessLost = useRef(onAccessLost);
  const active = useRef(false);
  const opening = useRef(false);
  useEffect(() => {
    accessLost.current = onAccessLost;
  }, [onAccessLost]);
  useEffect(() => {
    let current = true;
    active.current = true;
    void inbox({ kind: 'list' })
      .then((data) => {
        if (current) setRows(list.parse(data));
      })
      .catch((error) => {
        if (!current) return;
        if (error instanceof PortalError && [401, 403, 404, 503].includes(error.status)) {
          setRows(undefined);
          setOpened(undefined);
          setError('Bandeja no disponible. Comprobá tu acceso o cerrá sesión.');
        } else setError('No pudimos cargar la bandeja. Revisá tu conexión y volvé a intentar.');
      });
    return () => {
      current = false;
      active.current = false;
    };
  }, [retry]);
  async function open(operation: string) {
    if (opening.current) return;
    opening.current = true;
    setPending(true);
    setError('');
    try {
      const item = detail.parse(await inbox({ kind: 'open', operation }));
      if (!active.current) return;
      setOpened(item);
      setRows((old) =>
        old?.map((row) => (row.operation === operation ? { ...row, opened: item.opened } : row)),
      );
    } catch (error) {
      if (!active.current) return;
      if (error instanceof PortalError && [401, 403, 404, 503].includes(error.status)) {
        setOpened(undefined);
        setRows(undefined);
        accessLost.current();
      } else setError('No pudimos abrir el comunicado. Volvé a intentar.');
    } finally {
      opening.current = false;
      if (active.current) setPending(false);
    }
  }
  return (
    <section className="notice-inbox" aria-labelledby="notice-inbox-title" aria-busy={pending}>
      <h2 id="notice-inbox-title">Comunicados</h2>
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              setRetry((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        </p>
      )}
      {opened ? (
        <article>
          <button className="portal-secondary" onClick={() => setOpened(undefined)}>
            Volver a la bandeja
          </button>
          <h3>{opened.title}</h3>
          <p>
            {activityLabel(opened.activityName)} · {noticeDate(opened.issued)}
          </p>
          <p className="notice-message">{opened.message}</p>
        </article>
      ) : rows ? (
        rows.length ? (
          <ul className="notice-list">
            {rows.map((row) => (
              <li key={row.operation}>
                <button disabled={pending} onClick={() => void open(row.operation)}>
                  <strong>{row.title}</strong>
                  <span>
                    {activityLabel(row.activityName)} · {noticeDate(row.issued)}
                  </span>
                  {row.opened === null && <span>Sin abrir</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>No tenés comunicados vigentes.</p>
        )
      ) : (
        !error && <p role="status">Cargando la bandeja…</p>
      )}
      {!opened && rows && <PushConsent request={inbox} />}
    </section>
  );
}
