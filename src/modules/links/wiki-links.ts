import { slugify } from '../../common/utils/slugify';

export interface WikiLink {
  /** Título como foi escrito, sem alias nem seção. */
  target: string;
  /** Chave normalizada usada para casar com a nota (slug do alvo). */
  key: string;
  /** Linha onde o link aparece, para mostrar o contexto nos backlinks. */
  context: string;
}

const WIKILINK = /!?\[\[([^[\]\n]+?)\]\]/g;
const CONTEXT_MAX = 200;

/** Troca blocos e trechos de código por espaços, para não tratar `[[x]]` dentro deles como link. */
export function stripCode(markdown: string): string {
  return markdown
    .replace(/(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(\n\2[^\n]*(?=\n|$)|$)/g, (m) =>
      m.replace(/[^\n]/g, ' '),
    )
    .replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
}

/**
 * Extrai os `[[wikilinks]]` de um texto Markdown.
 * Aceita `[[Nota]]`, `[[Nota|apelido]]`, `[[Nota#Seção]]` e `![[Nota]]`.
 * Links repetidos para a mesma nota contam uma vez só (vale o primeiro).
 */
export function extractWikiLinks(markdown: string): WikiLink[] {
  const visible = stripCode(markdown);
  const found = new Map<string, WikiLink>();

  for (const match of visible.matchAll(WIKILINK)) {
    const inner = match[1];
    // [[pasta/Nota]] aponta para a nota "Nota", como no Obsidian.
    const target = (
      inner.split('|')[0].split('#')[0].split('/').pop() ?? ''
    ).trim();
    const key = slugify(target);
    if (!key || found.has(key)) {
      continue;
    }

    const index = match.index ?? 0;
    const lineStart = visible.lastIndexOf('\n', index - 1) + 1;
    const lineEnd = visible.indexOf('\n', index);
    const line = markdown
      .slice(lineStart, lineEnd === -1 ? undefined : lineEnd)
      .trim();
    found.set(key, { target, key, context: line.slice(0, CONTEXT_MAX) });
  }
  return [...found.values()];
}
