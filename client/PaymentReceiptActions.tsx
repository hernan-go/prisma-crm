import { forgetReceipt, rememberReceipt } from './receipt-operation-recovery';
import {
  receiptMoney as formatMoney,
  displayReceiptNumber as rn,
  receiptDateTime,
} from './receipt-presentation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useReceiptActor } from './Auth';
import { api } from './api';
import { receiptAttempts, usePersonReceiptAttempt } from './payment-receipt-attempts';
import { ErrorBox, Field, Modal } from './components';
import { formatDate, paymentMethodLabel, recipientLabel } from '../shared/domain';
import {
  receiptNumber,
  type PaymentReceipt,
  type ReceiptCommand,
  type ReceiptPreviewInput,
} from '../shared/payment-receipts';
import { PaymentReceiptPaper } from './PaymentReceiptPaper';
import { receiptStatus } from './receipt-layout';
import {
  pendingReceiptPayments,
  replacementReceiptPayments,
  prepareReceipt,
  receiptDetail,
  receiptHistory,
  sendReceiptAttempt,
  ReceiptConflict,
  type ReceiptPreview,
} from './payment-receipt-requests';

export interface ReceiptPayment {
  id: number;
  person_id: number;
  date: string;
  amount: string;
  method: 'cash' | 'transfer';
  recipient: 'jesica' | 'hernan';
}
export function useReceiptHistory(personId: number, periodId?: number, enabled = true) {
  const actor = useReceiptActor();
  return useQuery({
    queryKey: ['payment-receipts', actor, personId, periodId],
    queryFn: () => receiptHistory(personId, periodId),
    enabled: enabled && !!actor && personId > 0,
    retry: false,
    staleTime: 20_000,
  });
}

type View =
  | { kind: 'history' }
  | { kind: 'detail'; number: string }
  | { kind: 'choose'; payments: ReceiptPayment[]; replaces?: string }
  | { kind: 'issue'; paymentId: number; replaces?: string }
  | { kind: 'void'; number: string };

function ReceiptDialog({
  children,
  title,
  close,
  step,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  step?: string;
}) {
  const opener = useRef(document.activeElement);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, [step]);
  useEffect(() => {
    const element = opener.current;
    return () => {
      queueMicrotask(() => {
        if (element instanceof HTMLElement && element.isConnected) element.focus();
      });
    };
  }, []);
  return (
    <Modal title={title} close={close} dirtyOverride={false}>
      <div ref={first} tabIndex={-1} aria-label={title}>
        {children}
      </div>
    </Modal>
  );
}

