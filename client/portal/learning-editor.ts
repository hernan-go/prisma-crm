import type { JSONContent } from '@tiptap/core';
import { learningUrl, type LearningContent } from '../../shared/learning';

type Blocks = LearningContent['blocks'];
type Inline = Extract<Blocks[number], { type: 'paragraph' }>['content'];
function textNodes(parts: Inline): JSONContent[] {
  return parts
    .filter((part) => part.text.length)
    .map((part) => ({
      type: 'text',
      text: part.text,
      marks: [...new Set(part.marks)]
        .map((type) => ({ type }) as NonNullable<JSONContent['marks']>[number])
        .concat(part.href ? [{ type: 'link', attrs: { href: part.href } }] : []),
    }));
}
export function toEditor(blocks: Blocks): JSONContent {
  return {
    type: 'doc',
    content: blocks.map((block) =>
      'items' in block
        ? {
            type: block.type,
            content: block.items.map((item) => ({
              type: 'listItem',
              content: [{ type: 'paragraph', content: textNodes(item) }],
            })),
          }
        : {
            type: block.type,
            ...(block.type === 'heading' ? { attrs: { level: block.level } } : {}),
            content: textNodes(block.content),
          },
    ),
  };
}
function parts(node: JSONContent): Inline {
  const result: Inline = [];
  for (const child of node.content ?? []) {
    if (child.type !== 'text' || typeof child.text !== 'string') throw Error('Texto incompatible.');
    const marks: Inline[number]['marks'] = [];
    let href: string | undefined;
    for (const mark of child.marks ?? []) {
      if (mark.type === 'link') href = learningUrl.parse(mark.attrs?.href);
      else if (mark.type === 'bold' || mark.type === 'italic' || mark.type === 'underline')
        marks.push(mark.type);
      else throw Error('Formato incompatible.');
    }
    for (let i = 0; i < child.text.length; i += 20000)
      result.push({ text: child.text.slice(i, i + 20000), marks, ...(href ? { href } : {}) });
  }
  return result;
}
export function fromEditor(doc: JSONContent): Blocks {
  if (doc.type !== 'doc') throw Error('Documento incompatible.');
  return (doc.content ?? []).map((node) => {
    if (node.type === 'paragraph') return { type: node.type, content: parts(node) };
    if (node.type === 'heading' && [1, 2, 3].includes(node.attrs?.level))
      return { type: node.type, level: Number(node.attrs?.level), content: parts(node) };
    if (node.type === 'orderedList' || node.type === 'bulletList')
      return {
        type: node.type,
        items: (node.content ?? []).map((item) => {
          if (
            item.type !== 'listItem' ||
            item.content?.length !== 1 ||
            item.content[0].type !== 'paragraph'
          )
            throw Error('Solo se admiten listas planas.');
          return parts(item.content[0]);
        }),
      };
    throw Error('Bloque incompatible.');
  });
}
