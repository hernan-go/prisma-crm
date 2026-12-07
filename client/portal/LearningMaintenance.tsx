import { useEffect, useRef, useState } from 'react';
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
}: {
  send: Transport;
  activity?: number;
  guard?: RefObject<(() => boolean) | null>;
  revoked: () => void;
  protection?: (active: boolean) => void;
  onBusy?: (active: boolean) => void;
}) {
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
      if (!safe()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      if (guard?.current === safe) guard.current = null;
      window.removeEventListener('beforeunload', warn);
    };
  }, [guard]);
  async function run(work: () => Promise<void>) {
    if (locked.current) return;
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
    next(result.length === 20);
    if (!after) select([]);
    setFocus(undefined);
    show(undefined);
    history([]);
  }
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
    if (
      mode === 'cancel' &&
      !window.confirm('¿Cancelar definitivamente esta intención si sigue pendiente?')
    )
      return;
    void run(() => submit(cmd, mode));
  }
  const labels = {
    restore: 'Restaurar a borrador y retirar la publicación',
    delete: 'Enviar a papelera y retirar la publicación',
    block: 'Bloquear y retirar la publicación',
    unblock: 'Desbloquear para permitir una publicación posterior',
    checkpoint: 'Guardar una versión del borrador confirmado',
  };
  const change = (row: Item, kind: keyof typeof labels, version?: number) => {
    if (
      !window.confirm(
        '¿' +
          labels[kind] +
          (version ? ' (versión ' + version + ')' : '') +
          ' para la clase ' +
          row.number +
          ' de la actividad ' +
          row.activity +
          '?',
      )
    )
      return;
    void run(() =>
      submit({
        operation: crypto.randomUUID(),
        activity: row.activity,
        mutation: { kind, id: row.id, expectedRevision: row.revision, version },
      }),
    );
  };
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
      <h3>Historial y recuperación de clases</h3>
      <p role="status">{message}</p>
      <fieldset disabled={busy || !!pending.current}>
        <legend>Clases</legend>
        <button onClick={() => void run(() => load(false))}>Ver clases activas</button>{' '}
        <button onClick={() => void run(() => load(true))}>Ver papelera</button>
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              Actividad {row.activity} · Clase {row.number} · {row.title} · revisión {row.revision}{' '}
              {row.blocked && '· Bloqueada'}
              {admin && trash && (
                <label>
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
              <button onClick={() => void run(() => browse(row))}>Historial</button>
              <button onClick={() => change(row, trash ? 'restore' : 'delete')}>
                {trash ? 'Restaurar a borrador' : 'Enviar a papelera'}
              </button>
              {!trash && <button onClick={() => change(row, 'checkpoint')}>Crear versión</button>}
              {admin && (
                <button onClick={() => change(row, row.blocked ? 'unblock' : 'block')}>
                  {row.blocked ? 'Desbloquear' : 'Bloquear'}
                </button>
              )}
            </li>
          ))}
        </ul>
        {more && (
          <button onClick={() => void run(() => load(trash, rows.at(-1)?.id))}>Más clases</button>
        )}
        {!!selected.length && (
          <button
            onClick={() => {
              if (
                window.confirm(
                  '¿Restaurar a borrador estas clases? ' +
                    selected
                      .map((v) => v.activity + '/' + v.number + ' (rev. ' + v.revision + ')')
                      .join(', '),
                )
              )
                void run(() =>
                  submit({
                    operation: crypto.randomUUID(),
                    items: selected.map((v) => ({
                      id: v.id,
                      activity: v.activity,
                      expectedRevision: v.revision,
                    })),
                  }),
                );
            }}
          >
            Restaurar selección ({selected.length})
          </button>
        )}
        {focus && (
          <section>
            <h4>Historial de la clase {focus.number}</h4>
            {versions.map((version) => (
              <div key={version}>
                Versión {version}{' '}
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
            {preview && <LearningPreview value={preview} />}
          </section>
        )}
      </fieldset>
      {pending.current && (
        <p>
          Conservá este UUID para consultar el resultado desde Accesos PWA. Operación{' '}
          {pending.current.operation}{' '}
          <button
            disabled={busy}
            onClick={() => {
              const cmd = pending.current;
              if (cmd) void run(() => submit(cmd));
            }}
          >
            Reintentar la misma intención
          </button>
        </p>
      )}
      {pending.current && (
        <>
          <button disabled={busy} onClick={() => control('resolve')}>
            Resolver la intención pendiente
          </button>
          <button disabled={busy} onClick={() => control('register')}>
            Recuperar registro sin ejecutar
          </button>
          <button disabled={busy} onClick={() => control('cancel')}>
            Cancelar intención
          </button>
        </>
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
