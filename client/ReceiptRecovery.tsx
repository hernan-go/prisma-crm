import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useReceiptActor } from './Auth';
import { ErrorBox } from './components';
import { receiptAttempts, useReceiptAttempts } from './payment-receipt-attempts';
import { displayReceiptNumber } from './receipt-presentation';
import {
  forgetReceipt,
  pendingReceiptKeys,
  pendingReceiptWarning,
  verifyReceiptOperation,
  watchReceiptKeys,
} from './receipt-operation-recovery';

export function ReceiptRecovery() {
  const actor = useReceiptActor();
  const qc = useQueryClient();
  const attempts = useReceiptAttempts();
  const busy = useRef(new Set<string>());
  const [keys, setKeys] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ actor: string; message?: string; error?: Error }>();
  useEffect(() => {
    const sync = () => {
      try {
        setKeys(pendingReceiptKeys(localStorage));
      } catch {
        setKeys([]);
      }
    };
    sync();
    return watchReceiptKeys(sync);
  }, []);
  const result = feedback?.actor === actor ? feedback : undefined;
  const refreshOnly = attempts.filter(
    (entry) =>
      entry.actor === actor &&
      entry.confirmed &&
      entry.phase === 'pending' &&
      !keys.includes(entry.id),
  );
  if (!actor || (!keys.length && !refreshOnly.length && !result)) return null;

  async function recover(
    owner: string,
    key: string,
    cancel = false,
    refresh?: () => Promise<unknown>,
  ) {
    if (busy.current.has(key)) return;
    if (
      cancel &&
      !window.confirm(
        '¿Cancelar este intento? Si ya se confirmó, el servidor devolverá el resultado.',
      )
    )
      return;
    busy.current.add(key);
    setFeedback(undefined);
    try {
      if (refresh) {
        await refresh();
        receiptAttempts.resolved(key);
        setFeedback({ actor: owner, message: 'Consultas actualizadas.' });
        return;
      }
      const status = await verifyReceiptOperation(key, cancel);
      if (status.status === 'unconfirmed') {
        setFeedback({
          actor: owner,
          message:
            'Todavía no hay un resultado acreditado para esta sesión. Podés volver a consultar.',
        });
        return;
      }
      if (status.status === 'confirmed') await qc.invalidateQueries({}, { throwOnError: true });
      forgetReceipt(key);
      receiptAttempts.resolved(key);
      setFeedback({
        actor: owner,
        message:
          status.status === 'cancelled'
            ? 'Intento cancelado.'
            : status.receiptNumber
              ? 'Operación confirmada. Recibo ' + displayReceiptNumber(status.receiptNumber) + '.'
              : 'Corrección confirmada. Se actualizaron las consultas.',
      });
    } catch (error) {
      setFeedback({
        actor: owner,
        error: error instanceof Error ? error : new Error(String(error)),
      });
    } finally {
      busy.current.delete(key);
    }
  }
  return (
    <section className="panel receipt-controls" aria-label="Recuperación de recibos y correcciones">
      {!!keys.length && <p role="status">{pendingReceiptWarning}</p>}
      {keys.map((key) => (
        <div key={key}>
          <span>Intento {key.slice(0, 8)}</span>
          <button type="button" onClick={() => void recover(actor, key)}>
            Verificar operación
          </button>
          <button type="button" onClick={() => void recover(actor, key, true)}>
            Cancelar intento
          </button>
        </div>
      ))}
      {refreshOnly.map((entry) => (
        <button
          key={entry.id}
          type="button"
          onClick={() => void recover(actor, entry.id, false, entry.run)}
        >
          Actualizar consultas · {entry.label}
        </button>
      ))}
      {result?.message && <p role="status">{result.message}</p>}
      <ErrorBox error={result?.error} />
    </section>
  );
}
