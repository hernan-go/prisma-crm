import { useLearningConfirmation, type LearningExitGuard } from './LearningConfirm';
import { LearningMaintenance } from './LearningMaintenance';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { learningContent } from '../../shared/learning';
import { protectTransition } from './updates';
import { LearningPdfDownload, LearningPdfPicker } from './LearningPdf';
import { LearningPreview } from './LearningPreview';
import { detail, LearningSession, statusOf, summary, type Transport } from './learning-session';
import { z } from 'zod';
import './learning.css';
const Editor = lazy(() => import('./LearningEditor'));
const list = summary.extend({ title: z.string() }).array().max(20);
type Item = z.infer<typeof list>[number];
export default function LearningClasses({
  activity,
  send,
  guard,
  blocked,
  pdfMaterials,
}: {
  activity: number;
  send: Transport;
  guard: RefObject<LearningExitGuard | null>;
  blocked: boolean;
  pdfMaterials?: boolean;
}) {
  const { confirm, dialog, close: closeDialog } = useLearningConfirmation();
  const unavailable = useRef(blocked);
  unavailable.current = blocked;
  useEffect(() => {
    if (blocked) closeDialog();
  }, [blocked, closeDialog]);
  const uploading = useRef(false);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [maintenance, manage] = useState(false);
  const maintenanceGuard = useRef<(() => boolean) | null>(null);
  const [items, setItems] = useState<Item[]>([]),
    [after, cursor] = useState<string>(),
    [more, next] = useState(false),
    [cycle, reload] = useState(0);
  const [session, select] = useState<LearningSession>(),
    [message, notice] = useState(''),
    [loading, wait] = useState(true),
    [preview, show] = useState(false);
  const [denied, deny] = useState(false),
    [remote, compare] = useState<z.infer<typeof detail>>();
  const [online, network] = useState(navigator.onLine);
  const [, refresh] = useState(0);
  const render = useCallback(() => refresh((n) => n + 1), []);
  const token = useRef(0),
    release = useRef<() => void>(undefined),
    current = useRef<LearningSession>(undefined);
  const end = useCallback(() => {
    token.current++;
    uploading.current = false;
    current.current?.close();
    current.current = undefined;
    release.current?.();
    release.current = undefined;
  }, []);
  useEffect(() => end, [end]);
  useEffect(() => {
    const update = () => network(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => {
    let active = true;
    if (session || denied) return;
    wait(true);
    notice('');
    void send('classlist', { activity, after })
      .then((raw) => {
        if (active) {
          const page = list.parse(raw);
          if (page.some((i) => i.activity !== activity || i.deleted))
            throw Error('Listado inesperado');
          setItems((old) => (after ? [...old, ...page] : page));
          next(page.length === 20);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          if ([401, 403].includes(statusOf(err))) deny(true);
          notice('No se pudo consultar la lista de clases.');
        }
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [activity, after, cycle, session, send, denied]);
  useEffect(() => {
    guard.current = (proceed) => {
      if (uploading.current) {
        notice('Esperá a que termine la transferencia del PDF.');
        return false;
      }
      if (maintenanceGuard.current && !maintenanceGuard.current()) return false;
      if (!current.current?.protected) return true;
      if (current.current.busy || current.current.pending) {
        notice('Esperá la confirmación o consultá el recibo antes de salir.');
        return false;
      }
      const editing = current.current;
      confirm({
        title: 'Descartar cambios',
        detail:
          'Se perderán los cambios locales. Para guardarlos, volvé al editor y elegí Guardar.',
        sensitive: true,
        action: () => {
          if (
            current.current !== editing ||
            editing.busy ||
            editing.pending ||
            unavailable.current
          ) {
            notice('Esperá la confirmación o consultá el recibo antes de salir.');
            return;
          }
          proceed();
        },
      });
      return false;
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (current.current?.protected || uploading.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      guard.current = null;
      window.removeEventListener('beforeunload', warn);
    };
  }, [guard, confirm]);
  async function open(id?: string) {
    const generation = ++token.current;
    wait(true);
    notice('');
    try {
      const unlock = await protectTransition('draft');
      if (token.current !== generation) {
        unlock();
        return;
      }
      release.current = unlock;
      const value = id ? detail.parse(await send('classdetail', { activity, id })) : undefined;
      if (token.current !== generation) return;
      if (value && (value.activity !== activity || value.id !== id || value.deleted))
        throw Error('Clase inesperada.');
      setPdfUploading(false);
      current.current = new LearningSession(activity, send, render, value);
      select(current.current);
      show(false);
      compare(undefined);
    } catch (error) {
      if (generation === token.current) {
        end();
        if ([401, 403].includes(statusOf(error))) deny(true);
        notice('No se pudo abrir la clase con edición protegida.');
      }
    } finally {
      if (current.current || generation === token.current || !release.current) wait(false);
    }
  }
  const revoked = session?.denied === true;
  useEffect(() => {
    if (!revoked) return;
    end();
    compare(undefined);
    setItems([]);
    deny(true);
  }, [revoked, end]);
  const draft = session?.draft;
  const canAutosave = session?.canAutosave;
  useEffect(() => {
    if (!session || !canAutosave || !online || blocked) return;
    const timer = setTimeout(() => void session.run('save'), 3000);
    return () => clearTimeout(timer);
  }, [draft, session, canAutosave, online, blocked]);
  function requestBack() {
    const proceed = () => back();
    if (guard.current?.(proceed) !== false) proceed();
  }
  function confirmAction(action: 'publish' | 'withdraw' | 'cancel', title: string, detail: string) {
    if (action === 'publish' && uploading.current) return;
    const intent = session?.pending;
    confirm({
      title,
      detail,
      sensitive: action !== 'publish',
      action: () => {
        if (
          !session ||
          current.current !== session ||
          unavailable.current ||
          (action === 'publish' && uploading.current) ||
          !navigator.onLine ||
          session.busy ||
          session.pending !== intent ||
          (action !== 'cancel' && session.conflict)
        )
          return;
        void session.run(action);
      },
    });
  }
  function back() {
    end();
    select(undefined);
    setItems([]);
    cursor(undefined);
    reload((n) => n + 1);
  }
  async function compareRemote() {
    if (!session?.row) return;
    try {
      const value = detail.parse(
        await send('classdetail', { activity, id: session.row.id, comparing: true }),
      );
      if (current.current === session) compare(value);
    } catch (err) {
      if (current.current !== session) return;
      if ([401, 403].includes(statusOf(err))) {
        end();
        deny(true);
      }
      notice(
        statusOf(err) === 409
          ? 'La clase está en la papelera. Conservá tu edición y volvé a comparar después de restaurarla.'
          : 'No se pudo consultar la revisión vigente.',
      );
    }
  }
  if (denied || session?.denied)
    return <p role="alert">El acceso a las clases ya no está disponible.</p>;
  if (maintenance)
    return (
      <fieldset disabled={blocked}>
        <button
          onClick={() => {
            if (maintenanceGuard.current?.() !== false) {
              manage(false);
              cursor(undefined);
              reload((n) => n + 1);
            }
          }}
        >
          Volver a clases
        </button>
        <LearningMaintenance
          blocked={blocked}
          activity={activity}
          send={send}
          guard={maintenanceGuard}
          revoked={() => deny(true)}
        />
      </fieldset>
    );
  if (!session || !draft)
    return (
      <section className="fac-card learning">
        <button disabled={loading || blocked} onClick={() => manage(true)}>
          Historial y papelera
        </button>
        <button disabled={loading || blocked} onClick={() => void open()}>
          Crear clase
        </button>
        <p role="status">
          {message ||
            (loading ? 'Cargando clases…' : !items.length ? 'Todavía no hay clases.' : '')}
        </p>
        {message && <button onClick={() => reload((n) => n + 1)}>Reintentar</button>}
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <button disabled={loading || blocked} onClick={() => void open(i.id)}>
                Clase {i.number} · {i.title}
              </button>{' '}
              {i.blocked ? 'Bloqueada' : i.publishedVersion ? 'Publicada' : 'Borrador'}
            </li>
          ))}
        </ul>
        {more && (
          <button disabled={loading} onClick={() => cursor(items.at(-1)?.id)}>
            Ver más
          </button>
        )}
      </section>
    );
  const parsed = learningContent.safeParse(draft);
  const classId = session.row?.id;
  const download = (materialId: string) =>
    send('classdownload', { activity, id: classId, materialId });
  return (
    <section className="fac-card learning">
      {dialog}
      <button onClick={requestBack}>Volver a clases</button>
      <h2>{session.row ? 'Clase ' + session.row.number : 'Nueva clase'}</h2>
      <p>
        {session.row?.blocked ? 'Publicación bloqueada · ' : ''}
        {session.row?.publishedVersion
          ? 'Publicada · versión ' + session.row.publishedVersion
          : 'Sin publicar'}
        {session.row && ' · Revisión ' + session.row.revision}
      </p>
      <p role="status">
        {blocked && 'Edición pausada mientras se verifica el acceso. '}
        {!online ? 'Sin conexión. ' : ''}
        {session.busy
          ? 'Guardando…'
          : session.pending
            ? 'Resultado sin confirmar.'
            : session.conflict
              ? 'Conflicto de edición.'
              : session.dirty
                ? 'Cambios pendientes.'
                : 'Sin cambios pendientes.'}{' '}
        {session.message} {message}
      </p>
      <fieldset disabled={blocked || (session.busy && !session.row)} inert={blocked}>
        <legend>Borrador</legend>
        <label>
          Título
          <input
            maxLength={240}
            value={draft.title}
            onChange={(e) => session.edit({ ...draft, title: e.target.value })}
          />
        </label>
        <label>
          Descripción
          <textarea
            maxLength={4000}
            value={draft.description}
            onChange={(e) => session.edit({ ...draft, description: e.target.value })}
          />
        </label>
        <Suspense fallback={<p>Cargando editor…</p>}>
          <Editor
            initial={draft.blocks}
            change={(blocks) => session.edit({ ...session.draft, blocks })}
          />
        </Suspense>
        <h3>Materiales</h3>
        {draft.materials.map((m, i) => (
          <div key={i} className="learning-material">
            <label>
              Nombre del material
              <input
                value={m.title}
                onChange={(e) =>
                  session.edit({
                    ...draft,
                    materials: draft.materials.map((v, j) =>
                      j === i ? { ...v, title: e.target.value } : v,
                    ),
                  })
                }
              />
            </label>
            {'pdfId' in m ? (
              <LearningPdfDownload title={m.title} download={() => download(m.pdfId)} />
            ) : (
              <label>
                Enlace HTTPS
                <input
                  type="url"
                  value={m.url}
                  onChange={(e) =>
                    session.edit({
                      ...draft,
                      materials: draft.materials.map((v, j) =>
                        j === i ? { ...v, url: e.target.value } : v,
                      ),
                    })
                  }
                />
              </label>
            )}
            <button
              onClick={() =>
                session.edit({ ...draft, materials: draft.materials.filter((_, j) => i !== j) })
              }
            >
              Quitar material
            </button>
          </div>
        ))}
        <button
          disabled={draft.materials.length >= 50}
          onClick={() =>
            session.edit({ ...draft, materials: [...draft.materials, { title: '', url: '' }] })
          }
        >
          Agregar enlace HTTPS
        </button>
        {pdfMaterials &&
          (classId ? (
            <LearningPdfPicker
              key={classId}
              target={{ activity, id: classId }}
              send={send}
              disabled={
                blocked ||
                !online ||
                !!session.pending ||
                session.conflict ||
                draft.materials.length >= 50
              }
              onBusy={(value) => {
                uploading.current = value;
                setPdfUploading(value);
              }}
              add={(material) => {
                if (current.current !== session || unavailable.current) return;
                const materials = session.draft.materials;
                if (materials.some((v) => 'pdfId' in v && v.pdfId === material.pdfId)) return;
                if (materials.length >= 50) {
                  notice('La clase ya tiene 50 materiales.');
                  return;
                }
                session.edit({ ...session.draft, materials: [...materials, material] });
              }}
            />
          ) : (
            <p>Guardá la clase para adjuntar un PDF institucional.</p>
          ))}
      </fieldset>
      <p>Al cerrar, podés perder los cambios posteriores al último guardado confirmado.</p>
      <button disabled={!parsed.success} aria-expanded={preview} onClick={() => show(!preview)}>
        Vista previa
      </button>
      {preview && parsed.success && <LearningPreview value={parsed.data} download={download} />}
      <fieldset
        disabled={blocked || session.busy || !online || !!session.pending || session.conflict}
      >
        <legend>Acciones</legend>
        <button disabled={!parsed.success} onClick={() => void session.run('save')}>
          Guardar
        </button>
        <button
          disabled={pdfUploading || !parsed.success || session.row?.blocked}
          onClick={() =>
            confirmAction('publish', 'Publicar edición', 'La edición actual quedará publicada.')
          }
        >
          Publicar
        </button>
        {session.row?.publishedVersion && (
          <button
            onClick={() =>
              confirmAction(
                'withdraw',
                'Retirar publicación',
                'La clase dejará de estar publicada. Se conserva su historial.',
              )
            }
          >
            Retirar publicación
          </button>
        )}
      </fieldset>
      {session.pending && (
        <button
          disabled={blocked || !online || session.busy}
          onClick={() => void session.run('resolve')}
        >
          Consultar recibo y completar operación
        </button>
      )}
      {session.pending && (
        <>
          <p>Operación {session.pending.operation}</p>
          <button
            disabled={blocked || !online || session.busy}
            onClick={() => void session.run('register')}
          >
            Recuperar registro sin ejecutar
          </button>
          <button
            disabled={blocked || !online || session.busy}
            onClick={() =>
              confirmAction(
                'cancel',
                'Cancelar intención',
                'Si sigue pendiente, ya no podrá ejecutarse. Si se confirmó, se conservará el resultado.',
              )
            }
          >
            Cancelar intención
          </button>
          <button
            disabled={blocked || !online || session.busy}
            onClick={() => void session.run('verify')}
          >
            Verificar si la intención todavía puede aplicarse
          </button>
        </>
      )}
      {session.conflict && (
        <button disabled={blocked || !online} onClick={() => void compareRemote()}>
          Comparar con el servidor
        </button>
      )}
      {remote && (
        <section>
          <h3>Versión del servidor · revisión {remote.revision}</h3>
          <LearningPreview value={remote.draft} download={download} />
          <button
            disabled={blocked}
            onClick={() => {
              session.adoptRevision(remote);
              compare(undefined);
              session.message = 'Revisión conciliada.';
              render();
            }}
          >
            Usar mi edición sobre esta revisión
          </button>
          <button
            onClick={() => {
              end();
              select(undefined);
              void open(remote.id);
            }}
          >
            Recargar el borrador del servidor
          </button>
        </section>
      )}
    </section>
  );
}
