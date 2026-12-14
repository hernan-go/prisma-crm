import { useEffect, useRef, useState, type RefObject } from 'react';
import { CircleCheck } from 'lucide-react';
import { z } from 'zod';
import { KnowledgeDialog } from '../KnowledgeDialog';
import {
  activityLabel,
  failureStatus,
  groupSchedule,
  reconcileGroups,
  sameScope,
  history,
  noticeDate,
  noticeText,
  openingCount,
  preview,
  recipientCount,
  scope,
} from './notification-contract';
import { protectTransition } from './updates';
import { useLearningConfirmation, type LearningExitGuard } from './LearningConfirm';
import './notifications.css';

type Activity = { id: number; name: string };
type Scope = z.infer<typeof scope>;
type Preview = z.infer<typeof preview>;
type History = z.infer<typeof history>;
type Draft = { activity: number; groups: number[]; title: string; message: string };

export function Notifications({
  activities,
  send,
  guard,
  blocked,
  checking = false,
  scopeRevision = 0,
}: {
  activities: Activity[];
  send: (action: string, body: unknown) => Promise<unknown>;
  guard: RefObject<LearningExitGuard | null>;
  blocked?: boolean;
  checking?: boolean;
  scopeRevision?: number;
}) {
  const [scopes, setScopes] = useState<Scope[]>();
  const [records, setRecords] = useState<History>();
  const [selectedId, setSelected] = useState<number>();
  const selected = scopes?.find((item) => item.activity === selectedId);
  const [chosen, setGroups] = useState<number[]>([]);
  const groups = reconcileGroups(chosen, selected);
  const [validating, setValidating] = useState(true);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState<{ draft: Draft; result: Preview; scope: Scope }>();
  const [uncertain, setUncertain] = useState(false);
  const [opened, setOpened] = useState<History[number]>();
  const [view, setView] = useState<'new' | 'history'>('new');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [issued, setIssued] = useState(false);
  const [notice, setNotice] = useState('');
  const [revision, refresh] = useState(0);
  const lock = useRef(false);
  const previewButton = useRef<HTMLButtonElement>(null);
  const activitySelect = useRef<HTMLSelectElement>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  const composeButton = useRef<HTMLButtonElement>(null);
  const historyOrigin = useRef<HTMLButtonElement>(null);
  const live = useRef(false);
  const confirm = useLearningConfirmation();
  const dirty = Boolean(title || message || groups.length || ready);
  const titleInfo = noticeText(title, 50),
    messageInfo = noticeText(message, 300);
  const readyScope = ready && scopes?.find((item) => item.activity === ready.draft.activity);
  const readyValid = Boolean(ready && readyScope && sameScope(ready.scope, readyScope));
  const request = (body: unknown) => send('notifications', body);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    const query = (body: unknown) => send('notifications', body);
    async function scoped<T>(load: () => Promise<T>) {
      try {
        return await load();
      } catch (error) {
        if (failureStatus(error) !== 403) throw error;
        return undefined;
      }
    }
    async function load() {
      setValidating(true);
      setLoadError('');
      try {
        if (view === 'history') {
          const lists = await Promise.all(
            activities.map(({ id }) =>
              scoped(async () => history.parse(await query({ kind: 'history', activity: id }))),
            ),
          );
          if (active) {
            const next = lists
              .flatMap((rows) => rows ?? [])
              .sort((a, b) => b.issued - a.issued)
              .slice(0, 10);
            setRecords(next);
            setOpened((old) => next.find((row) => row.operation === old?.operation));
          }
        } else {
          const result = await Promise.all(
            activities.map(({ id }) =>
              scoped(async () => scope.parse(await query({ kind: 'scope', activity: id }))),
            ),
          );
          if (active)
            setScopes(result.filter((item): item is Scope => Boolean(item?.groups.length)));
        }
      } catch {
        if (active) {
          setLoadError('No pudimos cargar Notificaciones. Volvé a intentar.');
          if (view === 'history') {
            setRecords(undefined);
            setOpened(undefined);
          } else setScopes(undefined);
        }
      } finally {
        if (active) setValidating(false);
      }
    }
    if (!blocked && !checking) void load();
    return () => {
      active = false;
    };
  }, [activities, send, revision, scopeRevision, view, blocked, checking]);

  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState === 'visible') refresh((n) => n + 1);
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, []);
  useEffect(() => {
    if (!scopes || validating) return;
    const current = scopes.find((s) => s.activity === selectedId);
    if (!current && selectedId !== undefined) {
      setSelected(undefined);
      setTitle('');
      setMessage('');
      setError('El acceso a esta actividad ya no está disponible.');
    }
    setGroups((old) => {
      const next = reconcileGroups(old, current);
      return next.length === old.length ? old : next;
    });
    if (ready && !readyValid && !uncertain) {
      setReady(undefined);
      setError(
        'Cambió el alcance autorizado. Revisá los grupos y volvé a preparar la vista previa.',
      );
    }
  }, [scopes, selectedId, validating, ready, readyValid, uncertain]);

  useEffect(() => {
    if (!dirty && !pending) return;
    let disposed = false,
      release: (() => void) | undefined;
    void protectTransition('communication', true)
      .then((unlock) => {
        if (disposed) unlock();
        else release = unlock;
      })
      .catch(() => {
        if (!disposed)
          setError(
            'La protección de actualización no está disponible. Conservá esta pantalla abierta.',
          );
      });
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    return () => {
      disposed = true;
      release?.();
      window.removeEventListener('beforeunload', unload);
    };
  }, [dirty, pending]);

  function reset() {
    setTitle('');
    setMessage('');
    setGroups([]);
    setReady(undefined);
    setUncertain(false);
    setError('');
  }
  useEffect(() => {
    const exit: LearningExitGuard = (proceed) => {
      if (lock.current) return false;
      if (!dirty) return true;
      confirm.confirm({
        title: 'Descartar comunicado',
        detail: (
          <p>
            {uncertain
              ? 'La emisión pudo haberse completado. Si salís, verificá el historial antes de volver a redactar.'
              : 'Se perderá la redacción de este comunicado.'}
          </p>
        ),
        action: () => {
          reset();
          proceed();
        },
        sensitive: true,
      });
      return false;
    };
    guard.current = exit;
    return () => {
      if (guard.current === exit) guard.current = null;
    };
  }, [guard, dirty, confirm.confirm, uncertain]);

  async function run(action: () => Promise<void>) {
    if (lock.current || blocked || checking) return;
    lock.current = true;
    setPending(true);
    setError('');
    setNotice('');
    try {
      await action();
    } finally {
      lock.current = false;
      if (live.current) setPending(false);
    }
  }
  function showPreview() {
    if (validating || !selected || !groups.length || !titleInfo.valid || !messageInfo.valid) return;
    const draft = {
      activity: selected.activity,
      groups,
      title: title.trim(),
      message: message.trim(),
    };
    void run(async () => {
      try {
        const result = preview.parse(await request({ kind: 'preview', ...draft }));
        if (live.current) setReady({ draft, result, scope: selected });
      } catch (e) {
        if (live.current)
          setError(
            failureStatus(e) === 409
              ? 'No hay destinatarios vigentes para ese alcance.'
              : 'No pudimos preparar la vista previa. Revisá el alcance y volvé a intentar.',
          );
      }
    });
  }
  function issue() {
    if (!ready || !readyValid || validating) return;
    void run(async () => {
      try {
        const current = scope.parse(
          await request({ kind: 'scope', activity: ready.draft.activity }),
        );
        if (!live.current) return;
        if (!sameScope(ready.scope, current)) {
          if (!uncertain) setReady(undefined);
          setError(
            'Cambió el alcance autorizado. Revisá los grupos y prepará una nueva vista previa.',
          );
          refresh((n) => n + 1);
          return;
        }
      } catch (error) {
        if (live.current) {
          if (failureStatus(error) === 403 && !uncertain) setReady(undefined);
          setError('No pudimos verificar el alcance para emitir. Volvé a intentar.');
          refresh((n) => n + 1);
        }
        return;
      }
      try {
        const receipt = z
          .object({ status: z.enum(['issued', 'removed']), operation: z.uuid() })
          .parse(
            await request({
              kind: 'issue',
              ...ready.draft,
              confirmation: ready.result.confirmation,
            }),
          );
        if (receipt.operation !== ready.result.confirmation.operation)
          throw Error('Unexpected receipt');
        if (!live.current) return;
        reset();
        if (receipt.status === 'issued') setIssued(true);
        else setNotice('El comunicado se emitió y ya no está disponible.');
        refresh((n) => n + 1);
      } catch (e) {
        if (!live.current) return;
        if (failureStatus(e) === 409 && !uncertain) {
          setReady(undefined);
          refresh((n) => n + 1);
          setError('El alcance cambió o la vista previa venció. Volvé a preparar la vista previa.');
        } else {
          setUncertain(true);
          setError(
            'No pudimos confirmar la emisión. Reintentá con este mismo comunicado o verificá el historial antes de redactar otro.',
          );
        }
      }
    });
  }
  return (
    <section className="notice-panel">
      <nav aria-label="Secciones de Notificaciones" className="notice-actions">
        <button
          ref={composeButton}
          type="button"
          aria-pressed={view === 'new'}
          onClick={() => {
            if (view !== 'new') {
              setRecords(undefined);
              setView('new');
            }
          }}
        >
          Nuevo comunicado
        </button>
        <button
          ref={historyButton}
          type="button"
          aria-pressed={view === 'history'}
          onClick={() => {
            if (view !== 'history') {
              const next = () => {
                setRecords(undefined);
                setView('history');
              };
              if (guard.current?.(next) !== false) next();
            }
          }}
        >
          Historial
        </button>
      </nav>
      {view === 'history' && (
        <p className="notice-history-scope">
          Últimos comunicados de todas tus actividades autorizadas.
        </p>
      )}
      {blocked && <p role="status">Operaciones pausadas mientras se verifica tu acceso.</p>}
      {loadError && (
        <p role="alert">
          {loadError}{' '}
          <button
            onClick={() => {
              setLoadError('');
              refresh((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        </p>
      )}
      {view === 'new' && !scopes && !loadError && (
        <p role="status">Consultando el alcance autorizado…</p>
      )}
      {view === 'new' && scopes?.length === 0 && (
        <p>No hay actividades habilitadas para Notificaciones.</p>
      )}
      {error && !ready && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {issued && !blocked && (
        <KnowledgeDialog
          title="Comunicado emitido"
          className="learning-confirm notice-dialog notice-success"
          close={() => setIssued(false)}
          returnFocus={() => activitySelect.current ?? composeButton.current}
        >
          <CircleCheck size={38} aria-hidden="true" />
          <button data-initial-focus onClick={() => setIssued(false)}>
            Aceptar
          </button>
        </KnowledgeDialog>
      )}
      {view === 'new' && Boolean(scopes?.length) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            showPreview();
          }}
        >
          <fieldset aria-label="Nuevo comunicado" disabled={pending || blocked || Boolean(ready)}>
            <label>
              Actividad destinataria
              <select
                ref={activitySelect}
                value={selectedId ?? ''}
                onChange={(e) => {
                  setSelected(e.target.value ? Number(e.target.value) : undefined);
                  setGroups([]);
                }}
              >
                <option value="">Elegí una actividad</option>
                {scopes?.map((s) => (
                  <option key={s.activity} value={s.activity}>
                    {activityLabel(s.activityName)}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <fieldset>
                <legend>{selected.mode === 'group' ? 'Grupos' : 'Turnos individuales'}</legend>
                {selected.mode === 'group' && (
                  <label className="notice-check">
                    <input
                      type="checkbox"
                      checked={groups.length === selected.groups.length}
                      ref={(input) => {
                        if (input)
                          input.indeterminate =
                            groups.length > 0 && groups.length < selected.groups.length;
                      }}
                      onChange={(e) =>
                        setGroups(e.target.checked ? selected.groups.map((g) => g.id) : [])
                      }
                    />{' '}
                    Todos los grupos
                  </label>
                )}
                {selected.groups.map((g) => (
                  <label key={g.id} className="notice-check">
                    <input
                      type="checkbox"
                      checked={groups.includes(g.id)}
                      onChange={(e) =>
                        setGroups(
                          e.target.checked ? [...groups, g.id] : groups.filter((id) => id !== g.id),
                        )
                      }
                    />{' '}
                    {groupSchedule(g)}
                  </label>
                ))}
              </fieldset>
            )}
            <label>
              Título{' '}
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-describedby="notice-title-count"
              />
            </label>
            <small id="notice-title-count">
              {titleInfo.count}/50
              {titleInfo.bytes > 8192 ? ' · El texto supera el límite técnico.' : ''}
            </small>
            <label>
              Mensaje{' '}
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                aria-describedby="notice-message-count"
              />
            </label>
            <small id="notice-message-count">
              {messageInfo.count}/300
              {messageInfo.bytes > 8192 ? ' · El texto supera el límite técnico.' : ''}
            </small>
            <button
              ref={previewButton}
              type="submit"
              disabled={
                checking || validating || !groups.length || !titleInfo.valid || !messageInfo.valid
              }
            >
              Ver vista previa
            </button>
          </fieldset>
        </form>
      )}
      {!blocked &&
        view === 'history' &&
        (records ? (
          records.length ? (
            <ul className="notice-list">
              {records.map((row) => (
                <li key={row.operation}>
                  <button
                    onClick={(event) => {
                      historyOrigin.current = event.currentTarget;
                      setOpened(row);
                    }}
                  >
                    <strong>{row.title}</strong>
                    <span className="notice-meta">
                      <span>{activityLabel(row.activityName)}</span>
                      <time dateTime={new Date(row.issued).toISOString()}>
                        {noticeDate(row.issued)}
                      </time>
                    </span>
                    <span className="notice-counts">
                      {openingCount(row.opened)} · {recipientCount(row.count)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>Todavía no hay comunicados emitidos.</p>
          )
        ) : (
          !loadError && <p role="status">Cargando comunicados…</p>
        ))}
      {ready && !blocked && (
        <KnowledgeDialog
          title="Vista previa"
          className="learning-confirm notice-dialog"
          returnFocus={() =>
            [previewButton.current, activitySelect.current, composeButton.current].find(
              (element) => element?.isConnected && !element.matches(':disabled'),
            ) ?? null
          }
          close={() => {
            if (!lock.current && !uncertain) setReady(undefined);
          }}
        >
          <p>
            {activityLabel(ready.result.activityName)} · {recipientCount(ready.result.count)}
          </p>
          <h3>{ready.result.title}</h3>
          <p className="notice-message">{ready.result.message}</p>
          {error && <p role="alert">{error}</p>}
          <div className="notice-actions">
            <button
              disabled={pending}
              data-initial-focus
              onClick={() => {
                if (uncertain) {
                  guard.current?.(() => {
                    setRecords(undefined);
                    setView('history');
                  });
                } else setReady(undefined);
              }}
            >
              {uncertain ? 'Descartar y ver historial' : 'Volver'}
            </button>
            <button
              className="notice-issue"
              disabled={pending || blocked || checking || validating || !readyValid}
              onClick={issue}
            >
              {pending ? 'Emitiendo…' : uncertain ? 'Reintentar emisión' : 'Confirmar emisión'}
            </button>
          </div>
        </KnowledgeDialog>
      )}
      {!blocked && !validating && opened && (
        <KnowledgeDialog
          title={opened.title}
          className="learning-confirm notice-dialog"
          returnFocus={() =>
            historyOrigin.current?.isConnected ? historyOrigin.current : historyButton.current
          }
          close={() => setOpened(undefined)}
        >
          <p>
            {activityLabel(opened.activityName)} · {noticeDate(opened.issued)}
          </p>
          <p className="notice-message">{opened.message}</p>
          <h3>Destinatarios</h3>
          <p>
            {openingCount(opened.opened)} · {recipientCount(opened.count)}. La apertura no confirma
            lectura.
          </p>
          <ul>
            {opened.recipients.map((r) => (
              <li key={r.person}>
                {r.name} · {r.opened === null ? 'Sin apertura' : noticeDate(r.opened)}
              </li>
            ))}
          </ul>
          <button data-initial-focus onClick={() => setOpened(undefined)}>
            Volver
          </button>
        </KnowledgeDialog>
      )}
      {confirm.dialog}
    </section>
  );
}
