import regular from './assets/receipt-fonts/Poppins-Regular.ttf';
import medium from './assets/receipt-fonts/Poppins-Medium.ttf';
import semibold from './assets/receipt-fonts/Poppins-SemiBold.ttf';
import bold from './assets/receipt-fonts/Poppins-Bold.ttf';
import extrabold from './assets/receipt-fonts/Poppins-ExtraBold.ttf';
import { days, formatDate } from '../shared/domain';
import type { PaymentReceipt, ReceiptArtwork, ReceiptSnapshot } from '../shared/payment-receipts';
import { displayReceiptNumber, receiptMoney } from './receipt-presentation';

export const receiptStatus = { active: 'VIGENTE', void: 'ANULADO', replaced: 'SUSTITUIDO' };
export const receiptSize = { width: 148, height: 210 };
const width = 592;
const height = 840;
const margin = 21;
const body = width - margin * 2;
const end = width - margin;
const middle = width / 2;
const teal = '#075b5c';
const gray = '#595959';
const ink = '#171818';
const neutral = '#e5e5e5';
const fonts = { 400: regular, 500: medium, 600: semibold, 700: bold, 800: extrabold };
type Weight = keyof typeof fonts;
let fontLoad: Promise<unknown> | undefined;

function loadFonts() {
  fontLoad ??= Promise.all(
    Object.entries(fonts).map(async ([weight, url]) => {
      const face = await new FontFace('Poppins Receipt', 'url(' + JSON.stringify(url) + ')', {
        weight,
      }).load();
      document.fonts.add(face);
    }),
  ).catch((error: unknown) => {
    fontLoad = undefined;
    throw error;
  });
  return fontLoad;
}

function loadImage(source: string) {
  const image = new Image();
  image.src = source;
  return image.decode().then(() => image);
}

export interface ReceiptPage {
  canvas: HTMLCanvasElement;
  description: string;
}

