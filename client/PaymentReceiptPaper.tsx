import { useEffect, useState } from 'react';
import type { ReceiptArtwork, ReceiptSnapshot, PaymentReceipt } from '../shared/payment-receipts';
import { composeReceipt, type ReceiptPage } from './receipt-layout';
import { receiptPdf } from './receipt-pdf';
import { receiptPng } from './receipt-png';
import { printReceiptSheets } from './receipt-print';
import { displayReceiptNumber } from './receipt-presentation';
import './payment-receipts.css';

export function PaymentReceiptPaper({
  snapshot,
  receipt,
  artwork,
  actor,
  observation,
}: {
  snapshot: ReceiptSnapshot;
  receipt?: PaymentReceipt;
  artwork?: ReceiptArtwork;
  actor?: string;
  observation?: string;
}) {
  const [output, setOutput] = useState<{ pages: ReceiptPage[]; images: string[] }>();
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [showPng, setShowPng] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setOutput(undefined);
    setError(false);
    void composeReceipt(
      observation === undefined ? snapshot : { ...snapshot, observation },
      receipt,
      artwork,
      actor,
    )
      .then(
        (pages) => {
          if (!cancelled)
            setOutput({ pages, images: pages.map(({ canvas }) => canvas.toDataURL()) });
        },
        () => {
          if (!cancelled) setError(true);
        },
      )
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot, receipt, artwork, actor, observation]);

  if (error)
    return (
      <p role="alert">Vista del documento no disponible. No se pudieron cargar sus recursos.</p>
    );
  if (!output) return <p role="status">Preparando el recibo…</p>;

  const name = receipt && 'recibo-' + displayReceiptNumber(receipt.number);
  function download(blob: Blob, file: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function print() {
    if (!output || !name || printing) return;
    setPrinting(true);
    setPrintError(false);
    try {
      await printReceiptSheets(output.images, name);
    } catch {
      setPrintError(true);
    } finally {
      setPrinting(false);
    }
  }

  return (
    <article className="receipt-paper" aria-label="Comprobante administrativo de pago">
      <div className="receipt-output-actions">
        <button type="button" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
          {zoom ? 'Ajustar al espacio' : 'Ampliar recibo'}
        </button>
        {name && (
          <>
            <button type="button" onClick={() => download(receiptPdf(output.pages), name + '.pdf')}>
              Descargar PDF
            </button>
            {output.images.length === 1 ? (
              <button
                type="button"
                onClick={() => download(receiptPng(output.images[0]), name + '.png')}
              >
                Descargar PNG
              </button>
            ) : (
              <button type="button" aria-expanded={showPng} onClick={() => setShowPng(!showPng)}>
                Descargar PNG
              </button>
            )}
            <button type="button" disabled={printing} onClick={() => void print()}>
              Imprimir
            </button>
          </>
        )}
      </div>
      {name && showPng && (
        <ul className="receipt-output-actions">
          {output.images.map((source, index) => (
            <li key={index}>
              <button
                type="button"
                onClick={() =>
                  download(receiptPng(source), name + '-pagina-' + (index + 1) + '.png')
                }
              >
                PNG · Página {index + 1}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={zoom ? 'receipt-sheets receipt-sheets-zoom' : 'receipt-sheets'}>
        {output.images.map((source, index) => (
          <img
            key={index}
            src={source}
            width={148}
            height={210}
            alt={output.pages[index].description}
          />
        ))}
      </div>
      {printError && <p role="alert">No se pudo preparar la impresión. Podés descargar el PDF.</p>}
    </article>
  );
}
