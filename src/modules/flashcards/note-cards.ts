import { stripCode } from '../links/wiki-links';

export interface NoteCard {
  front: string;
  back: string;
}

/**
 * Cartões escritos na própria nota, no formato `Pergunta :: Resposta`
 * (uma linha por cartão, como no plugin de revisão espaçada do Obsidian).
 * Ignora código e linhas com `:::`. Aceita marcadores de lista e citação.
 */
export function extractNoteCards(markdown: string): NoteCard[] {
  const cards = new Map<string, NoteCard>();
  for (const rawLine of stripCode(markdown).split('\n')) {
    const line = rawLine.replace(/^\s*(?:[-*+]\s+|>\s*|\d+[.)]\s+)/, '').trim();
    if (line.includes(':::')) continue;
    const at = line.indexOf('::');
    if (at <= 0) continue;
    const front = line.slice(0, at).trim();
    const back = line.slice(at + 2).trim();
    if (front && back && !cards.has(front)) {
      cards.set(front, { front, back });
    }
  }
  return [...cards.values()];
}
