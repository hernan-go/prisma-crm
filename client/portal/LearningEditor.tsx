import { useEffect, useRef, useState } from 'react';
import { Editor } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import Text from '@tiptap/extension-text';
import Paragraph from '@tiptap/extension-paragraph';
import Heading from '@tiptap/extension-heading';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import { BulletList, OrderedList, ListItem } from '@tiptap/extension-list';
import { UndoRedo } from '@tiptap/extensions';
import { learningUrl, type LearningContent } from '../../shared/learning';
import { fromEditor, toEditor } from './learning-editor';

function incompatibleStructure(element: Element) {
  const parent = element.parentElement?.tagName;
  const tag = element.tagName;
  if (tag === 'LI') return parent !== 'UL' && parent !== 'OL';
  if (parent === 'UL' || parent === 'OL') return true;
  if (tag === 'UL' || tag === 'OL') {
    return (
      !!parent ||
      Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim(),
      )
    );
  }
  if (['P', 'H1', 'H2', 'H3'].includes(tag)) {
    if (!parent) return false;
    if (tag !== 'P' || parent !== 'LI') return true;
    return Array.from(element.parentElement!.childNodes).some(
      (node) =>
        node !== element && (node.nodeType === Node.ELEMENT_NODE || !!node.textContent?.trim()),
    );
  }
  return false;
}
type Blocks = LearningContent['blocks'];
export default function LearningEditor({
  initial,
  change,
}: {
  initial: Blocks;
  change: (blocks: Blocks) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const seed = useRef(initial);
  const update = useRef(change);
  update.current = change;
  const [editor, setEditor] = useState<Editor>();
  const [message, notice] = useState('');
  const [plain, setPlain] = useState<string>();
  useEffect(() => {
    if (!host.current) return;
    const instance: Editor = new Editor({
      element: host.current,
      content: toEditor(seed.current.length ? seed.current : [{ type: 'paragraph', content: [] }]),
      extensions: [
        Document,
        Text,
        Paragraph,
        Heading.configure({ levels: [1, 2, 3] }),
        Bold,
        Italic,
        Underline,
        ListItem.extend({ content: 'paragraph' }),
        BulletList,
        OrderedList,
        UndoRedo,
        Link.configure({
          openOnClick: false,
          autolink: false,
          linkOnPaste: false,
          isAllowedUri: (url) => learningUrl.safeParse(url).success,
        }),
      ],
      editorProps: {
        attributes: {
          role: 'textbox',
          'aria-label': 'Contenido de la clase',
          'aria-multiline': 'true',
        },
        handleDrop: () => true,
        handlePaste: (_view, event) => {
          const html = event.clipboardData?.getData('text/html');
          if (!html && !event.clipboardData?.files.length) return false;
          const tpl = document.createElement('template');
          tpl.innerHTML = html ?? '';
          const invalid = Array.from(tpl.content.querySelectorAll('*')).some(
            (el) =>
              ![
                'P',
                'H1',
                'H2',
                'H3',
                'B',
                'STRONG',
                'I',
                'EM',
                'U',
                'A',
                'OL',
                'UL',
                'LI',
              ].includes(el.tagName) ||
              Array.from(el.attributes).some(
                (attr) => !(el.tagName === 'A' && attr.name === 'href'),
              ) ||
              (el.tagName === 'A' && !learningUrl.safeParse(el.getAttribute('href')).success) ||
              incompatibleStructure(el),
          );
          if (!invalid && !event.clipboardData?.files.length) {
            // Keep the list boundary even when pasting a single item into a paragraph.
            if (html && tpl.content.querySelector('ul,ol') && instance.commands.insertContent(html))
              return true;
            if (!tpl.content.querySelector('ul,ol')) return false;
          }
          notice('El pegado contiene formato incompatible. Podés insertar solo el texto.');
          const clipboardText = event.clipboardData?.getData('text/plain');
          tpl.content.querySelectorAll('script,style,template').forEach((node) => node.remove());
          tpl.content
            .querySelectorAll('p,li,h1,h2,h3,br,div,tr')
            .forEach((node) => node.after('\n'));
          setPlain(clipboardText || tpl.content.textContent?.trimEnd() || '');
          return true;
        },
      },
      onUpdate: ({ editor: e }) => update.current(fromEditor(e.getJSON())),
    });
    setEditor(instance);
    return () => instance.destroy();
  }, []);
  const chain = () => editor?.chain().focus();
  return (
    <section aria-label="Editor visual">
      <div className="learning-tools" role="group" aria-label="Formato">
        {(
          [
            ['Párrafo', () => chain()?.setParagraph().run()],
            ...[1, 2, 3].map(
              (level) =>
                [
                  'H' + level,
                  () =>
                    chain()
                      ?.setHeading({ level: level as 1 | 2 | 3 })
                      .run(),
                ] as const,
            ),
            ['Negrita', () => chain()?.toggleBold().run()],
            ['Cursiva', () => chain()?.toggleItalic().run()],
            ['Subrayado', () => chain()?.toggleUnderline().run()],
            ['Viñetas', () => chain()?.toggleBulletList().run()],
            ['Numeración', () => chain()?.toggleOrderedList().run()],
            [
              'Enlace',
              () => {
                const href = window.prompt('Enlace HTTPS para el texto seleccionado');
                if (href === null) return;
                if (learningUrl.safeParse(href).success) chain()?.setLink({ href }).run();
                else notice('Ingresá una dirección HTTPS válida.');
              },
            ],
            ['Quitar enlace', () => chain()?.unsetLink().run()],
            ['Deshacer', () => chain()?.undo().run()],
            ['Rehacer', () => chain()?.redo().run()],
          ] as const
        ).map(([label, run]) => (
          <button key={label} type="button" onClick={() => run()}>
            {label}
          </button>
        ))}
      </div>
      <div ref={host} />
      {message && <p role="status">{message}</p>}
      {plain !== undefined && (
        <button
          onClick={() => {
            editor?.chain().focus().insertContent({ type: 'text', text: plain }).run();
            setPlain(undefined);
            notice('');
          }}
          disabled={!plain}
        >
          Pegar texto sin formato
        </button>
      )}
    </section>
  );
}
