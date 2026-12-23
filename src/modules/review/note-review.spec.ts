import { nextNoteReview } from './note-review';

describe('nextNoteReview', () => {
  const today = '2026-12-22';

  it('good sobe a escada: 3, 7, 14 dias...', () => {
    const first = nextNoteReview(0, 'good', today);
    expect(first).toEqual({ reviewCount: 1, nextReviewOn: '2026-12-25' });
    expect(nextNoteReview(first.reviewCount, 'good', today).nextReviewOn).toBe(
      '2026-12-29',
    );
  });

  it('again volta ao começo (amanhã)', () => {
    expect(nextNoteReview(5, 'again', today)).toEqual({
      reviewCount: 0,
      nextReviewOn: '2026-12-23',
    });
  });

  it('easy pula um degrau', () => {
    expect(nextNoteReview(0, 'easy', today)).toEqual({
      reviewCount: 2,
      nextReviewOn: '2026-12-29',
    });
  });

  it('no topo da escada fica em 240 dias', () => {
    expect(nextNoteReview(20, 'good', today).nextReviewOn).toBe('2027-08-19');
  });
});
