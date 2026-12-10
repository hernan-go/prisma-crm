import { Download, Paperclip } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { learningId, maxLearningPdf } from '../../shared/learning';
import { protectTransition } from './updates';
import { statusOf, type Transport } from './learning-session';

const pdfRef = z.object({ pdfId: learningId, title: z.string() });
type Pdf = z.infer<typeof pdfRef>;
export type PdfAttachment = 'attached' | 'waiting' | 'full' | 'obsolete';
type Target = { activity: number; id: string };
type Transfer = { file: File; sha256?: string; session?: string; materialId?: string };
const pdfMime = 'application/pdf';
const chunkSize = 1024 * 1024;
function committedOffset(response: Response, size: number) {
  const range = /^bytes=0-(\d+)$/i.exec(response.headers.get('Range') ?? '');
  const offset = range ? Number(range[1]) + 1 : 0;
  if (!Number.isSafeInteger(offset) || offset >= size) throw Error('Invalid upload offset');
  return offset;
}
function sessionUrl(value: string) {
  const url = new URL(value);
  if (
    url.origin !== 'https://www.googleapis.com' ||
    url.pathname !== '/upload/drive/v3/files' ||
    url.username ||
    url.password ||
    !url.searchParams.has('upload_id')
  )
    throw Error('Invalid upload session');
  return url;
}
async function transfer(
  send: Transport,
  target: Target,
  pending: Transfer,
  signal: AbortSignal,
  allowed: () => boolean,
  status: (value: string) => void,
) {
  const check = () => {
    signal.throwIfAborted();
    if (!allowed()) throw Error('PDF authority pending');
  };
  const { file } = pending;
  pending.sha256 ??= Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
  const finish = async () => {
    check();
    status('Verificando PDF…');
    return pdfRef.parse(await send('classfinish', { ...target, materialId: pending.materialId }));
  };
  let offset = 0;
  const put = (body: Blob | undefined, range?: string) => {
    check();
    status(body ? 'Transfiriendo PDF…' : 'Consultando transferencia…');
    const headers: Record<string, string> = {};
    if (body) headers['Content-Type'] = pdfMime;
    if (range) headers['Content-Range'] = range;
    return fetch(sessionUrl(pending.session!), {
      method: 'PUT',
      body,
      headers,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal,
    });
  };
  if (pending.session) {
    // Check for a committed object first, including when the PUT response was lost.
    try {
      return await finish();
    } catch (e) {
      if (statusOf(e) !== 409) throw e;
    }
    const status = await put(undefined, 'bytes */' + file.size);
    if (status.ok) return finish();
    if (status.status === 308) {
      offset = committedOffset(status, file.size);
    } else if ([404, 410].includes(status.status)) pending.session = undefined;
    else throw Error('Unconfirmed upload');
  }
  if (!pending.session) {
    check();
    const result = pdfRef.extend({ session: z.string().optional() }).parse(
      await send('classupload', {
        ...target,
        filename: file.name,
        byteSize: file.size,
        sha256: pending.sha256,
      }),
    );
    if (!result.session) return pdfRef.parse(result);
    pending.session = result.session;
    pending.materialId = result.pdfId;
  }
  while (offset < file.size) {
    const end = Math.min(file.size, offset + chunkSize);
    const response = await put(
      file.slice(offset, end),
      offset || end < file.size ? 'bytes ' + offset + '-' + (end - 1) + '/' + file.size : undefined,
    );
    if (response.ok || response.status === 409) return finish();
    if (response.status === 308) {
      const next = committedOffset(response, file.size);
      if (next <= offset || next > end) throw Error('Unconfirmed upload offset');
      offset = next;
      continue;
    }
    if ([404, 410].includes(response.status)) pending.session = undefined;
    throw Error('Unconfirmed upload');
  }
  throw Error('Upload not confirmed');
}

