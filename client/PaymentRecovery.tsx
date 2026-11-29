import { useEffect, useReducer, useState } from 'react';
import {
  paymentResolutionMessage,
  pendingKeys,
  recoverPayment,
  refreshPaymentView,
} from './payment-intent';
import { useQueryClient } from '@tanstack/react-query';
export function PaymentRecovery({
  onResolved,
}: {
  onResolved?: (key: string, message: string) => void;
}) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [message, setMessage] = useState('');
  const [review, setReview] = useState('');
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  useEffect(() => {
    window.addEventListener('storage', refresh);
    window.addEventListener('payment-intent', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('payment-intent', refresh);
    };
  }, []);
  let keys: string[] = [];
  try {
    if (typeof window !== 'undefined') keys = pendingKeys(window.localStorage);
  } catch {
    return (
      <p role="alert">Almacenamiento no disponible. Recuperá el acceso antes de registrar pagos.</p>
    );
  }
  async function check(key: string, cancel = false) {
    if (busy) return;
    setBusy(true);
    try {
      const { result, warning } = await recoverPayment(localStorage, key, cancel);
      if (result.status === 'unconfirmed') {
        setMessage('Sin confirmación visible. Conservá la referencia y volvé a verificar.');
        return;
      }
      const financial = paymentResolutionMessage(result);
      const notice = financial + (warning ? ' ' + warning : '');
      setMessage(notice);
      setReview('');
      window.dispatchEvent(new Event('payment-intent'));
      onResolved?.(key, notice);
      void refreshPaymentView(() => qc.invalidateQueries({}, { throwOnError: true })).then(
        (warning) => {
          if (warning)
            window.dispatchEvent(new CustomEvent('toast', { detail: financial + ' ' + warning }));
        },
      );
    } catch {
      setMessage(
        'Resolución incierta. Conservá la referencia y consultá o repetí la operación con acceso autorizado. Para un pago registrado con contraseña compartida, podés volver a ingresar con ese mismo método. Si usaste una identidad individual, ingresá con esa identidad.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {keys.map((key) => (
        <div key={key}>
          <p>Pago pendiente de verificar · {key.slice(0, 8)}</p>
          <button type="button" disabled={busy} onClick={() => void check(key)}>
            Verificar registro
          </button>
          <button type="button" disabled={busy} onClick={() => setReview(key)}>
            Cancelar intento de registro
          </button>
          {review === key && (
            <div role="group" aria-label="Confirmar cancelación del intento">
              <p>
                Cancelar el intento impide un alta pendiente con esta referencia. No elimina, anula
                ni modifica un pago ya registrado: si ya existe, se recuperará su confirmación. Usá
                el mismo método de acceso y, si es individual, la misma identidad autorizada.
              </p>
              <button type="button" disabled={busy} onClick={() => void check(key, true)}>
                Confirmar cancelación del intento
              </button>
              <button type="button" disabled={busy} onClick={() => setReview('')}>
                Volver
              </button>
            </div>
          )}
        </div>
      ))}
      <p role="status" aria-atomic="true">
        {message}
      </p>
    </>
  );
}
