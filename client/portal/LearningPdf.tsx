import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { learningId, maxLearningPdf } from '../../shared/learning';
import { protectTransition } from './updates';
import { statusOf, type Transport } from './learning-session';

const pdfRef = z.object({ pdfId: learningId, title: z.string() });
type Pdf = z.infer<typeof pdfRef>;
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
async function transfer(send: Transport, target: Target, pending: Transfer, signal: AbortSignal) {
  const { file } = pending;
  pending.sha256 ??= Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
  const finish = () =>
    send('classfinish', { ...target, materialId: pending.materialId }).then((result) =>
      pdfRef.parse(result),
    );
  let offset = 0;
  const put = (body: Blob | undefined, range?: string) => {
    signal.throwIfAborted();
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
      if (!offset) pending.session = undefined;
    } else if ([404, 410].includes(status.status)) pending.session = undefined;
    else throw Error('Unconfirmed upload');
  }
  if (!pending.session) {
    signal.throwIfAborted();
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
  add,
  onBusy,
}: {
  target: Target;
  send: Transport;
  disabled: boolean;
  add: (material: Pdf) => void;
  onBusy: (active: boolean) => void;
}) {
  const pending = useRef<Transfer>(undefined);
  const current = useRef<AbortController>(undefined);
  const [busy, wait] = useState(false);
  const [message, notice] = useState('');
  const [retry, setRetry] = useState(false);
  useEffect(() => () => current.current?.abort(), []);
  async function run() {
    if (!pending.current || disabled || current.current) return;
    const controller = new AbortController();
    current.current = controller;
    wait(true);
    onBusy(true);
    notice('Subiendo PDF…');
    let release: (() => void) | undefined;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)]);
    try {
      release = await protectTransition('write');
      const pdf = await transfer(send, target, pending.current, signal);
      if (controller.signal.aborted) return;
      add(pdf);
      pending.current = undefined;
      setRetry(false);
      notice('PDF verificado. El material se incluye al guardar la clase.');
    } catch (e) {
      if (!controller.signal.aborted) {
        const status = statusOf(e);
        if ([400, 401, 403, 422].includes(status)) {
          pending.current = undefined;
          setRetry(false);
          notice('No se pudo adjuntar este PDF. Revisá el archivo y tu acceso.');
        } else {
          setRetry(true);
          notice('La carga sigue sin confirmar. Podés recuperarla con el mismo archivo.');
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
  return (
    <div className="learning-material">
      <label>
        Seleccionar PDF (hasta 10 MiB)
        <input
          type="file"
          accept="application/pdf,.pdf"
          disabled={busy || disabled}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!file) return;
            if (!/\.pdf$/i.test(file.name) || file.size < 8 || file.size > maxLearningPdf) {
              notice('Seleccioná un PDF de hasta 10 MiB.');
              return;
            }
            pending.current = { file };
            setRetry(false);
            void run();
          }}
        />
      </label>
      {retry && (
        <button type="button" disabled={busy || disabled} onClick={() => void run()}>
          Recuperar carga del PDF
        </button>
      )}
      <p role="status">{message}</p>
    </div>
  );
}

export function LearningPdfDownload({
  title,
  download,
}: {
  title: string;
  download: () => Promise<unknown>;
}) {
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy}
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
        {busy ? 'Descargando…' : 'Descargar PDF · ' + title}
      </button>
      {failed && <p role="status">No se pudo descargar el PDF.</p>}
    </>
  );
}
