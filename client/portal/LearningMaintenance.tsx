import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { z } from 'zod';
import { learningContent } from '../../shared/learning';
import {
  intentOutcome,
  pendingMessage,
  submitRegistered,
  definitiveRejection,
  summary,
  statusOf,
  type Transport,
} from './learning-session';
import { useLearningConfirmation } from './LearningConfirm';
import { LearningPreview } from './LearningPreview';
import './learning.css';
import { protectTransition } from './updates';
const item = summary.extend({ title: z.string() });
type Item = z.infer<typeof item>;
type Command =
  | {
      operation: string;
      activity: number;
      mutation: { kind: string; expectedRevision: number; id: string; version?: number };
    }
  | { operation: string; items: { activity: number; id: string; expectedRevision: number }[] };
export function LearningMaintenance({
  send,
  activity,
  guard,
  revoked,
  protection,
  onBusy,
  blocked = false,
  checking = false,
}: {
  send: Transport;
  activity?: number;
  guard?: RefObject<(() => boolean) | null>;
  revoked: () => void;
  protection?: (active: boolean) => void;
  blocked?: boolean;
  checking?: boolean;
  onBusy?: (active: boolean) => void;
}) {
  const { confirm, dialog, close } = useLearningConfirmation(checking);
  const unavailable = useRef(blocked);
  unavailable.current = blocked || checking;
  useEffect(() => {
    if (blocked) close();
  }, [blocked, close]);
  const [loaded, setLoaded] = useState(false);
  const admin = activity === undefined;
  const [rows, list] = useState<Item[]>([]),
    [trash, setTrash] = useState(false),
    [more, next] = useState(false);
  const [selected, select] = useState<Item[]>([]),
    [focus, setFocus] = useState<Item>();
  const [versions, history] = useState<number[]>([]),
    [page, hasPage] = useState(false);
  const [preview, show] = useState<z.infer<typeof learningContent>>();
  const [reference, setReference] = useState(''),
    [message, notice] = useState(''),
    [busy, wait] = useState(false);
  const pending = useRef<Command | undefined>(undefined),
    locked = useRef(false),
    alive = useRef(true);
  const retained = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      retained.current?.();
      retained.current = undefined;
      protection?.(false);
    };
  }, [protection]);
  useEffect(() => {
    const safe = () => !locked.current && !pending.current;
    if (guard) guard.current = safe;
    const warn = (e: BeforeUnloadEvent) => {
      if (!safe()) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      if (guard?.current === safe) guard.current = null;
      window.removeEventListener('beforeunload', warn);
    };
  }, [guard]);
  async function run(work: () => Promise<void>) {
    if (locked.current || unavailable.current) return;
    locked.current = true;
    onBusy?.(true);
    protection?.(true);
    wait(true);
    notice('');
    let release: (() => void) | undefined;
    try {
      release = retained.current ?? (await protectTransition('write'));
      if (alive.current) await work();
    } catch (e) {
      if (alive.current) {
        if ([401, 403].includes(statusOf(e))) revoked();
        else if (definitiveRejection(e) && !pending.current)
          notice('Solicitud rechazada. Revisá los datos o reintentá más tarde.');
        else
          notice(
            statusOf(e) === 409
              ? 'Hay un conflicto. Consultá el resultado antes de continuar.'
              : 'No se pudo confirmar la operación.',
          );
      }
    } finally {
      locked.current = false;
      onBusy?.(false);
      retained.current = alive.current && pending.current ? release : undefined;
      if (!retained.current) release?.();
      if (alive.current) {
        protection?.(!!pending.current);
        wait(false);
      }
    }
  }
  const call = (command: string, input: unknown) =>
    admin ? send('learningadmin', { command, input }) : send('class' + command, input);
  async function load(deleted: boolean, after?: string) {
    const result = item
      .array()
      .max(20)
      .parse(
        await call(
          admin ? 'list' : deleted ? 'trash' : 'list',
          admin ? { deleted, after } : { activity, after },
        ),
      );
    if (!alive.current) return;
    list(after ? [...rows, ...result] : result);
    setTrash(deleted);
    setLoaded(true);
    next(result.length === 20);
    if (!after) select([]);
    setFocus(undefined);
    show(undefined);
    history([]);
  }
  const initialLoad = useEffectEvent(() => void run(() => load(false)));
  const started = useRef(false);
  useEffect(() => {
    if (!admin || started.current || blocked || checking) return;
    started.current = true;
    initialLoad();
  }, [admin, blocked, checking]);
  async function browse(row: Item, before?: number) {
    const result = z
      .object({ version: z.number().int().positive() })
      .array()
      .max(20)
      .parse(await call('history', { activity: row.activity, id: row.id, before }));
    if (!alive.current) return;
    setFocus(row);
    history(before ? [...versions, ...result.map((v) => v.version)] : result.map((v) => v.version));
    hasPage(result.length === 20);
    show(undefined);
  }
  function validateReceipt(cmd: Command, result: unknown) {
    const targets = 'items' in cmd ? cmd.items : [{ ...cmd.mutation, activity: cmd.activity }];
    const receipts =
      'items' in cmd
        ? summary.array().length(targets.length).parse(result)
        : [summary.parse(result)];
    for (const target of targets) {
      const row = receipts.find(
        (value) => value.id === target.id && value.activity === target.activity,
      );
      if (!row || row.revision !== target.expectedRevision + Number(row.changed))
        throw Error('Unexpected learning receipt');
    }
  }
  async function submit(
    cmd: Command,
    mode: 'submit' | 'register' | 'resolve' | 'cancel' = 'submit',
  ) {
    const first = !pending.current;
    pending.current = cmd;
    const outcome =
      mode === 'submit'
        ? await submitRegistered(
            call,
            'items' in cmd ? 'recover' : admin ? 'mutate' : cmd.mutation.kind,
            cmd,
            first,
            () => alive.current,
            () => {
              pending.current = undefined;
            },
          )
        : intentOutcome.parse(await call(mode, cmd));
    if (!alive.current) return;
    if (outcome.state === 'pending' || outcome.state === 'unknown') {
      notice(pendingMessage(outcome));
      return;
    }
    if (outcome.state === 'confirmed') validateReceipt(cmd, outcome.result);
    pending.current = undefined;
    const message =
      outcome.state === 'confirmed'
        ? 'Cambio confirmado.'
        : outcome.state === 'cancelled'
          ? 'Cancelación definitiva confirmada.'
          : 'La revisión original ya no puede aplicarse.';
    try {
      await load(trash);
      notice(message);
    } catch (error) {
      if ([401, 403].includes(statusOf(error))) throw error;
      notice(message + ' Actualizá el listado.');
    }
  }
  function control(mode: 'register' | 'resolve' | 'cancel') {
    const cmd = pending.current;
    if (!cmd) return;
    const proceed = () => {
      if (pending.current === cmd) void run(() => submit(cmd, mode));
    };
    if (mode === 'cancel')
      confirm({
        title: 'Cancelar intención',
        detail:
          'Si sigue pendiente, ya no podrá ejecutarse. Si se confirmó, se conservará el resultado.',
        sensitive: true,
        action: proceed,
      });
    else proceed();
  }
  const change = (
    row: Item,
    kind: 'restore' | 'delete' | 'block' | 'unblock' | 'checkpoint',
    version?: number,
  ) => {
    const titles = {
      restore: version ? 'Restaurar versión' : 'Restaurar a borrador',
      delete: 'Enviar a papelera',
      block: 'Bloquear publicación',
      unblock: 'Desbloquear publicación',
      checkpoint: 'Crear versión',
    };
    const effects = {
      restore: 'La clase quedará como borrador y conservará su bloqueo si existe.',
      delete: 'La clase se moverá a la papelera y se retirará su publicación.',
      block: 'Se retirará la publicación y se impedirán nuevas publicaciones.',
      unblock: 'La clase podrá publicarse en una acción posterior.',
      checkpoint: 'Se guardará una versión del borrador confirmado.',
    };
    confirm({
      title: titles[kind],
      detail: (
        <>
          <p>
            Actividad {row.activity} · Clase {row.number} · {row.title}
            {version ? ' · Versión ' + version : ''}
          </p>
          <p>{effects[kind]}</p>
        </>
      ),
      sensitive: kind === 'delete' || kind === 'block',
      action: () => {
        if (pending.current) return;
        void run(() =>
          submit({
            operation: crypto.randomUUID(),
            activity: row.activity,
            mutation: { kind, id: row.id, expectedRevision: row.revision, version },
          }),
        );
      },
    });
  };
  function restoreSelection() {
    const targets = selected;
    confirm({
      title: 'Restaurar selección',
      detail: (
        <>
          <p>
            Las {targets.length} clases volverán a borrador en una sola operación. Se conservarán
            los bloqueos.
          </p>
          <ul>
            {targets.map((v) => (
              <li key={v.id}>
                Actividad {v.activity} · Clase {v.number} · {v.title} · rev. {v.revision}
              </li>
            ))}
          </ul>
        </>
      ),
      action: () => {
        if (pending.current) return;
        void run(() =>
          submit({
            operation: crypto.randomUUID(),
            items: targets.map((v) => ({
              id: v.id,
              activity: v.activity,
              expectedRevision: v.revision,
            })),
          }),
        );
      },
    });
  }
  async function inspect(operation: string) {
    const result = z
      .object({
        state: z.enum(['confirmed', 'pending', 'cancelled', 'unknown']),
        items: z.array(
          z.object({ class_id: z.string(), revision: z.number(), action: z.string() }),
        ),
      })
      .parse(await call('inspect', operation));
    if (!alive.current) return;
    notice(
      result.state === 'cancelled'
        ? 'Cancelación confirmada.'
        : result.state === 'pending'
          ? 'Registrada y pendiente.'
          : result.state === 'unknown'
            ? 'El resultado sigue incierto.'
            : 'Confirmada: ' +
              result.items
                .map((v) => v.action + ' · ' + v.class_id + ' · revisión ' + v.revision)
                .join(', '),
    );
  }
  return (
    <section className="learning learning-maintenance">
      {dialog}
      <h3>Historial y recuperación de clases</h3>
      <p role="status">
        {blocked || checking
          ? 'Acciones en espera de disponibilidad.'
          : busy
            ? loaded
              ? 'Procesando…'
              : 'Cargando clases activas…'
            : message}
      </p>
      <fieldset disabled={busy || !!pending.current}>
        <legend>Clases</legend>
        <div className="learning-actions" role="group" aria-label="Listado">
          <button aria-pressed={loaded && !trash} onClick={() => void run(() => load(false))}>
            Ver clases activas
          </button>
          <button aria-pressed={loaded && trash} onClick={() => void run(() => load(true))}>
            Ver papelera
          </button>
        </div>
        {loaded && !rows.length && (
          <p>{trash ? 'La papelera está vacía.' : 'No hay clases activas.'}</p>
        )}
        <ul className="learning-records">
          {rows.map((row) => (
            <li key={row.id} className="learning-record">
              <h4>{row.title}</h4>
              <p>
                Actividad {row.activity} · Clase {row.number} · Rev. {row.revision}
              </p>
              <p className="learning-states">
                <span>
                  {trash
                    ? 'En papelera'
                    : row.publishedVersion
                      ? 'Publicada · versión ' + row.publishedVersion
                      : 'Borrador'}
                </span>
                {row.blocked && <span>Bloqueada</span>}
              </p>
              {admin && trash && (
                <label className="learning-selection">
                  <input
                    type="checkbox"
                    checked={selected.some((v) => v.id === row.id)}
                    disabled={selected.length >= 20 && !selected.some((v) => v.id === row.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, row]
                          : selected.filter((v) => v.id !== row.id),
                      )
                    }
                  />
                  Seleccionar clase {row.number} de la actividad {row.activity}
                </label>
              )}
              <div className="learning-actions">
                <button onClick={() => void run(() => browse(row))}>Historial</button>
                <button
                  className={trash ? 'primary' : 'danger'}
                  onClick={() => change(row, trash ? 'restore' : 'delete')}
                >
                  {trash ? 'Restaurar a borrador' : 'Enviar a papelera'}
                </button>
                {!trash && <button onClick={() => change(row, 'checkpoint')}>Crear versión</button>}
                {admin && (
                  <button
                    className={row.blocked ? undefined : 'danger'}
                    onClick={() => change(row, row.blocked ? 'unblock' : 'block')}
                  >
                    {row.blocked ? 'Desbloquear' : 'Bloquear'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {more && (
          <button onClick={() => void run(() => load(trash, rows.at(-1)?.id))}>Más clases</button>
        )}
        {admin && loaded && trash && rows.length > 0 && (
          <div className="learning-actions">
            <span role="status">{selected.length} de 20 clases seleccionadas</span>
            <button type="button" disabled={!selected.length} onClick={restoreSelection}>
              Restaurar selección ({selected.length})
            </button>
          </div>
        )}
        {focus && (
          <section className="learning-record" aria-label="Historial">
            <h4>Historial · {focus.title}</h4>
            <p>
              Actividad {focus.activity} · Clase {focus.number}
            </p>
            {!versions.length && <p>Todavía no hay versiones guardadas.</p>}
            <button
              type="button"
              onClick={() => {
                setFocus(undefined);
                show(undefined);
              }}
            >
              Cerrar historial
            </button>
            {versions.map((version) => (
              <div className="learning-actions" key={version}>
                <strong>
                  Versión {version}
                  {focus.publishedVersion === version ? ' · Publicada' : ''}
                </strong>
                <button
                  onClick={() =>
                    void run(async () => {
                      const value = learningContent.parse(
                        await call('version', { activity: focus.activity, id: focus.id, version }),
                      );
                      if (alive.current) show(value);
                    })
                  }
                >
                  Vista previa
                </button>
                <button onClick={() => change(focus, 'restore', version)}>Restaurar versión</button>
              </div>
            ))}
            {page && (
              <button onClick={() => void run(() => browse(focus, versions.at(-1)))}>
                Versiones anteriores
              </button>
            )}
            {preview && (
              <LearningPreview
                value={preview}
                number={focus.number}
                download={(materialId) =>
                  call('download', { activity: focus.activity, id: focus.id, materialId })
                }
              />
            )}
          </section>
        )}
      </fieldset>
      {pending.current && (
        <section className="learning-record" aria-label="Operación pendiente">
          <h4>Operación sin confirmar</h4>
          <p>
            Conservá este UUID para consultar el resultado desde Accesos PWA. Operación{' '}
            <code>{pending.current.operation}</code>
          </p>
          <div className="learning-actions">
            <button
              disabled={busy}
              onClick={() => {
                const cmd = pending.current;
                if (cmd) void run(() => submit(cmd));
              }}
            >
              Reintentar la misma intención
            </button>

            <button disabled={busy} onClick={() => control('resolve')}>
              Resolver la intención pendiente
            </button>
            <button disabled={busy} onClick={() => control('register')}>
              Recuperar registro sin ejecutar
            </button>
            <button className="danger" disabled={busy} onClick={() => control('cancel')}>
              Cancelar intención
            </button>
          </div>
        </section>
      )}
      {admin && (
        <fieldset disabled={busy}>
          <legend>Consultar resultado de otra sesión</legend>
          <label>
            UUID de operación
            <input value={reference} onChange={(e) => setReference(e.target.value)} />
          </label>
          <button
            disabled={!z.uuid().safeParse(reference).success}
            onClick={() => void run(() => inspect(reference))}
          >
            Consultar resultado
          </button>
        </fieldset>
      )}
    </section>
  );
}