export function ReceiptActions({
  personId,
  periodId,
  payments = [],
  paymentId,
  historyOnly = false,
  initialNumber,
  onClose,
}: {
  personId: number;
  periodId?: number;
  payments?: ReceiptPayment[];
  paymentId?: number;
  historyOnly?: boolean;
  initialNumber?: string;
  onClose?: () => void;
}) {
  const actor = useReceiptActor();
  const [view, setView] = useState<View | undefined>(
    initialNumber ? { kind: 'detail', number: initialNumber } : undefined,
  );
  const history = useReceiptHistory(
    personId,
    periodId,
    (!historyOnly && !initialNumber) || view?.kind === 'history',
  );
  const recover = usePersonReceiptAttempt(personId);
  if (!actor) return null;
  const complete = history.isSuccess && !history.isFetching;
  const items = complete ? history.data : [];
  const movementReceipts =
    paymentId === undefined ? [] : items.filter((r) => r.snapshot.paymentId === paymentId);
  const current = movementReceipts.find((r) => r.status === 'active') ?? movementReceipts[0];
  const eligible = pendingReceiptPayments(payments, items);
  const choose = (list: ReceiptPayment[], replaces?: string) =>
    setView(
      list.length === 1
        ? { kind: 'issue', paymentId: list[0].id, replaces }
        : { kind: 'choose', payments: list, replaces },
    );
  const close = () => {
    setView(undefined);
    onClose?.();
  };
  return (
    <>
      {!initialNumber &&
        (historyOnly || (paymentId === undefined && (items.length > 0 || history.isError))) && (
          <button
            className="receipt-history-action"
            type="button"
            onClick={() => setView({ kind: 'history' })}
          >
            Historial de recibos
          </button>
        )}
      {!initialNumber &&
        !historyOnly &&
        !recover &&
        paymentId === undefined &&
        complete &&
        eligible.length > 0 && (
          <button className="receipt-generate" type="button" onClick={() => choose(eligible)}>
            Generar recibo
          </button>
        )}
      {current && (
        <button type="button" onClick={() => setView({ kind: 'detail', number: current.number })}>
          Ver recibo · {receiptStatus[current.status]}
        </button>
      )}
      {view && (
        <ReceiptDialog
          title="Recibos de cobro"
          close={close}
          step={view.kind === 'detail' ? view.number : view.kind}
        >
          {view.kind === 'history' && (
            <div className="receipt-history">
              {history.isFetching && <p role="status">Cargando historial…</p>}
              <ErrorBox error={history.error} />
              {history.isError && (
                <button type="button" onClick={() => void history.refetch()}>
                  Reintentar consulta
                </button>
              )}
              {complete && !items.length && <p>Sin recibos emitidos.</p>}
              {items.length > 0 && (
                <ul>
                  {items.map((r) => (
                    <li key={rn(r.number)}>
                      <button
                        type="button"
                        onClick={() => setView({ kind: 'detail', number: r.number })}
                      >
                        Recibo {rn(r.number)} · {formatMoney(r.snapshot.amount)} ·{' '}
                        {receiptStatus[r.status]} · {formatDate(r.snapshot.paymentDate)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {view.kind === 'choose' && (
            <div className="receipt-history">
              <h3>
                {view.replaces ? 'Sustituir recibo ' + rn(view.replaces) : 'Seleccioná un pago'}
              </h3>
              {view.replaces && <p>El recibo anterior se conserva. El nuevo recibe otro número.</p>}
              {view.payments.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={!!recover}
                  onClick={() =>
                    setView({ kind: 'issue', paymentId: p.id, replaces: view.replaces })
                  }
                >
                  {formatDate(p.date)} · {formatMoney(p.amount)} · {paymentMethodLabel(p.method)} ·{' '}
                  {recipientLabel(p.recipient)}
                </button>
              ))}
            </div>
          )}
          {view.kind === 'detail' && (
            <ReceiptDetailView
              key={rn(view.number)}
              actor={actor}
              number={view.number}
              open={(number) => setView({ kind: 'detail', number })}
              history={() => setView({ kind: 'history' })}
              voidReceipt={
                recover ? undefined : () => setView({ kind: 'void', number: view.number })
              }
              replace={recover ? undefined : choose}
            />
          )}
          {(view.kind === 'issue' || view.kind === 'void') && (
            <ReceiptReview
              key={view.kind}
              personId={personId}
              actor={actor}
              view={view}
              blocked={!!recover}
              done={(number) => {
                setView({ kind: 'detail', number });
              }}
            />
          )}
        </ReceiptDialog>
      )}
    </>
  );
}

function ReceiptDetailView({
  actor,
  number,
  open,
  history,
  voidReceipt,
  replace,
}: {
  actor: string;
  number: string;
  open: (number: string) => void;
  history: () => void;
  voidReceipt?: () => void;
  replace?: (payments: ReceiptPayment[], replaces: string) => void;
}) {
  const q = useQuery({
    queryKey: ['payment-receipts', actor, 'detail', number],
    queryFn: () => receiptDetail(number),
    retry: false,
  });
  if (q.isPending) return <p role="status">Consultando recibo…</p>;
  if (q.isError)
    return (
      <div className="receipt-controls">
        <ErrorBox error={q.error} />
        <button type="button" onClick={() => void q.refetch()}>
          Reintentar consulta
        </button>
        <button type="button" onClick={history}>
          Volver al historial
        </button>
      </div>
    );
  const r = q.data;
  return (
    <div className="receipt-grid">
      {r.reproduction.available ? (
        <PaymentReceiptPaper key={r.number} snapshot={r.snapshot} receipt={r} artwork={r.artwork} />
      ) : (
        <p role="status">
          Vista del documento no disponible. Los recursos están{' '}
          {r.reproduction.reason === 'corrupt' ? 'dañados' : 'ausentes'}.
        </p>
      )}
      <div className="receipt-controls">
        <h3>
          Recibo {rn(r.number)} · {receiptStatus[r.status]}
        </h3>
        <p>
          {r.snapshot.personName} · {formatMoney(r.snapshot.amount)} · Pago del{' '}
          {formatDate(r.snapshot.paymentDate)}
        </p>
        <p>Emisión: {receiptDateTime(r.issuedAt)}</p>
        {r.endedAt && <p>Fecha de baja documental: {receiptDateTime(r.endedAt)}</p>}
        {r.reason && <p>Motivo: {r.reason}</p>}
        {r.replaces && (
          <button type="button" onClick={() => open(r.replaces!)}>
            Ver anterior · {rn(r.replaces)}
          </button>
        )}
        {r.replacedBy && (
          <button type="button" onClick={() => open(r.replacedBy!)}>
            Ver reemplazo · {rn(r.replacedBy)}
          </button>
        )}
        <button type="button" onClick={history}>
          Volver al historial
        </button>
        {r.status === 'active' && voidReceipt && (
          <button type="button" onClick={voidReceipt}>
            Anular recibo
          </button>
        )}
        {replace && !r.replacedBy && r.status !== 'replaced' && (
          <ReceiptReplacement receipt={r} choose={replace} />
        )}
      </div>
    </div>
  );
}

function ReceiptReplacement({
  receipt,
  choose,
}: {
  receipt: PaymentReceipt;
  choose: (payments: ReceiptPayment[], replaces: string) => void;
}) {
  const { personId, periodId } = receipt.snapshot;
  const [open, setOpen] = useState(false);
  const path = `/payments?period_id=${periodId}`;
  const payments = useQuery({
    queryKey: ['payments', path],
    queryFn: () => api<ReceiptPayment[]>(path),
    enabled: open,
    retry: false,
  });
  const history = useReceiptHistory(personId, periodId, open);
  const ready =
    payments.isSuccess && history.isSuccess && !payments.isFetching && !history.isFetching;
  const current = ready ? history.data.find((item) => item.number === receipt.number) : undefined;
  const own = ready ? payments.data.filter((p) => p.person_id === personId) : [];
  const candidates =
    ready && current && !current.replacedBy && current.status !== 'replaced'
      ? replacementReceiptPayments(own, history.data, current)
      : [];
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)}>
        Sustituir recibo
      </button>
    );
  return (
    <>
      {(payments.isFetching || history.isFetching) && (
        <p role="status">Verificando pagos del período original…</p>
      )}
      <ErrorBox error={payments.error ?? history.error} />
      {(payments.isError || history.isError) && (
        <button
          type="button"
          onClick={() => {
            void payments.refetch();
            void history.refetch();
          }}
        >
          Reintentar consultas
        </button>
      )}
      {ready && !candidates.length && <p>No hay pagos elegibles para sustituir este recibo.</p>}
      {candidates.length > 0 && (
        <>
          <p>
            Pago original #{receipt.snapshot.paymentId} · {formatDate(receipt.snapshot.paymentDate)}{' '}
            · {formatMoney(receipt.snapshot.amount)}
          </p>
          <button type="button" onClick={() => choose(candidates, receipt.number)}>
            Elegir pago para sustituir
          </button>
        </>
      )}
    </>
  );
}

function ReceiptReview({
  personId,
  actor,
  view,
  blocked,
  done,
}: {
  personId: number;
  actor: string;
  view: Extract<View, { kind: 'issue' | 'void' }>;
  blocked: boolean;
  done: (number: string) => void;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<ReceiptPreview>();
  const [uncertainId, setUncertainId] = useState<string>();
  const pending = usePersonReceiptAttempt(personId);
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const inFlight = useRef(false);
  const submitButton = useRef<HTMLButtonElement>(null);
  const focusAfterPrepare = useRef(false);
  const focus = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!preview) return;
    if (focusAfterPrepare.current) {
      submitButton.current?.focus();
      focusAfterPrepare.current = false;
    }
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, preview.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [preview]);
  useEffect(() => {
    if (error) focus.current?.focus();
  }, [error]);
  const input: ReceiptPreviewInput | undefined =
    view.kind === 'issue'
      ? {
          paymentId: view.paymentId,
          observation: text.trim(),
          ...(view.replaces ? { replaces: view.replaces } : {}),
        }
      : undefined;

  async function prepare(source: ReceiptPreviewInput) {
    if (
      inFlight.current ||
      receiptAttempts.getSnapshot().some((entry) => entry.personId === personId)
    )
      return;
    inFlight.current = true;
    setBusy(true);
    setConfirm(false);
    setError(undefined);
    try {
      setPreview(await prepareReceipt(source));
      setExpired(false);
    } catch (e) {
      setPreview(undefined);
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (view.kind === 'issue' && !blocked)
      void prepare({
        paymentId: view.paymentId,
        observation: '',
        ...(view.replaces ? { replaces: view.replaces } : {}),
      });
    // Prepare once for this mounted review. Subsequent previews require user action.
  }, []);

  const changed = input && preview && input.observation !== preview.snapshot.observation;
  async function submit() {
    if (inFlight.current || blocked || uncertainId) return;
    if (input && (!preview || changed || Date.now() >= preview.expiresAt)) {
      if (preview && Date.now() >= preview.expiresAt) setExpired(true);
      setConfirm(false);
      return;
    }
    const command: ReceiptCommand | undefined =
      input && preview
        ? {
            ...input,
            kind: 'issue',
            operationId: crypto.randomUUID(),
            previewToken: preview.previewToken,
          }
        : view.kind === 'void' && text.trim()
          ? {
              kind: 'void',
              operationId: crypto.randomUUID(),
              receiptNumber: view.number,
              reason: text.trim(),
            }
          : undefined;
    if (!command) return;
    const run = async () => ({ receiptNumber: (await sendReceiptAttempt(command)).number });
    const label =
      command.kind === 'void'
        ? 'Anular recibo ' + rn(command.receiptNumber)
        : command.replaces
          ? 'Sustituir recibo ' + rn(command.replaces)
          : 'Emitir recibo';
    if (!receiptAttempts.start({ personId, actor, id: command.operationId, label, run })) return;
    setBusy(true);
    setError(undefined);
    inFlight.current = true;
    let retain = false;
    try {
      await rememberReceipt(command.operationId, actor);
      retain = true;
      const result = await run();
      const refresh = async () => {
        await qc.invalidateQueries({}, { throwOnError: true });
        return result;
      };
      receiptAttempts.confirmed(personId, command.operationId, refresh);
      try {
        await refresh();
      } catch {
        retain = true;
        setUncertainId(command.operationId);
        setError(
          new Error('Operación confirmada. Cerrá y elegí Verificar operación antes de operar.'),
        );
        return;
      }
      forgetReceipt(command.operationId);
      retain = false;
      done(result.receiptNumber);
    } catch (e) {
      // Once a response was uncertain, a later authentication/availability error cannot reconcile it.
      if (!retain) {
        if (input) setPreview(undefined);
        if (e instanceof ReceiptConflict)
          void qc.invalidateQueries({ queryKey: ['payment-receipts'] });
      }
      if (retain) setUncertainId(command.operationId);
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      inFlight.current = false;
      setBusy(false);
      receiptAttempts.finish(personId, command.operationId, retain);
    }
  }
  const issue = view.kind === 'issue';
  return (
    <div className={issue && preview ? 'receipt-grid' : undefined}>
      <div className="receipt-controls receipt-review-controls" aria-busy={busy}>
        <h3>
          {issue
            ? view.replaces
              ? 'Sustituir recibo ' + rn(view.replaces)
              : 'Revisar emisión'
            : 'Anular recibo'}
        </h3>
        {!issue && <p>Recibo {rn(view.number)}. Anularlo no devuelve dinero ni cambia el pago.</p>}
        {issue && view.replaces && (
          <p>Se conserva el recibo {rn(view.replaces)} y el nuevo recibe otro número.</p>
        )}
        {issue && <p>El número se asigna al confirmar. El pago ya está registrado.</p>}
        <Field label={issue ? 'Observación pública (opcional)' : 'Motivo de anulación'}>
          <textarea
            maxLength={2000}
            disabled={busy || !!uncertainId || blocked}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setConfirm(false);
            }}
          />
        </Field>
        {busy && (
          <p role="status">{pending ? 'Confirmando operación…' : 'Preparando vista previa…'}</p>
        )}
        {(blocked || uncertainId) && !busy && (
          <p role="status">
            Cerrá este diálogo y usá Verificar operación si el intento sigue pendiente.
          </p>
        )}
        {!uncertainId && expired && (
          <p role="status">La vista previa venció. Prepará una nueva y revisala.</p>
        )}
        {error && (
          <p role="alert" ref={focus} tabIndex={-1}>
            {error instanceof ReceiptConflict ? 'Conflicto. Revisá nuevamente. ' : ''}
            {error.message}
          </p>
        )}
        {input && !uncertainId && (!preview || expired || changed) && (
          <button
            type="button"
            disabled={busy || blocked}
            onClick={() => {
              focusAfterPrepare.current = true;
              void prepare(input);
            }}
          >
            Preparar vista previa
          </button>
        )}
      </div>
      {issue && preview && (
        <PaymentReceiptPaper
          snapshot={preview.snapshot}
          observation={text.trim()}
          artwork={preview.artwork}
          actor={actor}
        />
      )}
      <div className="receipt-review-submit receipt-controls">
        {confirm && (
          <div role="group" aria-label="Confirmar emisión">
            <p>
              Se asignará un número permanente. Las correcciones posteriores requerirán anular o
              sustituir el recibo.
            </p>
            {view.kind === 'issue' && view.replaces && (
              <p>Se conserva el recibo {rn(view.replaces)} y el nuevo recibe otro número.</p>
            )}
            <button type="button" onClick={() => setConfirm(false)}>
              Volver a revisar
            </button>
          </div>
        )}
        <button
          ref={submitButton}
          className={issue ? 'primary' : 'danger'}
          type="button"
          disabled={
            busy ||
            blocked ||
            !!uncertainId ||
            (issue ? !preview || expired || changed : !text.trim())
          }
          onClick={() => {
            if (issue && !confirm) setConfirm(true);
            else void submit();
          }}
        >
          {issue
            ? view.replaces
              ? 'Confirmar sustitución'
              : confirm
                ? 'Confirmar emisión'
                : 'Emitir recibo'
            : 'Confirmar anulación'}
        </button>
      </div>
    </div>
  );
}

