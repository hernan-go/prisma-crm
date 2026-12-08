import { describe, expect, it } from 'vitest';
import { learningContent } from '../shared/learning';

const base = { format: 1, title: 'Taller', description: '', blocks: [] };
const id = 'f36ccdee-aa3f-4a14-9191-2a26589d3ffa';
const pdf = { title: 'Material PDF', pdfId: id };
const external = { title: 'Lectura externa', url: 'https://example.org/material' };

describe('learning material references', () => {
  it('preserves legacy links and combines them with private PDF references', () => {
    expect(learningContent.parse({ ...base, materials: [external, pdf] }).materials).toEqual([
      external,
      pdf,
    ]);
  });
  it('rejects duplicate PDF references after normalizing their IDs', () => {
    expect(
      learningContent.safeParse({ ...base, materials: [pdf, { ...pdf, pdfId: id.toUpperCase() }] })
        .success,
    ).toBe(false);
  });
  it('rejects a reference that mixes an external URL with an institutional ID', () => {
    expect(
      learningContent.safeParse({ ...base, materials: [{ ...pdf, url: external.url }] }).success,
    ).toBe(false);
  });
  it('requires an HTTPS link or a valid institutional ID', () => {
    for (const item of [
      { ...external, url: 'http://example.org' },
      { ...pdf, pdfId: 'drive-id' },
    ]) {
      expect(learningContent.safeParse({ ...base, materials: [item] }).success).toBe(false);
    }
  });
});
