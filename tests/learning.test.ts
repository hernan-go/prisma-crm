import { describe, expect, it } from 'vitest';
import { learningContent, learningRequest, learningUrl } from '../shared/learning';

export const sampleContent = {
  format: 1 as const,
  title: 'Synthetic class',
  description: '',
  blocks: [{ type: 'paragraph' as const, content: [{ text: 'Hello', marks: ['bold' as const] }] }],
  materials: [{ title: 'External material', url: 'https://example.org/material' }],
};
describe('learning content boundary', () => {
  it('accepts formatting, headings, lists and external references', () => {
    expect(
      learningContent.safeParse({
        ...sampleContent,
        blocks: [
          ...sampleContent.blocks,
          {
            type: 'heading',
            level: 2,
            content: [
              { text: 'Heading', marks: ['italic', 'underline'], href: 'https://example.org/' },
            ],
          },
          { type: 'orderedList', items: [[{ text: 'Item' }]] },
          { type: 'bulletList', items: [[{ text: 'Item' }]] },
        ],
      }).success,
    ).toBe(true);
  });
  it.each([
    'javascript:alert(1)',
    'http://example.org',
    '//example.org',
    'https://user:pass@example.org',
    'https://example.org\\evil',
    ' https://example.org',
    'https://example.org\n',
  ])('rejects unsafe URL %s', (url) => expect(learningUrl.safeParse(url).success).toBe(false));
  it('rejects HTML nodes, attributes, recursion and excess size', () => {
    for (const blocks of [
      [{ type: 'html', html: '<script>alert(1)</script>' }],
      [{ type: 'paragraph', style: 'color:red', content: [] }],
      [{ type: 'bulletList', items: [[{ type: 'bulletList', items: [] }]] }],
      Array.from({ length: 501 }, () => sampleContent.blocks[0]),
      [{ type: 'paragraph', content: [{ text: 'x'.repeat(20001) }] }],
    ])
      expect(learningContent.safeParse({ ...sampleContent, blocks }).success).toBe(false);
    expect(
      learningContent.safeParse({
        ...sampleContent,
        blocks: Array.from({ length: 20 }, () => ({
          type: 'paragraph',
          content: [{ text: 'x'.repeat(20000) }],
        })),
      }).success,
    ).toBe(false);
  });
  it('requires operation identity and expected revisions', () => {
    expect(
      learningRequest.safeParse({ activity: 1, mutation: { kind: 'save', content: sampleContent } })
        .success,
    ).toBe(false);
  });
});