export async function composeReceipt(
  snapshot: ReceiptSnapshot,
  receipt?: PaymentReceipt,
  artwork?: ReceiptArtwork,
  actor = receipt?.actorId,
): Promise<ReceiptPage[]> {
  if (snapshot.resources.profile === 'institutional' && !artwork)
    throw new Error('Recursos institucionales ausentes.');

  const images = artwork
    ? Promise.all(
        [artwork.logo, ...artwork.signatures.map((signature) => signature.image)].map(loadImage),
      )
    : Promise.resolve([]);
  const [, [logo, firstSignature, secondSignature]] = await Promise.all([loadFonts(), images]);
  const pages: ReceiptPage[] = [];
  let ctx: CanvasRenderingContext2D;
  let y = margin;
  let spoken: string[] = [];
  const number = receipt ? displayReceiptNumber(receipt.number) : 'Borrador';
  const status = receipt ? receiptStatus[receipt.status] : 'BORRADOR';
  const statusColor = receipt?.status === 'void' ? '#8e2424' : '#754412';
  const currency = (value: string | null) => receiptMoney(value).replace(/,00$/, '');

  function box(x: number, top: number, w: number, h: number, color: string, stroke?: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, top, w, h);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.strokeRect(x + 0.5, top + 0.5, w - 1, h - 1);
    }
  }

  function font(size: number, weight: Weight) {
    ctx.font = weight + ' ' + size + 'px "Poppins Receipt"';
  }

  function text(
    value: string,
    x: number,
    top: number,
    size: number,
    weight: Weight,
    color = ink,
    align: CanvasTextAlign = 'left',
  ) {
    if (!value) return;
    font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, top + size * 0.83);
    spoken.push(value);
  }

  function wrap(value: string, max: number, size: number, weight: Weight) {
    font(size, weight);
    const lines: string[] = [];
    for (const paragraph of value.split(/\r?\n/)) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const combined = line ? line + ' ' + word : word;
        if (ctx.measureText(combined).width <= max) {
          line = combined;
          continue;
        }
        if (line) lines.push(line);
        line = '';
        for (const character of word) {
          if (line && ctx.measureText(line + character).width > max) {
            lines.push(line);
            line = '';
          }
          line += character;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  function contained(image: HTMLImageElement, x: number, top: number, w: number, h: number) {
    const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    const imageWidth = image.naturalWidth * scale;
    const imageHeight = image.naturalHeight * scale;
    ctx.drawImage(
      image,
      x + (w - imageWidth) / 2,
      top + (h - imageHeight) / 2,
      imageWidth,
      imageHeight,
    );
  }

  function genericLogo(top: number) {
    ctx.fillStyle = '#a4a4a4';
    ctx.beginPath();
    ctx.arc(middle, top + 39, 37, 0, Math.PI * 2);
    ctx.fill();
  }

  function page() {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round((receiptSize.width * 300) / 25.4);
    canvas.height = Math.round((receiptSize.height * 300) / 25.4);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Vista del recibo no disponible en este navegador.');
    ctx = context;
    ctx.scale(canvas.width / width, canvas.height / height);
    const current = { canvas, description: '' };
    pages.push(current);
    spoken = [];
    box(0, 0, width, height, '#fff', '#202020');
    y = margin;
    if (pages.length > 1) {
      text('RECIBO DE PAGO · ' + number, margin, y, 14, 800);
      text(status, end, y, 12, 700, receipt?.status === 'active' ? teal : statusColor, 'right');
      y += 28;
    }
    return current;
  }

  let current = page();
  function finish() {
    if (pages.length > 1) text('Página ' + pages.length, end, height - 18, 9, 500, gray, 'right');
    current.description = spoken.join('. ');
  }
  function reserve(space: number) {
    if (y + space > height - 32) {
      finish();
      current = page();
      return true;
    }
    return false;
  }

  if (logo) contained(logo, middle - 112, y, 224, 76);
  else {
    genericLogo(y);
    text('LOGOTIPO', middle, y + 33, 12, 800, ink, 'center');
  }
  y += 87;
  text('RECIBO N°', margin + 4, y, 13, 600, gray);
  text(number, margin + 4, y + 16, number.length > 14 ? 11 : 14, 700);
  text('RECIBO DE PAGO', middle, y - 2, 19, 800, ink, 'center');
  text('COMPROBANTE ADMINISTRATIVO', middle, y + 17, 10, 400, ink, 'center');
  text('FECHA DE PAGO', end - 4, y, 13, 600, gray, 'right');
  text(
    formatDate(snapshot.paymentDate).replaceAll('/', '.'),
    end - 4,
    y + 16,
    14,
    700,
    ink,
    'right',
  );
  if (receipt?.status === 'active') text(status, end - 4, y + 30, 9, 700, teal, 'right');
  y += 38;
  if (receipt && receipt.status !== 'active') {
    box(margin, y, body, 16, '#fff3ed', statusColor);
    text(status, middle, y + 2, 11, 800, statusColor, 'center');
    y += 18;
  }

  const balance = snapshot.balance?.replace(/^-/, '') ?? null;
  const credit = snapshot.balance?.startsWith('-');
  const state =
    balance === null
      ? { label: 'Obligación sin definir', color: gray }
      : credit
        ? { label: 'Saldo a favor', color: teal }
        : /^0(?:\.0+)?$/.test(balance)
          ? { label: 'Pago total', color: '#176344' }
          : { label: 'Pago parcial', color: '#8a4b0d' };
  box(margin, y, body, 58, '#e7f4f2');
  text('IMPORTE ABONADO', margin + 5, y + 9, 11, 600, teal);
  const amount = currency(snapshot.amount);
  text(amount, middle, y + 10, amount.length > 14 ? 29 : 36, 800, teal, 'center');
  box(end - 123, y + 17, 118, 25, '#fff', state.color);
  text(state.label, end - 64, y + 23, 10.5, 700, state.color, 'center');
  y += 69;

  const period = new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(snapshot.period.year, snapshot.period.month - 1)),
  );
  text('RECIBIMOS DE', margin + 4, y, 11, 600, teal);
  text('PERÍODO ABONADO', end - 4, y, 11, 600, teal, 'right');
  text(
    period[0].toUpperCase() + period.slice(1) + ' ' + snapshot.period.year,
    end - 4,
    y + 17,
    14,
    700,
    gray,
    'right',
  );
  y += 15;
  for (const line of wrap(snapshot.personName, body - 162, 19, 700)) {
    reserve(24);
    text(line, margin + 4, y, 19, 700);
    y += 22;
  }
  text('ID: ' + snapshot.publicId, margin + 4, y, 11, 500, gray);
  y += 21;

  function activitiesTitle() {
    text('ACTIVIDADES DEL PERÍODO', middle, y, 14, 800, teal, 'center');
    y += 21;
  }
  reserve(57);
  activitiesTitle();
  const activityNameSize = 15;
  for (const activity of snapshot.activities) {
    const names = wrap(activity.name, body - 20, activityNameSize, 700);
    const schedules = wrap(
      activity.slots
        .map(
          (slot) => days[slot.day] + ' · ' + slot.start.slice(0, 5) + ' a ' + slot.end.slice(0, 5),
        )
        .join('    ·    '),
      body - 20,
      11,
      500,
    );
    const lines = [
      ...names.map((line) => ({
        line,
        size: activityNameSize,
        height: 19,
        weight: 700 as const,
        color: ink,
      })),
      ...schedules
        .filter(Boolean)
        .map((line) => ({ line, size: 11, height: 14, weight: 500 as const, color: gray })),
    ];
    const padding = 7;
    const gap = 4;
    const cardHeight = lines.reduce((sum, line) => sum + line.height, padding);
    if (reserve(Math.min(cardHeight + gap, height - 103))) activitiesTitle();
    // Paint a single background per card, with a continuation only for unusually long schedules.
    let first = 0;
    while (first < lines.length) {
      let last = first;
      let used = padding;
      while (last < lines.length && y + used + lines[last].height <= height - 32) {
        used += lines[last].height;
        last++;
      }
      box(margin, y, body, used, neutral);
      box(margin, y, 5, used, teal);
      let top = y + 4;
      for (const line of lines.slice(first, last)) {
        text(line.line, margin + 10, top, line.size, line.weight, line.color);
        top += line.height;
      }
      y += used + gap;
      first = last;
      if (first < lines.length) {
        finish();
        current = page();
        activitiesTitle();
        text(activity.name.slice(0, 55) + ' · continuación', margin + 10, y, 10, 600, teal);
        y += 15;
      }
    }
  }
  reserve(24);
  text(
    snapshot.activities.length
      ? 'Actividades de la cuenta del período, sin asignación de importes.'
      : 'Sin actividades registradas.',
    margin + 4,
    y,
    9,
    400,
    gray,
  );
  y += 15;

  reserve(snapshot.observation ? 72 : 194);
  const method =
    snapshot.method === 'cash'
      ? 'Efectivo'
      : snapshot.method === 'transfer'
        ? 'Transferencia'
        : snapshot.method;
  const recipient =
    snapshot.recipient === 'jesica'
      ? 'Jésica'
      : snapshot.recipient === 'hernan'
        ? 'Hernán'
        : snapshot.recipient;
  const summary = [
    ['MEDIO DE PAGO', method],
    [credit ? 'SALDO A FAVOR' : 'SALDO PENDIENTE', currency(balance)],
    ['IMPORTE DEL PERÍODO', currency(snapshot.obligation)],
  ];
  const cardWidth = (body - 40) / 3;
  summary.forEach(([label, value], index) => {
    const x = margin + index * (cardWidth + 20);
    box(x, y, cardWidth, 45, '#fff', '#7e7e7e');
    const alignment = index === 0 ? 'left' : index === 1 ? 'center' : 'right';
    const anchor = index === 0 ? x + 6 : index === 1 ? x + cardWidth / 2 : x + cardWidth - 6;
    text(label, anchor, y + 6, 10, 600, teal, alignment);
    text(
      value,
      anchor,
      y + 18,
      index === 0 ? 12 : value.length > 14 ? 15 : 21,
      700,
      index === 0 ? ink : teal,
      alignment,
    );
  });
  y += 50;
  text('Receptor del pago: ' + recipient, margin + 4, y, 10, 500, gray);
  text(
    'Total abonado acumulado: ' + currency(snapshot.accumulated),
    end - 4,
    y,
    10,
    500,
    gray,
    'right',
  );
  y += 18;

  if (snapshot.observation) {
    reserve(30);
    text('OBSERVACIÓN PÚBLICA', margin + 4, y, 10, 600, teal);
    y += 15;
    for (const line of wrap(snapshot.observation, body - 8, 11, 400)) {
      if (reserve(30)) {
        text('OBSERVACIÓN PÚBLICA · CONTINUACIÓN', margin + 4, y, 10, 600, teal);
        y += 15;
      }
      text(line, margin + 4, y, 11, 400);
      y += 15;
    }
    y += 6;
  }
  reserve(124);
  y = Math.max(y, height - (artwork ? 173 : 153));
  box(margin, y, body, 20, neutral);
  text(
    'Emitido por: ' +
      (actor === 'shared-admin'
        ? 'Administración compartida'
        : actor
          ? 'Administración individual'
          : 'Pendiente de emisión'),
    middle,
    y + 4,
    11,
    700,
    ink,
    'center',
  );
  y += 27;
  if (artwork) {
    const positions = [margin + 65, end - 65];
    for (const [index, signature] of artwork.signatures.entries()) {
      const signatureImage = index === 0 ? firstSignature : secondSignature;
      const center = positions[index];
      const width = index === 0 ? 132 : 150;
      const height = index === 0 ? 87 : 99;
      contained(signatureImage, center - width / 2, y - 3, width, height);
      spoken.push(signature.name, signature.role);
    }
    let top = y + 10;
    for (const [index, field] of [artwork.name, artwork.tagline, ...artwork.address].entries()) {
      for (const line of wrap(field, 244, index < 2 ? 13 : 10, 600)) {
        text(line, middle, top, index < 2 ? 13 : 10, 600, ink, 'center');
        top += index < 2 ? 15 : 12;
      }
    }
  } else {
    text('COMPROBANTE ADMINISTRATIVO', middle, y + 22, 13, 600, ink, 'center');
    text('Presentación genérica · sin firmas', middle, y + 43, 10, 400, gray, 'center');
  }
  text(
    'Comprobante interno | No reemplaza una factura fiscal',
    middle,
    height - 27,
    9,
    500,
    ink,
    'center',
  );
  finish();
  return pages;
}
