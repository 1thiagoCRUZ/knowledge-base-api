import { addDays } from '../../common/utils/date';

export const NOTE_RATINGS = ['again', 'good', 'easy'] as const;
export type NoteRating = (typeof NOTE_RATINGS)[number];

/** Dias até a próxima revisão depois de N revisões seguidas sem esquecer. */
export const NOTE_REVIEW_LADDER = [1, 3, 7, 14, 30, 60, 120, 240] as const;

/**
 * Revisão periódica de uma nota (mais leve que um flashcard): quem lembra sobe
 * a escada de intervalos, quem esqueceu volta ao começo.
 * - again: recomeça (volta amanhã)
 * - good: sobe um degrau
 * - easy: sobe dois
 */
export function nextNoteReview(
  reviewCount: number,
  rating: NoteRating,
  today: string,
): { reviewCount: number; nextReviewOn: string } {
  const step =
    rating === 'again' ? 0 : reviewCount + (rating === 'easy' ? 2 : 1);
  const interval =
    NOTE_REVIEW_LADDER[Math.min(step, NOTE_REVIEW_LADDER.length - 1)];
  return { reviewCount: step, nextReviewOn: addDays(today, interval) };
}
