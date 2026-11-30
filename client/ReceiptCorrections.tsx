import { forgetReceipt, rememberReceipt, startReceiptWrite } from './receipt-operation-recovery';
import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';
import { useReceiptActor } from './Auth';
import { ErrorBox, Field, Modal } from './components';
import type { PaymentReceipt } from '../shared/payment-receipts';
import { useReceiptHistory } from './PaymentReceiptActions';
import { receiptAttempts, usePersonReceiptAttempt } from './payment-receipt-attempts';
import { displayReceiptNumber } from './receipt-presentation';
import {
  correctionNotice,
  isUncertain,
  ReceiptConflict,
  sendCorrectionAttempt,
  type CorrectionAttempt,
} from './payment-receipt-requests';

export function ReceiptCorrection({
  path,
  method,
  body,
  personId,
  periodId,
  paymentId,
  accountId,
  description,
  requiresReason = false,
  label,
  close,
  done,
}: {
  path: string;
  method: 'PUT' | 'DELETE';
  body?: unknown;
  personId: number;
  periodId: number;
  paymentId?: number;
  accountId?: number;
  description?: ReactNode;
  requiresReason?: boolean;
  label: string;
  close: () => void;
  done: () => void;
}) {
  const actor = useReceiptActor();
  const [serverRequiresReason, setServerRequiresReason] = useState(requiresReason);
  const qc = useQueryClient();
  const history = useReceiptHistory(personId, periodId);
  const pending = usePersonReceiptAttempt(personId);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const [unconfirmed, setUnconfirmed] = useState<'recoverable' | 'plain'>();
  const matches = (r: PaymentReceipt) =>
    paymentId !== undefined
      ? r.snapshot.paymentId === paymentId
      : accountId !== undefined && r.snapshot.accountId === accountId;
  const related = history.isSuccess ? history.data.filter(matches) : [];
  const active = related.some((r) => r.status === 'active');
  const needsReason = serverRequiresReason || related.length > 0;
  const safeReason = /^[\x20-\x7e\xa0-\xff]{1,2000}$/.test(reason.trim());
  const waiting = !!actor && (!history.isSuccess || history.isFetching);
  async function submit() {
    if (busy || pending || unconfirmed || waiting || active || (needsReason && !safeReason)) return;
    const id = crypto.randomUUID();
    const command: CorrectionAttempt | undefined = needsReason
      ? { path, method, body, operationId: id, reason: reason.trim() }
      : undefined;
    const run = async () => {
      if (command) await sendCorrectionAttempt(command);
      else await startReceiptWrite(() => api(path, method, body));
      return {};
    };
    if (
      !receiptAttempts.start({
        id,
        personId,
        actor,
        label,
        run,
      })
    )
      return;
    setBusy(true);
    setError(undefined);
    let retain = false;
    try {
      if (command) {
        if (!actor) throw new Error('Ingresá para confirmar la corrección.');
        await rememberReceipt(id, actor);
        retain = true;
      }
      await run();
      const refresh = async () => {
        await qc.invalidateQueries({}, { throwOnError: true });
        return {};
      };
      receiptAttempts.confirmed(personId, id, refresh);
      try {
        await refresh();
      } catch {
        retain = true;
        setUnconfirmed('recoverable');
        setError(
          new Error(
            command
              ? 'Corrección confirmada. Cerrá y elegí Verificar operación.'
              : 'Corrección confirmada. Cerrá y elegí Actualizar consultas.',
          ),
        );
        return;
      }
      if (command) forgetReceipt(id);
      retain = false;
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Cambios guardados.' }));
      done();
    } catch (e) {
      if (e instanceof ApiError && e.details?.code === 'RECEIPT_CORRECTION_REQUIRED') {
        setServerRequiresReason(true);
        return;
      }
      if (retain || isUncertain(e)) {
        setUnconfirmed(retain ? 'recoverable' : 'plain');
        if (!retain) await qc.invalidateQueries();
      }
      setError(e instanceof Error ? e : new Error(String(e)));
      if (
        actor &&
        (e instanceof ReceiptConflict ||
          (e instanceof ApiError && (e.status === 409 || e.status === 422)))
      )
        await history.refetch();
    } finally {
      setBusy(false);
      receiptAttempts.finish(personId, id, retain);
    }
  }
  return (
    <Modal title={label} close={close} dirtyOverride={false}>
      <div className="receipt-controls">
        {description}
        <p>{correctionNotice}</p>
        {actor && history.isFetching && <p role="status">Verificando referencias de recibos…</p>}
        {active && (
          <p role="alert">Anulá el recibo vigente antes de corregir o borrar el movimiento.</p>
        )}
        {actor && history.isError && (
          <>
            <ErrorBox error={history.error} />
            <button type="button" disabled={busy} onClick={() => void history.refetch()}>
              Reintentar consulta
            </button>
          </>
        )}
        {needsReason && !active && (
          <Field label="Motivo de corrección">
            <textarea
              value={reason}
              maxLength={2000}
              disabled={busy || !!pending || !!unconfirmed}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
        {!!reason.trim() && !safeReason && (
          <p role="status">
            Escribí el motivo en una sola línea, con letras, números y signos habituales.
          </p>
        )}
        {(pending || unconfirmed === 'recoverable') && !busy && (
          <p role="status">
            Cerrá este diálogo y usá Verificar operación si el intento sigue pendiente.
          </p>
        )}
        {unconfirmed === 'plain' && (
          <p role="alert">
            Resultado sin confirmar. Cerrá y verificá el registro antes de volver a corregirlo.
          </p>
        )}
        <ErrorBox error={error} />
        <div className="actions">
          <button type="button" onClick={close}>
            {busy || pending || unconfirmed ? 'Cerrar' : 'Cancelar'}
          </button>
          <button
            type="button"
            className={method === 'DELETE' ? 'danger' : 'primary'}
            disabled={
              busy ||
              !!pending ||
              !!unconfirmed ||
              active ||
              (needsReason && !safeReason) ||
              waiting
            }
            onClick={() => void submit()}
          >
            {label}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ReceiptDeleteButton({
  path,
  personId,
  periodId,
  paymentId,
  disabled,
}: {
  path: string;
  personId: number;
  periodId: number;
  paymentId: number;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pending = usePersonReceiptAttempt(personId);
  const history = useReceiptHistory(personId, periodId);
  const active =
    history.isSuccess && !history.isFetching
      ? history.data.find((r) => r.snapshot.paymentId === paymentId && r.status === 'active')
      : undefined;
  return (
    <>
      <button
        type="button"
        className="danger subtle"
        disabled={disabled || !!pending}
        onClick={() => setOpen(true)}
      >
        Eliminar
      </button>
      {open &&
        (active ? (
          <Modal title="Pago protegido" close={() => setOpen(false)}>
            <p>
              El pago tiene el recibo vigente {displayReceiptNumber(active.number)}. Anulalo antes
              de modificar o eliminar el pago.
            </p>
          </Modal>
        ) : (
          <ReceiptCorrection
            path={path}
            method="DELETE"
            personId={personId}
            periodId={periodId}
            paymentId={paymentId}
            label="Eliminar pago"
            description={<p>Se eliminará el movimiento y se recalcularán los totales.</p>}
            close={() => setOpen(false)}
            done={() => setOpen(false)}
          />
        ))}
    </>
  );
}

export function ReceiptEditButton({
  personId,
  periodId,
  paymentId,
  disabled,
  edit,
}: {
  personId: number;
  periodId: number;
  paymentId: number;
  disabled: boolean;
  edit: () => void;
}) {
  const pending = usePersonReceiptAttempt(personId);
  const history = useReceiptHistory(personId, periodId);
  const [warn, setWarn] = useState(false);
  const active =
    history.isSuccess && !history.isFetching
      ? history.data.find((r) => r.snapshot.paymentId === paymentId && r.status === 'active')
      : undefined;
  return (
    <>
      <button
        disabled={disabled || !!pending}
        onClick={() => {
          if (active) setWarn(true);
          else edit();
        }}
      >
        Editar
      </button>
      {warn && (
        <Modal title="Pago protegido" close={() => setWarn(false)}>
          <p>
            El pago tiene el recibo vigente {active ? displayReceiptNumber(active.number) : ''}.
            Anulalo antes de modificar o eliminar el pago.
          </p>
        </Modal>
      )}
    </>
  );
}
