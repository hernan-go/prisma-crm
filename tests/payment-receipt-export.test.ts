import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
  genericReceiptResources,
  receiptResourcePresentation,
  resourcesForNewReceipt,
} from '../server/receipt-resources';
import { receiptPdf } from '../client/receipt-pdf';
import { receiptPng } from '../client/receipt-png';

const temporary: string[] = [];
const hash = (bytes: string) => createHash('sha256').update(bytes).digest('hex');

afterEach(() => {
  vi.unstubAllEnvs();
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

it('resolves the exact institutional version and detects missing and changed assets', () => {
  const root = mkdtempSync(join(tmpdir(), 'receipt-artwork-'));
  temporary.push(root);
  const version = 'institutional-test-v1';
  const directory = join(root, version);
  mkdirSync(directory);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="1"/>';
  const manifest = JSON.stringify({
    profile: 'institutional',
    version,
    name: 'Entidad de prueba',
    tagline: '',
    address: [],
    signatures: [
      { name: 'Firma de prueba A', role: 'Cargo A' },
      { name: 'Firma de prueba B', role: 'Cargo B' },
    ],
    files: { logo: hash(svg), firstSignature: hash(svg), secondSignature: hash(svg) },
  });
  writeFileSync(join(directory, 'manifest.json'), manifest);
  writeFileSync(join(directory, 'logo_prisma.svg'), svg);
  writeFileSync(join(directory, 'firma_hernan.svg'), svg);
  const reference = { profile: 'institutional', version, manifestHash: hash(manifest) };
  expect(receiptResourcePresentation(reference, true, root)).toEqual({
    reproduction: { available: false, reason: 'missing' },
  });
  writeFileSync(join(directory, 'firma_jesica.svg'), svg);
  expect(receiptResourcePresentation(reference, true, root)).toMatchObject({
    reproduction: { available: true },
    artwork: {
      name: 'Entidad de prueba',
      logo: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
    },
  });
  expect(receiptResourcePresentation(reference, false, root)).toEqual({
    reproduction: { available: true },
  });
  expect(
    receiptResourcePresentation({ ...reference, manifestHash: '0'.repeat(64) }, true, root),
  ).toEqual({ reproduction: { available: false, reason: 'corrupt' } });
  writeFileSync(join(directory, 'firma_jesica.svg'), svg + ' ');
  expect(receiptResourcePresentation(reference, true, root)).toEqual({
    reproduction: { available: false, reason: 'corrupt' },
  });
  expect(receiptResourcePresentation(genericReceiptResources, true, root)).toEqual({
    reproduction: { available: true },
  });
});

it('pins only an explicitly configured institutional resource descriptor', () => {
  vi.stubEnv('RECEIPT_ACTIVE_RESOURCE_VERSION', '');
  expect(resourcesForNewReceipt()).toEqual(genericReceiptResources);
  vi.stubEnv('RECEIPT_ACTIVE_RESOURCE_VERSION', 'institutional-test-v2');
  vi.stubEnv('RECEIPT_ACTIVE_RESOURCE_SHA256', 'f'.repeat(64));
  expect(resourcesForNewReceipt()).toEqual({
    profile: 'institutional',
    version: 'institutional-test-v2',
    manifestHash: 'f'.repeat(64),
  });
  vi.stubEnv('RECEIPT_ACTIVE_RESOURCE_VERSION', '../../private');
  expect(resourcesForNewReceipt).toThrow('Invalid active receipt resource descriptor');
});

it('writes an A5 PDF page for each composed sheet, with byte-accurate PDF offsets', async () => {
  const page = {
    canvas: {
      width: 1748,
      height: 2480,
      toDataURL: () => 'data:image/jpeg;base64,/9j/2Q==',
    } as HTMLCanvasElement,
    description: '',
  };
  const pdf = await receiptPdf([page, page]).arrayBuffer();
  const bytes = Buffer.from(pdf).toString('latin1');
  expect(bytes).toContain('/Count 2 /Kids [3 0 R 6 0 R]');
  expect(bytes.match(/\/MediaBox \[0 0 419\.52756 595\.27559\]/g)).toHaveLength(2);
  const xref = Number(bytes.match(/startxref\n(\d+)/)?.[1]);
  expect(bytes.slice(xref, xref + 4)).toBe('xref');
  const entries = bytes.slice(xref).split('\n').slice(3, 11);
  entries.forEach((line, index) => {
    const offset = Number(line.slice(0, 10));
    expect(bytes.slice(offset, offset + 8)).toBe(index + 1 + ' 0 obj\n');
  });
});

it('writes 300 dpi physical dimensions into a PNG without changing the image data', async () => {
  const source =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOlfnbcAAAAASUVORK5CYII=';
  const png = Buffer.from(await receiptPng(source).arrayBuffer());
  expect(png.toString('ascii', 37, 41)).toBe('pHYs');
  expect(png.readUInt32BE(41)).toBe(11811);
  expect(png.readUInt32BE(45)).toBe(11811);
  expect(png[49]).toBe(1);
  expect(png.subarray(54)).toEqual(Buffer.from(source.split(',')[1], 'base64').subarray(33));
});
