import { slugify } from '../../common/utils/slugify';

const TITLE_MAX = 80;

/**
 * Título de uma nota capturada sem título: a primeira linha com texto, sem a
 * marcação Markdown. Se não sobrar nada, usa a data e a hora da captura.
 */
export function deriveTitle(content: string, now: Date = new Date()): string {
  const firstLine = content.split('\n').find((line) => line.trim() !== '');
  const cleaned = (firstLine ?? '')
    .replace(/^\s*(?:[-*+]\s+\[[ xX]\]|#{1,6}|[-*+]|\d+[.)]|>)\s+/, '')
    .replace(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const title =
    cleaned.length > TITLE_MAX
      ? `${cleaned.slice(0, TITLE_MAX - 1).trimEnd()}…`
      : cleaned;
  if (slugify(title)) {
    return title;
  }
  const stamp = now.toISOString().slice(0, 16).replace('T', ' ');
  return `Nota ${stamp}`;
}
