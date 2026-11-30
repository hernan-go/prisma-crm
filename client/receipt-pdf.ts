import { receiptSize, type ReceiptPage } from './receipt-layout';

export function receiptPdf(pages: ReceiptPage[]): Blob {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const offsets = [0];
  let length = 0;
  function write(data: string | Uint8Array<ArrayBuffer>) {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    parts.push(bytes);
    length += bytes.byteLength;
  }
  function object(data: string | Uint8Array<ArrayBuffer>, dictionary?: string) {
    const id = offsets.length;
    offsets.push(length);
    write(id + ' 0 obj\n');
    if (dictionary !== undefined)
      write('<< ' + dictionary + ' /Length ' + data.length + ' >>\nstream\n');
    write(data);
    if (dictionary !== undefined) write('\nendstream');
    write('\nendobj\n');
  }

  const width = ((receiptSize.width * 72) / 25.4).toFixed(5);
  const height = ((receiptSize.height * 72) / 25.4).toFixed(5);
  write('%PDF-1.4\n');
  object('<< /Type /Catalog /Pages 2 0 R >>');
  const kids = pages.map((_, index) => 3 + index * 3 + ' 0 R').join(' ');
  object('<< /Type /Pages /Count ' + pages.length + ' /Kids [' + kids + '] >>');
  for (const { canvas } of pages) {
    const id = offsets.length;
    object(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        width +
        ' ' +
        height +
        '] /Resources << /XObject << /Receipt ' +
        (id + 2) +
        ' 0 R >> >> /Contents ' +
        (id + 1) +
        ' 0 R >>',
    );
    object('q\n' + width + ' 0 0 ' + height + ' 0 0 cm\n/Receipt Do\nQ\n', '');
    const jpeg = canvas.toDataURL('image/jpeg', 0.98).split(',')[1];
    object(
      Uint8Array.from(atob(jpeg), (character) => character.charCodeAt(0)),
      '/Type /XObject /Subtype /Image /Width ' +
        canvas.width +
        ' /Height ' +
        canvas.height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',
    );
  }
  const crossReference = length;
  write('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) write(String(offset).padStart(10, '0') + ' 00000 n \n');
  write(
    'trailer\n<< /Size ' +
      offsets.length +
      ' /Root 1 0 R >>\nstartxref\n' +
      crossReference +
      '\n%%EOF\n',
  );
  return new Blob(parts, { type: 'application/pdf' });
}
