import { useEffect, useRef, useState } from 'react';
import {
  Bold as BoldIcon,
  Italic as ItalicIcon,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  Link2,
  Unlink2,
  Undo2,
  Redo2,
} from 'lucide-react';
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
  const [, refresh] = useState(0);
  const linkDialog = useRef<HTMLDialogElement>(null);
  const linkTrigger = useRef<HTMLButtonElement>(null);
  const [href, setHref] = useState('');
  const [linkError, setLinkError] = useState('');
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
      onTransaction: () => refresh((revision) => revision + 1),
      onUpdate: ({ editor: e }) => update.current(fromEditor(e.getJSON())),
    });
    setEditor(instance);
    return () => instance.destroy();
  }, []);
  const chain = () => editor?.chain().focus();
  return (
    <section aria-label="Editor visual">
      <div className="learning-tools" role="group" aria-label="Formato">
        <label>
          Formato de párrafo
          <select
            disabled={!editor}
            value={
              editor?.isActive('heading', { level: 1 })
                ? 'title'
                : editor?.isActive('heading', { level: 2 })
                  ? 'subtitle'
                  : editor?.isActive('heading', { level: 3 })
                    ? 'historical'
                    : 'paragraph'
            }
            onChange={(e) => {
              const format = e.target.value;
              if (format === 'title' || format === 'subtitle')
                chain()
                  ?.setHeading({ level: format === 'title' ? 1 : 2 })
                  .run();
              if (format === 'paragraph') chain()?.setParagraph().run();
            }}
          >
            <option value="paragraph">Párrafo</option>
            <option value="title">Título</option>
            <option value="subtitle">Subtítulo</option>
            {editor?.isActive('heading', { level: 3 }) && (
              <option value="historical" disabled>
                Encabezado histórico
              </option>
            )}
          </select>
        </label>
        <div className="learning-tool-buttons">
          {(
            [
              ['Negrita', BoldIcon, 'bold', () => chain()?.toggleBold().run()],
              ['Cursiva', ItalicIcon, 'italic', () => chain()?.toggleItalic().run()],
              ['Subrayado', UnderlineIcon, 'underline', () => chain()?.toggleUnderline().run()],
              ['Viñetas', List, 'bulletList', () => chain()?.toggleBulletList().run()],
              ['Numeración', ListOrdered, 'orderedList', () => chain()?.toggleOrderedList().run()],
              [
                'Quitar enlace',
                Unlink2,
                null,
                () => chain()?.extendMarkRange('link').unsetLink().run(),
              ],
              ['Deshacer', Undo2, null, () => chain()?.undo().run()],
              ['Rehacer', Redo2, null, () => chain()?.redo().run()],
            ] as const
          ).map(([label, Icon, mark, run]) => (
            <button
              key={label}
              type="button"
              disabled={!editor}
              aria-label={label}
              title={label}
              aria-pressed={mark === null ? undefined : (editor?.isActive(mark) ?? false)}
              onClick={run}
            >
              <Icon size={20} aria-hidden="true" />
            </button>
          ))}
          <button
            ref={linkTrigger}
            type="button"
            disabled={!editor}
            aria-label="Enlace"
            title="Enlace"
            aria-pressed={editor?.isActive('link') ?? false}
            onClick={() => {
              setHref(String(editor?.getAttributes('link').href ?? ''));
              setLinkError('');
              linkDialog.current?.showModal();
            }}
          >
            <Link2 size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div ref={host} />
      <dialog
        ref={linkDialog}
        className="learning-link-dialog"
        aria-label="Enlace de la clase"
        onClose={() => linkTrigger.current?.focus()}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const result = learningUrl.safeParse(href.trim());
            if (!result.success) {
              setLinkError('Ingresá una dirección HTTPS válida.');
              return;
            }
            linkDialog.current?.close();
            chain()?.extendMarkRange('link').setLink({ href: result.data }).run();
          }}
        >
          <label>
            Dirección HTTPS
            <input
              autoFocus
              value={href}
              inputMode="url"
              required
              maxLength={2048}
              onChange={(e) => {
                setHref(e.target.value);
                setLinkError('');
              }}
            />
          </label>
          {linkError && <p role="alert">{linkError}</p>}
          <div className="learning-tool-buttons">
            <button type="submit">Aplicar enlace</button>
            <button type="button" onClick={() => linkDialog.current?.close()}>
              Cancelar
            </button>
          </div>
        </form>
      </dialog>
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
