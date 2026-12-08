import { z } from 'zod';

const text = z.string().max(20000);
export const learningUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    if (
      !/^https:\/\//.test(value) ||
      /[\s\\]/.test(value) ||
      [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
    )
      return false;
    try {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !!url.hostname &&
        url.hostname.includes('.')
      );
    } catch {
      return false;
    }
  }, 'Se requiere una URL HTTPS absoluta y sin credenciales.');
const inline = z.strictObject({
  text,
  marks: z
    .array(z.enum(['bold', 'italic', 'underline']))
    .max(3)
    .default([]),
  href: learningUrl.optional(),
});
const paragraph = z.strictObject({
  type: z.literal('paragraph'),
  content: z.array(inline).max(200),
});
const heading = z.strictObject({
  type: z.literal('heading'),
  level: z.number().int().min(1).max(3),
  content: z.array(inline).max(200),
});
const list = z.strictObject({
  type: z.enum(['orderedList', 'bulletList']),
  items: z.array(z.array(inline).max(200)).min(1).max(200),
});
export const learningId = z.uuid().transform((value) => value.toLowerCase());
export const maxLearningPdf = 10 * 1024 * 1024;
export const learningMaterial = z.union([
  z.strictObject({ title: z.string().trim().min(1).max(240), url: learningUrl }),
  z.strictObject({ title: z.string().trim().min(1).max(240), pdfId: learningId }),
]);
export const learningContent = z
  .strictObject({
    format: z.literal(1),
    title: z.string().trim().min(1).max(240),
    description: z.string().max(4000),
    blocks: z.array(z.union([paragraph, heading, list])).max(500),
    materials: z.array(learningMaterial).max(50),
  })
  .superRefine((value, ctx) => {
    const pdfs = value.materials.flatMap((m) => ('pdfId' in m ? [m.pdfId] : []));
    if (new Set(pdfs).size !== pdfs.length)
      ctx.addIssue({ code: 'custom', message: 'El PDF ya está agregado.' });
    const nodes = value.blocks.reduce(
      (n, block) =>
        n +
        1 +
        ('items' in block
          ? block.items.reduce((m, item) => m + 1 + item.length, 0)
          : block.content.length),
      0,
    );
    if (nodes > 4000 || new TextEncoder().encode(JSON.stringify(value)).length > 262144)
      ctx.addIssue({ code: 'custom', message: 'Contenido demasiado grande.' });
  });
export type LearningContent = z.infer<typeof learningContent>;
const target = { id: learningId, expectedRevision: z.number().int().positive() };
export const learningMutation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('create'), content: learningContent }),
  z.strictObject({ kind: z.literal('save'), ...target, content: learningContent }),
  z.strictObject({
    kind: z.enum(['checkpoint', 'publish', 'withdraw', 'delete', 'block', 'unblock']),
    ...target,
  }),
  z.strictObject({
    kind: z.literal('restore'),
    ...target,
    version: z.number().int().positive().optional(),
  }),
]);
export const learningRequest = z.strictObject({
  operation: learningId,
  activity: z.number().int().positive(),
  mutation: learningMutation,
});
export const learningBatch = z
  .strictObject({
    operation: learningId,
    items: z
      .array(
        z.strictObject({
          activity: z.number().int().positive(),
          ...target,
          version: z.number().int().positive().optional(),
        }),
      )
      .min(1)
      .max(20),
  })
  .refine(
    (value) => new Set(value.items.map((item) => item.id)).size === value.items.length,
    'Clase repetida.',
  );
