import './learning-admin.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { startAuthentication } from '@simplewebauthn/browser';
import { z } from 'zod';
import { facilitatorRequest } from './FacilitatorAccess';
import { LearningMaintenance } from './portal/LearningMaintenance';
import { LearningBackup } from './LearningBackup';
import { statusOf } from './portal/learning-session';
export function LearningAdmin({ protection }: { protection?: (active: boolean) => void }) {
  const [identity, setIdentity] = useState<{ id: string; name: string }>(),
    [session, setSession] = useState<{ proof: string; expiresAt: number }>(),
    [message, notice] = useState(''),
    [busy, wait] = useState(false),
    [paused, pause] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [operating, setOperating] = useState(false);
  const [attempt, retry] = useState(0);
  const generation = useRef(0);
  const renewing = useRef(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    let active = true;
    facilitatorRequest(true, 'learningadmin', { command: 'identity', input: null })
      .then((value) => {
        const current = z.object({ id: z.uuid(), name: z.string() }).parse(value);
        if (active) setIdentity(current);
      })
      .catch(() => {
        if (active) notice('No se pudo acreditar la identidad administrativa.');
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [attempt]);
  const revoke = useCallback(() => {
    setSession(undefined);
    setOperating(false);
    setBackupBusy(false);
    pause(false);
    notice('Verificá nuevamente tu identidad para continuar.');
  }, []);
  const send = useCallback(
    (action: string, body: unknown) =>
      facilitatorRequest<unknown>(true, action, body, session?.proof),
    [session],
  );
  useEffect(() => {
    if (!session) return;
    let active = true;
    const validate = async () => {
      const started = generation.current;
      try {
        if (renewing.current) return;
        await send('learningadmin', { command: 'check', input: null });
        if (active && started === generation.current && !renewing.current) pause(false);
      } catch (e) {
        if (active && started === generation.current && !renewing.current) {
          if ([401, 403].includes(statusOf(e))) revoke();
          else pause(true);
        }
      }
    };
    const interval = window.setInterval(() => void validate(), 30000);
    const timer = window.setTimeout(revoke, Math.max(0, session.expiresAt - Date.now()));
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [session, send, revoke]);
  async function verify() {
    if (busy || operating || backupBusy || renewing.current) return;
    generation.current++;
    renewing.current = true;
    wait(true);
    notice('');
    try {
      const input = { kind: 'verify' };
      const optionsJSON = await facilitatorRequest<
        Parameters<typeof startAuthentication>[0]['optionsJSON']
      >(true, 'learningverify', input);
      const response = await startAuthentication({ optionsJSON });
      const verified = await facilitatorRequest(true, 'learningfinish', {
        kind: 'verify',
        challenge: optionsJSON.challenge,
        response,
      });
      const { proof, expiresAt, owner } = z
        .object({ proof: z.string().min(1), expiresAt: z.number(), owner: z.uuid() })
        .parse(verified);
      if (owner !== identity?.id) {
        revoke();
        setIdentity(undefined);
        return;
      }
      if (alive.current) {
        pause(false);
        setSession({ proof, expiresAt });
      }
    } catch (error) {
      if (alive.current) {
        if ([401, 403].includes(statusOf(error))) revoke();
        else notice('No se pudo verificar la credencial individual. Volvé a intentarlo.');
      }
    } finally {
      renewing.current = false;
      if (alive.current) wait(false);
    }
  }
  return (
    <section className="panel learning-admin">
      <h2>Administración educativa</h2>
      {identity && (
        <p>
          Super Admin · <strong>{identity.name}</strong> <small>({identity.id})</small>
        </p>
      )}
      {!identity && message && (
        <button
          onClick={() => {
            notice('');
            retry((n) => n + 1);
          }}
        >
          Volver a consultar identidad
        </button>
      )}
      <button disabled={busy || operating || !identity} onClick={() => void verify()}>
        {session ? 'Renovar verificación' : 'Verificar con passkey'}
      </button>
      <p role="status">{paused ? 'Acciones pausadas hasta revalidar la sesión.' : message}</p>
      {session && (
        <fieldset className="learning-admin-panel" disabled={paused || busy}>
          <LearningMaintenance
            blocked={paused || busy || backupBusy}
            onBusy={setOperating}
            protection={protection}
            send={send}
            revoked={revoke}
          />
          <LearningBackup
            proof={session.proof}
            revoked={revoke}
            disabled={operating}
            onBusy={setBackupBusy}
          />
        </fieldset>
      )}
    </section>
  );
}
