import { useEffect, useRef, useState } from 'react';
import {
  Bold as BoldIcon,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  Link2,
  ChevronDown,
  Heading1,
  Heading2,
  Pilcrow,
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
import { normalizeLearningUrl } from './learning-session';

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
  const format = editor?.isActive('heading', { level: 1 })
    ? 'title'
    : editor?.isActive('heading', { level: 2 })
      ? 'subtitle'
      : editor?.isActive('heading', { level: 3 })
        ? 'historical'
        : 'paragraph';
  const FormatIcon = format === 'title' ? Heading1 : format === 'paragraph' ? Pilcrow : Heading2;
  return (
    <section aria-label="Editor visual">
      <div className="learning-tools" role="group" aria-label="Formato">
        <div className="learning-tool-buttons">
          <label className="learning-tool-select">
            <FormatIcon size={18} aria-hidden="true" />
            <ChevronDown size={12} aria-hidden="true" />
            <select
              aria-label="Formato de texto"
              disabled={!editor}
              value={format}
              onChange={(event) => {
                const selected = event.target.value;
                if (selected === 'paragraph') chain()?.setParagraph().run();
                if (selected === 'title') chain()?.setHeading({ level: 1 }).run();
                if (selected === 'subtitle') chain()?.setHeading({ level: 2 }).run();
              }}
            >
              {format === 'historical' && (
                <option value="historical" hidden>
                  Título histórico
                </option>
              )}
              <option value="paragraph">Párrafo</option>
              <option value="title">Título</option>
              <option value="subtitle">Subtítulo</option>
            </select>
          </label>
          {(
            [
              ['Negrita', BoldIcon, 'bold', () => chain()?.toggleBold().run()],
              ['Subrayado', UnderlineIcon, 'underline', () => chain()?.toggleUnderline().run()],
              ['Viñetas', List, 'bulletList', () => chain()?.toggleBulletList().run()],
              ['Numeración', ListOrdered, 'orderedList', () => chain()?.toggleOrderedList().run()],
            ] as const
          ).map(([label, Icon, mark, run]) => (
            <button
              key={label}
              type="button"
              disabled={!editor}
              aria-label={label}
              title={label}
              aria-pressed={editor?.isActive(mark) ?? false}
              onPointerDown={(event) => {
                // Keep the live editor selection when a touch or click applies a mark.
                if (event.isPrimary && event.button === 0) event.preventDefault();
              }}
              onClick={run}
            >
              <Icon size={20} aria-hidden="true" />
            </button>
          ))}
          <label className="learning-tool-select">
            <Link2 size={18} aria-hidden="true" />
            <ChevronDown size={12} aria-hidden="true" />
            <select
              aria-label="Enlaces del contenido"
              disabled={!editor}
              value=""
              onChange={(event) => {
                if (event.target.value === 'remove') {
                  chain()?.extendMarkRange('link').unsetLink().run();
                } else if (event.target.value === 'insert') {
                  setHref(String(editor?.getAttributes('link').href ?? ''));
                  setLinkError('');
                  linkDialog.current?.showModal();
                }
              }}
            >
              <option value="" hidden>
                Enlaces
              </option>
              <option value="insert">Insertar enlace</option>
              <option value="remove">Quitar enlace</option>
            </select>
          </label>
        </div>
      </div>
      <div ref={host} />
      <dialog
        ref={linkDialog}
        className="learning-link-dialog"
        aria-label="Enlace de la clase"
        onClose={() => editor?.commands.focus()}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const result = normalizeLearningUrl(href);
            if (!result) {
              setLinkError('Ingresá una dirección HTTPS válida.');
              return;
            }
            linkDialog.current?.close();
            chain()?.extendMarkRange('link').setLink({ href: result }).run();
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
