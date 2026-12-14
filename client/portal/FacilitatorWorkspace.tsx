import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Bell, BookOpen, Clock, House, Menu, UserRound, X } from 'lucide-react';
import type {
  FacilitatorAgenda,
  FacilitatorWorkspaceProfile,
} from '../../shared/facilitator-workspace';
import { days as weekdays } from '../../shared/domain';
import { activityLabel } from './notification-contract';
import { Notifications } from './Notifications';
import { WhatsAppLink } from '../WhatsAppLink';
import './facilitator-workspace.css';
import {
  migrateFacilitatorTheme,
  readFacilitatorTheme,
  writeFacilitatorTheme,
} from './facilitator-theme';

import type { LearningExitGuard } from './LearningConfirm';
import type { MouseEvent } from 'react';
import type { Transport } from './learning-session';
const Classes = lazy(() => import('./LearningClasses'));
const destinations = [
  { label: 'Inicio', Icon: House },
  { label: 'Clases', Icon: BookOpen },
  { label: 'Notificaciones', Icon: Bell },
  { label: 'Cuenta', Icon: UserRound },
] as const;

type Page = (typeof destinations)[number]['label'];
type AgendaState = {
  activity: number;
  revision: number;
  data?: FacilitatorAgenda;
  error?: 'denied' | 'failed';
};

