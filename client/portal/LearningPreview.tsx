import { LearningPdfDownload } from './LearningPdf';
import type { LearningContent } from '../../shared/learning';
export function LearningPreview({
  value,
  download,
}: {
  value: LearningContent;
  download?: (id: string) => Promise<unknown>;
}) {
  function inline(
    parts: Extract<LearningContent['blocks'][number], { type: 'paragraph' }>['content'],
  ) {
    return parts.map((part, i) => {
      let text = <>{part.text}</>;
      if (part.marks.includes('bold')) text = <strong>{text}</strong>;
      if (part.marks.includes('italic')) text = <em>{text}</em>;
      if (part.marks.includes('underline')) text = <u>{text}</u>;
      return part.href ? (
        <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
          {text}
        </a>
      ) : (
        <span key={i}>{text}</span>
      );
    });
  }
  return (
    <article className="learning-preview">
      <h2>{value.title}</h2>
      <p>{value.description}</p>
      {value.blocks.map((b, i) => {
        if ('items' in b) {
          const List = b.type === 'orderedList' ? 'ol' : 'ul';
          return (
            <List key={i}>
              {b.items.map((item, j) => (
                <li key={j}>{inline(item)}</li>
              ))}
            </List>
          );
        }
        const Block = b.type === 'heading' ? (['h1', 'h2', 'h3'] as const)[b.level - 1] : 'p';
        return <Block key={i}>{inline(b.content)}</Block>;
      })}
      {value.materials.length > 0 && (
        <section>
          <h3>Materiales</h3>
          <ul>
            {value.materials.map((m, i) => (
              <li key={i}>
                {'pdfId' in m ? (
                  download ? (
                    <LearningPdfDownload title={m.title} download={() => download(m.pdfId)} />
                  ) : (
                    m.title + ' · PDF institucional'
                  )
                ) : (
                  <a href={m.url} target="_blank" rel="noopener noreferrer">
                    {m.title}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