export function ReceiptNumberLookup() {
  const actor = useReceiptActor();
  const fieldId = useId();
  const [value, setValue] = useState('');
  const [number, setNumber] = useState('');
  const [invalid, setInvalid] = useState(false);
  if (!actor) return null;
  return (
    <>
      <form
        className="receipt-lookup"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = receiptNumber.safeParse(value.trim().replace(/^0+/, ''));
          setInvalid(!parsed.success);
          if (parsed.success) setNumber(parsed.data);
        }}
      >
        <label htmlFor={fieldId}>Buscar recibo por número</label>
        <div className="receipt-lookup-controls">
          <input
            id={fieldId}
            aria-invalid={invalid}
            aria-describedby={invalid ? `${fieldId}-error` : undefined}
            required
            pattern="[0-9]{1,20}"
            inputMode="numeric"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setInvalid(false);
            }}
          />
          <button className="receipt-lookup-action" type="submit">
            Consultar
          </button>
        </div>
        {invalid && (
          <small className="error" id={`${fieldId}-error`}>
            Ingresá un número de recibo válido.
          </small>
        )}
      </form>
      {number && (
        <ReceiptLookupResult
          key={number}
          actor={actor}
          number={number}
          close={() => setNumber('')}
        />
      )}
    </>
  );
}

function ReceiptLookupResult({
  actor,
  number,
  close,
}: {
  actor: string;
  number: string;
  close: () => void;
}) {
  const q = useQuery({
    queryKey: ['payment-receipts', actor, 'detail', number],
    queryFn: () => receiptDetail(number),
    retry: false,
  });
  if (q.isSuccess)
    return (
      <ReceiptActions
        personId={q.data.snapshot.personId}
        periodId={q.data.snapshot.periodId}
        initialNumber={number}
        onClose={close}
      />
    );
  return (
    <ReceiptDialog title="Consulta histórica" close={close}>
      {q.isPending ? (
        <p role="status">Consultando recibo…</p>
      ) : (
        <>
          <ErrorBox error={q.error} />
          <button type="button" onClick={() => void q.refetch()}>
            Reintentar consulta
          </button>
        </>
      )}
    </ReceiptDialog>
  );
}