export function FacilitatorWorkspace({
  profile,
  actor,
  loadAgenda,
  learning,
  agendaRevision = 0,
  agendaInvalidatedAt = 0,
  checking = false,
  canOperate,
  blocked,
  banner,
  account,
  menu,
  notice,
}: {
  profile: FacilitatorWorkspaceProfile;
  actor: string;
  learning?: Transport;
  loadAgenda(activity: number): Promise<FacilitatorAgenda>;
  agendaRevision?: number;
  agendaInvalidatedAt?: number;
  checking?: boolean;
  canOperate?: () => boolean;
  blocked: boolean;
  banner?: ReactNode;
  account?: ReactNode;
  menu?: ReactNode;
  notice?: ReactNode;
}) {
  const guard = useRef<LearningExitGuard | null>(null);
  const [page, setPage] = useState<Page>('Inicio');
  const [activity, selectActivity] = useState<number>();
  const [selectedDay, selectDay] = useState<number>();
  const [result, setResult] = useState<AgendaState>();
  const [attempt, retry] = useState(0);
  const [theme, setTheme] = useState(() => readFacilitatorTheme(actor));
  useEffect(() => {
    migrateFacilitatorTheme(actor);
  }, [actor]);
  const [themeWarning, setThemeWarning] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement>(null);
  const drawerWasOpen = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  const drawerTitle = useId();
  const selected = profile.activities.find((item) => item.id === activity) ?? profile.activities[0];
  const activeId = selected?.id;
  const current =
    result && result.activity === activeId && result.revision >= agendaInvalidatedAt
      ? result
      : undefined;
  const agenda = current?.data;
  const agendaBlocked = blocked || Date.now() >= profile.expiresAt;
  const days = [...new Set(agenda?.groups.map(({ day }) => day))].sort(
    (left, right) => left - right,
  );
  const day = selectedDay !== undefined && days.includes(selectedDay) ? selectedDay : days[0];
  if (agenda && selectedDay !== undefined && selectedDay !== day) selectDay(day);
  const shifts = (agenda?.groups.filter((group) => group.day === day) ?? []).sort(
    (first, second) => first.start.localeCompare(second.start) || first.id - second.id,
  );
  const participantCount = new Set(
    shifts.flatMap((shift) => shift.participants.map(({ id }) => id)),
  ).size;
  const logo = globalThis.document?.querySelector<HTMLLinkElement>(
    'link[rel="apple-touch-icon"]',
  )?.href;
  const initials = profile.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name[0])
    .join('')
    .toLocaleUpperCase('es-AR');

  useEffect(() => {
    if (agendaBlocked || checking || !activeId || page !== 'Inicio') return;
    let active = true;
    void loadAgenda(activeId).then(
      (data) => {
        if (active) setResult({ activity: activeId, revision: agendaRevision, data });
      },
      (error: unknown) => {
        const status = (error as { status?: unknown } | null)?.status;
        if (active)
          setResult({
            activity: activeId,
            revision: agendaRevision,
            error: status === 401 || status === 403 ? 'denied' : 'failed',
          });
      },
    );
    return () => {
      active = false;
    };
  }, [activeId, agendaBlocked, agendaRevision, attempt, checking, loadAgenda, page]);

  useEffect(() => {
    if (focusHeading.current) {
      focusHeading.current = false;
      heading.current?.focus();
    }
  }, [page]);

  useLayoutEffect(() => {
    if ((!menu || agendaBlocked) && (drawer.current?.open || drawerWasOpen.current)) {
      drawerWasOpen.current = false;
      drawer.current?.close();
      heading.current?.focus();
    }
  }, [agendaBlocked, menu]);

  function guarded(proceed: () => void) {
    if (guard.current?.(proceed) !== false) proceed();
  }
  function navigate(destination: Page) {
    if (destination === page) {
      drawer.current?.close();
      return;
    }
    guarded(() => {
      drawer.current?.close();
      focusHeading.current = true;
      setResult(undefined);
      setPage(destination);
    });
  }
  function guardButton(event: MouseEvent, selector = 'button') {
    const target = (event.target as Element).closest<HTMLButtonElement>(selector);
    if (!target || !guard.current) return;
    if (
      guard.current(() => {
        // Discarding the draft only leaves the editor. Authority actions require a fresh click.
        setPage('Inicio');
        focusHeading.current = true;
        target.focus();
      })
    )
      return;
    event.preventDefault();
    event.stopPropagation();
  }

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try {
      writeFacilitatorTheme(next);
      setThemeWarning(false);
    } catch {
      setThemeWarning(true);
    }
  }

  const navigation = destinations.map(({ label, Icon }) => (
    <button
      key={label}
      type="button"
      aria-current={label === page ? 'page' : undefined}
      onClick={() => navigate(label)}
    >
      <Icon size={19} aria-hidden="true" />
      <span>{label}</span>
    </button>
  ));
  return (
    <div className="fac-workspace" data-theme={theme}>
      <aside className="fac-sidebar">
        <p className="fac-brand">
          <img src={logo} width={34} height={34} alt="" />
          <strong>
            PRISMA<small>Espacio de facilitadores</small>
          </strong>
        </p>
        <nav aria-label="Navegación principal">{navigation}</nav>
        <div className="fac-note">
          <strong>✳ Tu espacio, sin apuro</strong>
          <p>Consultá tus horarios y el grupo de cada turno.</p>
        </div>
        <div className="fac-profile">
          <span className="fac-avatar" aria-hidden="true">
            {initials || 'PR'}
          </span>
          <strong>
            {profile.displayName}
            <small>{banner ? 'Control delegado' : 'Facilitación'}</small>
          </strong>
        </div>
      </aside>
      <div className="fac-body">
        <header className="fac-topbar">
          <div className="fac-section-name">
            <span className="fac-kicker">Espacio de {profile.displayName}</span>
            {page}
          </div>
          <img className="fac-mobile-mark" src={logo} alt="PRISMA" width={32} height={32} />
          <div className="fac-topbar-controls">
            {selected && page !== 'Notificaciones' && (
              <label>
                <span className="fac-kicker">Actividad</span>
                <select
                  aria-label="Actividad"
                  value={activeId}
                  disabled={profile.activities.length < 2 || blocked}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    guarded(() => {
                      selectActivity(value);
                      selectDay(undefined);
                      setResult(undefined);
                    });
                  }}
                >
                  {profile.activities.map((item) => (
                    <option key={item.id} value={item.id}>
                      {activityLabel(item.name)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <span className="fac-avatar" aria-hidden="true">
              {initials || 'PR'}
            </span>
            {menu && (
              <button
                className="fac-icon-button fac-menu-trigger"
                type="button"
                ref={drawerTrigger}
                aria-label="Abrir menú"
                aria-haspopup="dialog"
                disabled={agendaBlocked}
                onClick={() => {
                  if (agendaBlocked || !drawer.current) return;
                  drawer.current.showModal();
                  drawerWasOpen.current = true;
                }}
              >
                <Menu size={22} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>
        {banner && (
          <div
            className="fac-delegated"
            onClickCapture={(event) => guardButton(event, 'button:not([data-renew-delegation])')}
          >
            {banner}
          </div>
        )}
        <main className="fac-page" aria-busy={blocked}>
          {notice}
          {page === 'Notificaciones' ? (
            <h1 ref={heading} tabIndex={-1}>
              Notificaciones
            </h1>
          ) : page === 'Clases' ? (
            <h1 className="fac-classes-heading" ref={heading} tabIndex={-1}>
              Clases
            </h1>
          ) : (
            <section className="fac-welcome fac-card">
              {page === 'Inicio' && <span className="fac-kicker">Tu espacio</span>}
              <h1 ref={heading} tabIndex={-1}>
                {page === 'Inicio' ? `Hola, ${profile.displayName}` : page}
              </h1>
              {page === 'Inicio' && <p>Tu actividad, a simple vista.</p>}
            </section>
          )}
          {page === 'Inicio' && (
            <section className="fac-card fac-agenda" aria-labelledby="fac-agenda-title">
              <div className="fac-agenda-head">
                <div>
                  <span className="fac-kicker">Agenda y participantes</span>
                  <h2 id="fac-agenda-title">
                    {selected ? activityLabel(selected.name) : 'Agenda'}
                  </h2>
                </div>
                {!agendaBlocked && day !== undefined && (
                  <span className="fac-count" aria-live="polite">
                    {participantCount} {participantCount === 1 ? 'inscripto' : 'inscriptos'}
                  </span>
                )}
              </div>
              {agendaBlocked ? (
                <p role="status">Comprobando el acceso…</p>
              ) : !selected ? (
                <p>No tenés actividades asignadas.</p>
              ) : !current ? (
                <p role="status">Cargando la agenda…</p>
              ) : current.error ? (
                <>
                  <p role="alert">
                    {current.error === 'denied'
                      ? 'El acceso a esta actividad ya no está autorizado.'
                      : 'No pudimos cargar la agenda.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setResult(undefined);
                      retry(attempt + 1);
                    }}
                  >
                    Volver a intentar
                  </button>
                </>
              ) : !agenda?.groups.length ? (
                <p>No hay turnos configurados para el período actual.</p>
              ) : (
                <>
                  <div className="fac-days" role="group" aria-label="Días de la actividad">
                    {days.map((weekday) => (
                      <button
                        key={weekday}
                        type="button"
                        aria-pressed={weekday === day}
                        onClick={() => selectDay(weekday)}
                      >
                        {weekdays[weekday]}
                      </button>
                    ))}
                  </div>
                  {shifts.map((shift) => (
                    <section className="fac-agenda-group" key={shift.id}>
                      <h3 className="fac-shift">
                        <Clock size={17} aria-hidden="true" />
                        <span>
                          {shift.start.slice(0, 5)} a {shift.end.slice(0, 5)} h
                        </span>
                      </h3>
                      {shift.participants.length ? (
                        <>
                          <ul className="fac-participants" aria-label="Participantes del turno">
                            {shift.participants.map((person) => (
                              <li key={person.id}>
                                <span>{person.name}</span>
                                <WhatsAppLink
                                  name={person.name}
                                  phone={person.phone}
                                  unavailable={checking}
                                  canOpen={canOperate}
                                />
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : (
                        <p>No hay participantes inscriptos en este turno.</p>
                      )}
                    </section>
                  ))}
                  <p className="fac-footnote">
                    La confirmación anticipada y la asistencia efectiva todavía no están
                    disponibles.
                  </p>
                </>
              )}
            </section>
          )}
          {page === 'Notificaciones' && learning && (
            <Notifications
              activities={profile.activities}
              send={learning}
              guard={guard}
              blocked={agendaBlocked}
              checking={checking}
              scopeRevision={agendaRevision}
            />
          )}
          {page === 'Cuenta' && (
            <section className="fac-card fac-account" aria-label="Preferencias y acceso">
              <h2>Apariencia</h2>
              <button type="button" aria-pressed={theme === 'dark'} onClick={toggleTheme}>
                Tema oscuro
              </button>
              {themeWarning && <p role="status">El navegador no pudo guardar la preferencia.</p>}
              {!blocked && account}
            </section>
          )}
          {page === 'Clases' &&
            learning &&
            (activeId && Date.now() < profile.expiresAt ? (
              <Suspense fallback={<p>Cargando clases…</p>}>
                <Classes
                  pdfMaterials={profile.pdfMaterials}
                  key={activeId}
                  activity={activeId}
                  send={learning}
                  checking={checking}
                  listRevision={agendaRevision}
                  canOperate={canOperate}
                  guard={guard}
                  blocked={blocked}
                />
              </Suspense>
            ) : (
              <p>No hay una actividad autorizada disponible.</p>
            ))}
          {page === 'Clases' && !learning && (
            <section className="fac-card fac-unavailable">
              <p>Esta sección todavía no está disponible en el portal.</p>
            </section>
          )}
        </main>
      </div>
      <nav className="fac-bottom" aria-label="Navegación principal móvil">
        {navigation}
      </nav>
      {menu && (
        <dialog
          ref={drawer}
          className="fac-drawer"
          aria-labelledby={drawerTitle}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom
            )
              event.currentTarget.close();
          }}
          onClose={() => {
            if (drawer.current?.open) return;
            drawerWasOpen.current = false;
            if (document.activeElement === document.body) drawerTrigger.current?.focus();
          }}
        >
          <header>
            <h2 id={drawerTitle}>Menú</h2>
            <button
              type="button"
              autoFocus
              aria-label="Cerrar menú"
              onClick={() => drawer.current?.close()}
            >
              <X size={22} aria-hidden="true" />
            </button>
          </header>
          <nav aria-label="Menú del portal">
            {destinations.map(({ label, Icon }) => (
              <button
                key={label}
                type="button"
                aria-current={label === page ? 'page' : undefined}
                onClick={() => navigate(label)}
              >
                <Icon size={19} aria-hidden="true" /> {label}
              </button>
            ))}
          </nav>
          {!agendaBlocked && <div onClickCapture={(event) => guardButton(event)}>{menu}</div>}
        </dialog>
      )}
    </div>
  );
}
