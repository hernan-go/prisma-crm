import { Check, ChevronLeft, FileText, Trash2 } from 'lucide-react';
import { useLearningConfirmation, type LearningExitGuard } from './LearningConfirm';
import { LearningMaintenance } from './LearningMaintenance';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { protectTransition } from './updates';
import { LearningPdfDownload, LearningPdfPicker } from './LearningPdf';
import { LearningPreview } from './LearningPreview';
import {
  detail,
  LearningSession,
  normalizeLearningUrl,
  parseLearningDraft,
  statusOf,
  summary,
  type Transport,
} from './learning-session';
import { z } from 'zod';
import './learning.css';
const Editor = lazy(() => import('./LearningEditor'));
const allowOperation = () => true;
const waitForPdf = 'Esperá a que termine la transferencia del PDF.';
const list = summary.extend({ title: z.string() }).array().max(20);
type Item = z.infer<typeof list>[number];
export default function LearningClasses({
  activity,
  send,
  guard,
  blocked,
  checking = false,
  listRevision = 0,
  canOperate = allowOperation,
  pdfMaterials,
}: {
  activity: number;
  send: Transport;
  guard: RefObject<LearningExitGuard | null>;
  blocked: boolean;
  checking?: boolean;
  listRevision?: number;
  canOperate?: () => boolean;
  pdfMaterials?: boolean;
}) {
  const { confirm, dialog, close: closeDialog } = useLearningConfirmation(checking);
  const unavailable = useRef(blocked);
  unavailable.current = blocked || checking;
  useEffect(() => {
    if (blocked) closeDialog();
  }, [blocked, closeDialog]);
  const uploading = useRef(false);
  const pdfPending = useRef(false);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [maintenance, manage] = useState(false);
  const maintenanceGuard = useRef<(() => boolean) | null>(null);
  const [items, setItems] = useState<Item[]>([]),
    [pages, setPages] = useState(1),
    [more, next] = useState(false),
    [cycle, reload] = useState(0);
  const [session, select] = useState<LearningSession>(),
    [message, notice] = useState(''),
    [loading, wait] = useState(true),
    [preview, show] = useState(false);
  const [denied, deny] = useState(false),
    [remote, compare] = useState<z.infer<typeof detail>>();
  const [touchFocus, setTouchFocus] = useState(false);
  const [online, network] = useState(navigator.onLine);
  const loadedPage = useRef<{
    cycle: number;
    pages: number;
    revision: number;
    activity: number;
    send: Transport;
    items: Item[];
  }>(undefined);
  const [, refresh] = useState(0);
  const render = useCallback(() => refresh((n) => n + 1), []);
  const token = useRef(0),
    release = useRef<() => void>(undefined),
    current = useRef<LearningSession>(undefined);
  const end = useCallback(() => {
    token.current++;
    uploading.current = false;
    pdfPending.current = false;
    current.current?.close();
    current.current = undefined;
    release.current?.();
    release.current = undefined;
  }, []);
  useLayoutEffect(() => end, [end]);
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
    if (blocked || !online) loadedPage.current = undefined;
    if (session || denied || blocked || checking || !online) return;
    const previous = loadedPage.current;
    const loaded =
      previous?.activity === activity && previous.cycle === cycle && previous.send === send
        ? previous
        : undefined;
    if (loaded?.pages === pages && loaded.revision === listRevision) return;
    let active = true;
    const foreground = !loaded || loaded.pages !== pages;
    if (foreground) {
      wait(true);
      notice('');
    }
    async function fetchPages() {
      const append = loaded?.revision === listRevision && loaded.pages + 1 === pages;
      const updated = append ? [...loaded.items] : [];
      let hasMore = false;
      for (let index = append ? loaded.pages : 0; index < pages; index++) {
        const page = list.parse(await send('classlist', { activity, after: updated.at(-1)?.id }));
        if (!active) return;
        if (page.some((item) => item.activity !== activity || item.deleted))
          throw Error('Listado inesperado');
        updated.push(...page);
        hasMore = page.length === 20;
        if (!hasMore) break;
      }
      if (active) {
        loadedPage.current = {
          activity,
          pages,
          cycle,
          send,
          revision: listRevision,
          items: updated,
        };
        setItems(updated);
        next(hasMore);
      }
    }
    void fetchPages()
      .catch((err: unknown) => {
        if (!active) return;
        if ([401, 403].includes(statusOf(err))) {
          setItems([]);
          deny(true);
        } else if (foreground) {
          notice('No se pudo consultar la lista de clases.');
        }
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [activity, pages, cycle, listRevision, session, send, denied, blocked, checking, online]);
  useEffect(() => {
    guard.current = (proceed) => {
      if (uploading.current) {
        notice(waitForPdf);
        return false;
      }
      if (maintenanceGuard.current && !maintenanceGuard.current()) return false;
      const pendingPdf = pdfPending.current;
      if (!current.current?.protected && !pendingPdf) return true;
      if (current.current?.busy || current.current?.pending) {
        notice('Esperá la confirmación o consultá el recibo antes de salir.');
        return false;
      }
      const editing = current.current;
      confirm({
        title: 'Descartar cambios',
        detail: pendingPdf
          ? 'Si salís, se descartarán el PDF pendiente y los cambios locales. Elegí Volver para retomar el adjunto.'
          : 'Se perderán los cambios locales. Volvé al editor y esperá el guardado.',
        sensitive: true,
        action: () => {
          if (
            current.current !== editing ||
            editing?.busy ||
            editing?.pending ||
            uploading.current ||
            (pdfPending.current && !pendingPdf) ||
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
      if (current.current?.protected || uploading.current || pdfPending.current) {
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
    if (unavailable.current || !canOperate()) return;
    const generation = ++token.current;
    wait(true);
    notice('');
    try {
      const unlock = await protectTransition('draft');
      if (token.current !== generation || unavailable.current || !canOperate()) {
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
      return current.current;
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
  const headingId = useId();
  const statusId = useId();
  const draft = session?.draft;
  const canAutosave = session?.canAutosave;
  useEffect(() => {
    if (!session || !canAutosave || !online || blocked || checking) return;
    const timer = setTimeout(() => {
      if (canOperate()) void session.run('save');
    }, 3000);
    return () => clearTimeout(timer);
  }, [draft, session, canAutosave, online, blocked, checking, canOperate]);
  function requestBack() {
    const proceed = () => back();
    if (guard.current?.(proceed) !== false) proceed();
  }
  function confirmAction(
    session: LearningSession,
    action: 'publish' | 'withdraw' | 'cancel',
    title: string,
    detail: string,
  ) {
    if (action === 'publish' && uploading.current) return;
    const intent = session?.pending;
    const revision = session?.row?.revision;
    const content = session?.draft;
    const wasPublished = Boolean(session.row?.publishedVersion);
    confirm({
      title,
      detail,
      sensitive: action !== 'publish',
      action: () => {
        if (
          current.current !== session ||
          unavailable.current ||
          !canOperate() ||
          (action === 'publish' && uploading.current) ||
          !navigator.onLine ||
          session.busy ||
          session.pending !== intent ||
          revision !== session.row?.revision ||
          (action === 'publish' && content !== session.draft) ||
          (action !== 'cancel' && session.conflict)
        ) {
          notice('La clase cambió o el acceso está en espera. Revisá y confirmá de nuevo.');
          return;
        }
        notice('');
        void session.run(action).then(() => {
          if (
            action === 'withdraw' &&
            wasPublished &&
            current.current === session &&
            session.row?.publishedVersion === null &&
            !session.protected &&
            !session.conflict &&
            !uploading.current &&
            !pdfPending.current &&
            !unavailable.current &&
            canOperate() &&
            navigator.onLine
          )
            back();
        });
      },
    });
  }
  function back() {
    end();
    select(undefined);
    setItems([]);
    setPages(1);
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
              setPages(1);
              reload((n) => n + 1);
            }
          }}
        >
          Volver a clases
        </button>
        <LearningMaintenance
          blocked={blocked}
          checking={checking}
          activity={activity}
          send={send}
          guard={maintenanceGuard}
          revoked={() => deny(true)}
        />
      </fieldset>
    );
  if (!session || !draft)
    return (
      <section className="fac-card learning learning-index">
        <div className="learning-index-actions">
          <button
            disabled={loading || blocked}
            aria-disabled={checking || undefined}
            onClick={() => {
              if (!unavailable.current && canOperate()) manage(true);
            }}
          >
            Historial y papelera
          </button>
          <button
            disabled={loading || blocked}
            aria-disabled={checking || undefined}
            className="learning-create"
            onClick={() => void open()}
          >
            <span aria-hidden="true">+ </span>Crear clase
          </button>
        </div>
        <p role="status">
          {message ||
            (loading ? 'Cargando clases…' : !items.length ? 'Todavía no hay clases.' : '')}
        </p>
        {message && (
          <button
            disabled={blocked}
            aria-disabled={checking || undefined}
            onClick={() => {
              if (!unavailable.current && canOperate()) reload((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        )}
        <ul className="learning-class-list">
          {items.map((i) => (
            <li key={i.id} className="learning-class-item">
              <button
                className="learning-class-open"
                disabled={loading || blocked}
                aria-disabled={checking || undefined}
                onClick={() => void open(i.id)}
              >
                Clase {i.number}
              </button>
              <div className="learning-class-meta">
                <span
                  className="learning-publication"
                  data-tone={i.publishedVersion ? 'published' : 'unpublished'}
                >
                  {i.blocked ? 'Bloqueada' : i.publishedVersion ? 'Publicada' : 'Sin publicar'}
                </span>
                {i.publishedVersion && (
                  <button
                    disabled={loading || blocked || !online}
                    aria-disabled={checking || undefined}
                    onClick={async () => {
                      if (!canOperate()) return;
                      const selected = await open(i.id);
                      if (!selected) return;
                      if (!selected.row?.publishedVersion || selected.row.revision !== i.revision) {
                        notice(
                          'La publicación cambió. Volvé al listado y revisá el estado actual.',
                        );
                        return;
                      }
                      confirmAction(
                        selected,
                        'withdraw',
                        'Retirar publicación',
                        'La clase dejará de estar publicada. Se conserva su historial.',
                      );
                    }}
                  >
                    Retirar publicación
                    <span className="learning-sr-only"> de la clase {i.number}</span>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {more && (
          <button
            disabled={loading || blocked}
            aria-disabled={checking || undefined}
            onClick={() => {
              if (!unavailable.current && canOperate()) setPages((value) => value + 1);
            }}
          >
            Ver más
          </button>
        )}
      </section>
    );
  const parsed = parseLearningDraft(draft);
  const classId = session.row?.id;
  const download = (materialId: string) =>
    send('classdownload', { activity, id: classId, materialId });
  const publication = session.row?.blocked
    ? { label: 'Bloqueada', tone: 'unpublished' }
    : session.row?.publishedVersion
      ? { label: 'Publicada', tone: 'published' }
      : session.row
        ? { label: 'Sin publicar', tone: 'unpublished' }
        : { label: 'Borrador', tone: 'draft' };
  const status = blocked
    ? 'Edición pausada. No pudimos verificar el acceso.'
    : !online
      ? 'Sin conexión. Los cambios pendientes esperan la reconexión.'
      : session.busy
        ? 'Guardando…'
        : session.pending
          ? session.message || 'Guardado sin confirmar.'
          : session.conflict
            ? session.message || 'Conflicto de edición.'
            : session.dirty
              ? session.message || 'Cambios sin sincronizar.'
              : '';
  return (
    <section
      className="learning learning-document"
      data-touch-focus={touchFocus || undefined}
      onPointerDownCapture={(event) => setTouchFocus(event.pointerType === 'touch')}
      onKeyDownCapture={(event) => {
        if (event.key === 'Tab') setTouchFocus(false);
      }}
    >
      {dialog}
      <header className="learning-document-header">
        <h2 aria-labelledby={headingId}>
          <button
            type="button"
            aria-label="Volver a clases"
            aria-describedby={headingId + ' ' + statusId}
            onClick={requestBack}
          >
            <ChevronLeft aria-hidden="true" size={22} />
            <span className="learning-document-title" id={headingId}>
              {session.row ? 'Clase ' + String(session.row.number).padStart(2, '0') : 'Nueva clase'}
            </span>
            <span className="learning-publication" data-tone={publication.tone} id={statusId}>
              {publication.label}
            </span>
          </button>
        </h2>
      </header>
      <fieldset className="learning-draft" aria-label="Borrador" disabled={blocked} inert={blocked}>
        <label className="learning-title">
          <span className="learning-section-label">Título de la clase</span>
          <span className="learning-autogrow" data-content={draft.title}>
            <textarea
              maxLength={240}
              value={draft.title}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
              }}
              onChange={(event) => {
                const field = event.currentTarget;
                const title = field.value.replace(/[\n\r]/g, ' ');
                if (title !== field.value) {
                  const { selectionStart, selectionEnd, selectionDirection } = field;
                  field.value = title;
                  field.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
                }
                session.edit({ ...draft, title });
              }}
            />
          </span>
        </label>
        <label>
          <span className="learning-section-label">Descripción</span>
          <span className="learning-autogrow" data-content={draft.description}>
            <textarea
              maxLength={4000}
              value={draft.description}
              onChange={(e) => session.edit({ ...draft, description: e.target.value })}
            />
          </span>
        </label>
        <Suspense fallback={<p>Cargando editor…</p>}>
          <Editor
            initial={draft.blocks}
            change={(blocks) => session.edit({ ...session.draft, blocks })}
          />
        </Suspense>
        <section className="learning-attachments" aria-labelledby="learning-attachments">
          <h3 id="learning-attachments" className="learning-section-label">
            Materiales de la clase
          </h3>
          <div className="learning-material-heading">
            <h4>Enlaces</h4>
            <button
              type="button"
              disabled={draft.materials.length >= 50}
              onClick={() =>
                session.edit({ ...draft, materials: [...draft.materials, { title: '', url: '' }] })
              }
            >
              <span aria-hidden="true">+ </span>Agregar enlace
            </button>
          </div>
          {draft.materials.map((material, index) => {
            if ('pdfId' in material) return null;
            const normalized = normalizeLearningUrl(material.url);
            const invalid = Boolean(material.url.trim()) && !normalized;
            const valid = normalized && material.url === normalized;
            const feedbackId = 'learning-link-feedback-' + index;
            return (
              <div key={index} className="learning-attachment-row">
                <div className="learning-link-fields">
                  <label>
                    <span>Nombre del enlace</span>
                    <input
                      value={material.title}
                      onChange={(event) =>
                        session.edit({
                          ...draft,
                          materials: draft.materials.map((entry, position) =>
                            position === index ? { ...material, title: event.target.value } : entry,
                          ),
                        })
                      }
                    />
                  </label>
                  <label htmlFor={'learning-link-url-' + index}>Dirección web</label>
                  <div className="learning-link-url">
                    <input
                      id={'learning-link-url-' + index}
                      inputMode="url"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={material.url}
                      aria-invalid={invalid || undefined}
                      aria-describedby={invalid || normalized ? feedbackId : undefined}
                      onChange={(event) =>
                        session.edit({
                          ...draft,
                          materials: draft.materials.map((entry, position) =>
                            position === index ? { ...material, url: event.target.value } : entry,
                          ),
                        })
                      }
                    />
                    {valid && (
                      <span className="learning-check" id={feedbackId}>
                        <Check size={14} aria-hidden="true" />
                        <span className="learning-sr-only">Dirección HTTPS válida.</span>
                      </span>
                    )}
                  </div>
                  {invalid && <p id={feedbackId}>Ingresá un dominio o un enlace HTTPS válido.</p>}
                  {normalized && !valid && <p id={feedbackId}>Se guardará como {normalized}</p>}
                </div>
                <button
                  type="button"
                  aria-label={
                    'Quitar enlace ' + (material.title || String(index + 1)) + ' del borrador'
                  }
                  onClick={() =>
                    session.edit({
                      ...draft,
                      materials: draft.materials.filter((_, position) => index !== position),
                    })
                  }
                >
                  <Trash2 aria-hidden="true" size={18} />
                </button>
              </div>
            );
          })}
          {(!pdfMaterials || !classId) &&
            (pdfMaterials || draft.materials.some((material) => 'pdfId' in material)) && (
              <div className="learning-material-heading">
                <h4>PDF</h4>
              </div>
            )}
          {pdfMaterials &&
            (classId ? (
              <LearningPdfPicker
                key={classId}
                target={{ activity, id: classId }}
                send={send}
                checking={checking}
                canOperate={canOperate}
                contains={(id) =>
                  draft.materials.some((material) => 'pdfId' in material && material.pdfId === id)
                }
                disabled={
                  blocked ||
                  !online ||
                  !!session.pending ||
                  session.conflict ||
                  draft.materials.length >= 50
                }
                onPending={(value) => {
                  pdfPending.current = value;
                }}
                onBusy={(value) => {
                  uploading.current = value;
                  setPdfUploading(value);
                  if (!value) notice((current) => (current === waitForPdf ? '' : current));
                }}
                add={(material) => {
                  if (current.current !== session) return 'obsolete';
                  if (unavailable.current || !canOperate()) return 'waiting';
                  const materials = session.draft.materials;
                  if (materials.some((v) => 'pdfId' in v && v.pdfId === material.pdfId))
                    return 'attached';
                  if (materials.length >= 50) return 'full';
                  session.edit({ ...session.draft, materials: [...materials, material] });
                  return 'attached';
                }}
              />
            ) : (
              <p>Escribí un título y esperá el primer guardado para adjuntar un PDF.</p>
            ))}
          {draft.materials.map(
            (material, index) =>
              'pdfId' in material && (
                <div key={material.pdfId} className="learning-pdf-row">
                  <details className="learning-pdf-name-details">
                    <summary aria-label={'Ver nombre completo de ' + material.title}>
                      <FileText size={18} aria-hidden="true" />
                    </summary>
                    <p>{material.title}</p>
                  </details>
                  <div className="learning-pdf-file">
                    <LearningPdfDownload
                      title={material.title}
                      compact
                      disabled={checking || !online}
                      download={() => download(material.pdfId)}
                    />
                  </div>
                  {session.confirmed.materials.some(
                    (entry) =>
                      'pdfId' in entry &&
                      entry.pdfId === material.pdfId &&
                      entry.title === material.title,
                  ) ? (
                    <span className="learning-check" role="status">
                      <Check size={14} aria-hidden="true" />
                      <span className="learning-sr-only">Guardado</span>
                    </span>
                  ) : (
                    <span className="learning-pdf-saving" role="status">
                      Guardado pendiente
                    </span>
                  )}
                  <button
                    type="button"
                    className="learning-pdf-remove"
                    aria-label={'Quitar PDF ' + material.title + ' del borrador'}
                    onClick={() =>
                      session.edit({
                        ...draft,
                        materials: draft.materials.filter((_, position) => index !== position),
                      })
                    }
                  >
                    <Trash2 aria-hidden="true" size={18} />
                  </button>
                </div>
              ),
          )}
        </section>
      </fieldset>
      <p className="learning-feedback" role="status">
        {message || status}
      </p>
      <fieldset className="learning-document-actions" aria-label="Acciones de la clase">
        <button
          type="button"
          disabled={!parsed.success || blocked}
          aria-expanded={preview}
          onClick={() => show(!preview)}
        >
          Vista previa
        </button>
        <button
          type="button"
          className="learning-publish"
          disabled={
            blocked ||
            checking ||
            session.busy ||
            !online ||
            !!session.pending ||
            session.conflict ||
            pdfUploading ||
            !parsed.success ||
            session.row?.blocked
          }
          onClick={() =>
            confirmAction(
              session,
              'publish',
              'Publicar clase',
              'La edición actual quedará publicada.',
            )
          }
        >
          Publicar clase
        </button>
        {session.dirty && !session.pending && !session.conflict && !session.busy && (
          <button
            type="button"
            disabled={!parsed.success || blocked || checking || !online}
            onClick={() => {
              if (canOperate()) void session.run('save');
            }}
          >
            {session.canAutosave ? 'Guardar ahora' : 'Reintentar guardado'}
          </button>
        )}
      </fieldset>
      {preview && parsed.success && !blocked && (
        <LearningPreview value={parsed.data} number={session.row?.number} download={download} />
      )}
      {session.pending && (
        <button
          disabled={blocked || checking || !online || session.busy}
          onClick={() => {
            notice('');
            void session.run('resolve');
          }}
        >
          Consultar recibo y completar operación
        </button>
      )}
      {session.pending && (
        <>
          <p>Operación {session.pending.operation}</p>
          <button
            disabled={blocked || checking || !online || session.busy}
            onClick={() => {
              notice('');
              void session.run('register');
            }}
          >
            Recuperar registro sin ejecutar
          </button>
          <button
            disabled={blocked || checking || !online || session.busy}
            onClick={() =>
              confirmAction(
                session,
                'cancel',
                'Cancelar intención',
                'Si sigue pendiente, ya no podrá ejecutarse. Si se confirmó, se conservará el resultado.',
              )
            }
          >
            Cancelar intención
          </button>
          <button
            disabled={blocked || checking || !online || session.busy}
            onClick={() => {
              notice('');
              void session.run('verify');
            }}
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
          <LearningPreview value={remote.draft} number={remote.number} download={download} />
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