export function LearningPdfPicker({
  target,
  send,
  disabled,
  checking,
  canOperate,
  add,
  contains,
  onPending,
  onBusy,
}: {
  target: Target;
  send: Transport;
  disabled: boolean;
  checking: boolean;
  canOperate: () => boolean;
  add: (material: Pdf) => PdfAttachment;
  contains: (id: string) => boolean;
  onPending: (active: boolean) => void;
  onBusy: (active: boolean) => void;
}) {
  const pending = useRef<Transfer>(undefined);
  const verified = useRef<Pdf>(undefined);
  const current = useRef<AbortController>(undefined);
  const [fileName, setFileName] = useState('');
  const [busy, wait] = useState(false);
  const [message, notice] = useState('');
  const [retry, setRetry] = useState(false);
  const [awaitingAccess, setAwaitingAccess] = useState(false);
  const [attached, setAttached] = useState<Pdf>();
  const permissions = useRef({ disabled, checking, canOperate, add });
  permissions.current = { disabled, checking, canOperate, add };
  const allowed = () =>
    !permissions.current.disabled &&
    !permissions.current.checking &&
    permissions.current.canOperate();
  useEffect(
    () => () => {
      current.current?.abort();
      pending.current = undefined;
      verified.current = undefined;
    },
    [],
  );

  function clear() {
    pending.current = undefined;
    verified.current = undefined;
    onPending(false);
    setRetry(false);
    setAwaitingAccess(false);
  }

  async function run() {
    const selected = pending.current;
    if (!selected || current.current) return;
    if (!allowed()) {
      notice(
        verified.current
          ? 'PDF verificado. La incorporación espera acceso confirmado.'
          : 'PDF seleccionado. Esperá a que se confirme el acceso para continuar.',
      );
      setAwaitingAccess(true);
      return;
    }
    setAwaitingAccess(false);
    setRetry(false);
    const controller = new AbortController();
    current.current = controller;
    wait(true);
    onBusy(true);
    notice(verified.current ? 'Incorporando al borrador…' : 'Preparando el PDF…');
    let release: (() => void) | undefined;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)]);
    try {
      release = await protectTransition('write');
      if (controller.signal.aborted) return;
      verified.current ??= await transfer(send, target, selected, signal, allowed, notice);
      if (controller.signal.aborted) {
        verified.current = undefined;
        return;
      }
      const result = allowed() ? permissions.current.add(verified.current) : 'waiting';
      if (result === 'attached') {
        setAttached(verified.current);
        clear();
        notice('');
      } else if (result === 'obsolete') {
        clear();
        notice('La clase cambió. Seleccioná el PDF en el borrador vigente.');
      } else {
        if (result === 'waiting') setAwaitingAccess(true);
        else setRetry(true);
        notice(
          result === 'full'
            ? 'PDF verificado. Quitá un material antes de incorporarlo.'
            : 'PDF verificado. La incorporación espera acceso confirmado.',
        );
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        const status = statusOf(e);
        if ([400, 401, 403, 422].includes(status)) {
          clear();
          notice('No se pudo adjuntar este PDF. Revisá el archivo y tu acceso.');
        } else if (!allowed()) {
          setAwaitingAccess(true);
          notice('PDF pendiente. La carga se reanudará cuando se confirme el acceso.');
        } else {
          setRetry(true);
          notice('No se confirmó la carga. Podés reintentar la misma transferencia.');
        }
      }
    } finally {
      release?.();
      current.current = undefined;
      if (!controller.signal.aborted) {
        wait(false);
        onBusy(false);
      }
    }
  }
  const inDraft = attached && contains(attached.pdfId);
  useEffect(() => {
    if (awaitingAccess && !busy && allowed()) void run();
  });
  return (
    <div className="learning-material learning-pdf-picker">
      <label className="learning-pdf-control">
        <Paperclip size={17} aria-hidden="true" />
        <span>Adjuntar PDF</span>
        <input
          type="file"
          accept="application/pdf,.pdf"
          aria-label="Adjuntar PDF (hasta 10 MiB)"
          disabled={busy || disabled || retry || awaitingAccess}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!file || pending.current) return;
            if (!/\.pdf$/i.test(file.name) || file.size < 8 || file.size > maxLearningPdf) {
              notice('Seleccioná un PDF de hasta 10 MiB.');
              return;
            }
            setAttached(undefined);
            setFileName(file.name);
            pending.current = { file };
            onPending(true);
            void run();
          }}
        />
      </label>
      {fileName && !attached && <p className="learning-pdf-name">{fileName}</p>}
      {(retry || awaitingAccess) && (
        <div className="learning-actions">
          {retry && (
            <button
              type="button"
              disabled={busy || disabled || checking}
              onClick={() => void run()}
            >
              Reintentar carga
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (current.current) return;
              clear();
              setFileName('');
              notice('Adjunto pendiente descartado.');
            }}
          >
            Descartar adjunto pendiente
          </button>
        </div>
      )}
      {(!attached || inDraft) && message && <p role="status">{message}</p>}
    </div>
  );
}

export function LearningPdfDownload({
  title,
  disabled = false,
  compact = false,
  label,
  download,
}: {
  title: string;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
  download: () => Promise<unknown>;
}) {
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy || disabled}
        className={label ? 'learning-preview-download' : undefined}
        aria-label={label ? label + ': ' + title : compact ? 'Descargar PDF ' + title : undefined}
        title={title}
        onClick={async () => {
          wait(true);
          fail(false);
          try {
            const blob = await download();
            if (!(blob instanceof Blob) || blob.type !== 'application/pdf')
              throw Error('Invalid download');
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download =
              title
                .replace(/[^\p{L}\p{N} ._-]/gu, '_')
                .trim()
                .replace(/\.pdf$/i, '') + '.pdf';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 30000);
          } catch {
            fail(true);
          } finally {
            wait(false);
          }
        }}
      >
        {label && <Download size={16} aria-hidden="true" />}
        {busy
          ? 'Descargando…'
          : label ||
            (compact ? (
              <>
                {title.replace(/\.pdf$/i, '')}
                <span className="learning-pdf-extension">{title.match(/\.pdf$/i)?.[0]}</span>
              </>
            ) : (
              'Descargar PDF · ' + title
            ))}
      </button>
      {failed && <p role="status">No se pudo descargar el PDF.</p>}
    </>
  );
}
