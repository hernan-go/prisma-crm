import { useEffect, useRef, useState } from 'react';
import { facilitatorRequest } from './FacilitatorAccess';
import { statusOf } from './portal/learning-session';

export function LearningBackup({
  proof,
  revoked,
  disabled,
  onBusy,
}: {
  proof: string;
  revoked: () => void;
  disabled: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const [busy, wait] = useState(false),
    [message, notice] = useState('');
  const pending = useRef(false);
  const authority = useRef(proof);
  const active = useRef(true);
  authority.current = proof;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function download() {
    if (pending.current || disabled) return;
    pending.current = true;
    wait(true);
    onBusy?.(true);
    notice('Preparando el ZIP…');
    try {
      const data = await facilitatorRequest<Blob>(
        true,
        'learningadmin',
        { command: 'backup', input: null },
        proof,
      );
      if (!active.current || authority.current !== proof) return;
      if (!(data instanceof Blob) || data.type !== 'application/zip') throw Error('ZIP inválido');
      const href = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = href;
      link.download = 'OBERON-respaldo-educativo.zip';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 30000);
      notice('Descarga iniciada. Guardá el ZIP en un lugar privado.');
    } catch (e) {
      if (active.current && authority.current === proof) {
        if ([401, 403].includes(statusOf(e))) revoked();
        else notice('No se pudo generar el respaldo. Reintentá en unos minutos.');
      }
    } finally {
      pending.current = false;
      if (active.current) {
        wait(false);
        onBusy?.(false);
      }
    }
  }
  return (
    <section aria-label="Respaldo educativo">
      <h3>Respaldo educativo</h3>
      <p>Incluye borradores, historial y PDF institucionales. Contiene información privada.</p>
      <button type="button" disabled={busy || disabled} onClick={() => void download()}>
        Generar y descargar ZIP
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
