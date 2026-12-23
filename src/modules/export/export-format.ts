import { stringify } from 'yaml';
import type { Article } from '../articles/article.entity';

const FORBIDDEN_IN_NAME = /[\\/:*?"<>|#^[\]]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/** Nome de arquivo seguro em qualquer sistema, a partir do título da nota. */
export function fileNameFor(title: string): string {
  const cleaned = title
    .replace(CONTROL_CHARS, '')
    .replace(FORBIDDEN_IN_NAME, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[.\s]+$/g, '')
    .slice(0, 120)
    .trim();
  return cleaned || 'sem-titulo';
}

/** Caminho da nota no zip: pasta da categoria + título, sem repetir nomes (ignora maiúsculas). */
export function notePath(
  note: Pick<Article, 'title' | 'source'> & {
    category: { name: string } | null;
  },
  used: Set<string>,
): string {
  const folder = note.category
    ? fileNameFor(note.category.name)
    : note.source === 'daily'
      ? 'Diário'
      : '';
  const base = fileNameFor(note.title);
  let candidate = '';
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} (${n})`;
    candidate = folder ? `${folder}/${name}.md` : `${name}.md`;
    if (!used.has(candidate.toLowerCase())) break;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Nota como arquivo Markdown com frontmatter YAML. O formato é o mesmo que
 * a importação lê (title, tags, aliases, created), então exportar e importar
 * de novo preserva o essencial.
 */
export function renderNote(
  note: Pick<
    Article,
    | 'title'
    | 'content'
    | 'aliases'
    | 'status'
    | 'isPinned'
    | 'isFavorite'
    | 'series'
    | 'seriesPosition'
    | 'source'
    | 'createdAt'
    | 'updatedAt'
  > & { tags: { name: string }[] },
  body: string = note.content,
): string {
  const meta: Record<string, unknown> = {
    title: note.title,
    ...(note.aliases.length > 0 && { aliases: note.aliases }),
    ...(note.tags.length > 0 && { tags: note.tags.map((tag) => tag.name) }),
    status: note.status,
    created: note.createdAt.toISOString(),
    updated: note.updatedAt.toISOString(),
    ...(note.isPinned && { pinned: true }),
    ...(note.isFavorite && { favorite: true }),
    ...(note.series && { series: note.series }),
    ...(note.seriesPosition !== null && {
      series_position: note.seriesPosition,
    }),
    ...(note.source !== 'manual' && { source: note.source }),
  };
  return `---\n${stringify(meta, { lineWidth: 0 }).trimEnd()}\n---\n\n${body}\n`;
}

/** Troca `](attachment:ID)` pelo caminho relativo do arquivo dentro do zip. */
export function rewriteAttachmentLinks(
  content: string,
  notePathInZip: string,
  pathById: Map<number, string>,
): string {
  const up = '../'.repeat(notePathInZip.split('/').length - 1);
  return content.replace(/\]\(attachment:(\d+)\)/g, (match, id: string) => {
    const target = pathById.get(Number(id));
    return target ? `](${up}${encodeURI(target)})` : match;
  });
}
