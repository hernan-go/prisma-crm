import { Component, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { PortalView } from './PortalView';
import { usePortalAuth } from './usePortalAuth';
import './portal.css';
import { FacilitatorAccess } from '../FacilitatorAccess';

import { startPortalUpdates } from './updates';

function Portal() {
  const auth = usePortalAuth();
  const [facilitators, setFacilitators] = useState(false);

  useEffect(() => {
    void fetch('/app/facilitadores', { method: 'HEAD', cache: 'no-store', redirect: 'error' })
      .then((response) =>
        setFacilitators(
          response.ok && !!response.headers.get('content-type')?.includes('text/html'),
        ),
      )
      .catch(() => setFacilitators(false));
  }, []);
  return (
    <>
      {facilitators && (
        <nav aria-label="Accesos">
          <a href="/app/facilitadores">Facilitadores</a>
        </nav>
      )}
      <PortalView {...auth} />
    </>
  );
}
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="portal-card">
        <h1>No pudimos mostrar tu acceso</h1>
        <p>Volvé a cargar la página para comprobar tu sesión.</p>
        <button onClick={() => location.reload()}>Volver a cargar</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
startPortalUpdates();
createRoot(document.getElementById('root')!).render(
  <Boundary>
    {location.pathname === '/app/facilitadores' ? (
      <main>
        <h1>
          <img
            width="40"
            height="40"
            alt=""
            src="/branding/icon-192.png?v=85df2d349cbe91c7fac101e13353cb6ae050ae6d24f4e95bce30b7b5583f6dab"
          />{' '}
          Portal PRISMA
        </h1>
        {navigator.locks ? (
          <FacilitatorAccess />
        ) : (
          <p role="alert">Para ingresar necesitás un navegador con Web Locks y conexión segura.</p>
        )}
      </main>
    ) : (
      <Portal />
    )}
  </Boundary>,
);
