export const GRADES = ['again', 'hard', 'good', 'easy'] as const;
export type Grade = (typeof GRADES)[number];

export interface SrsState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
}

export const INITIAL_STATE: SrsState = {
  easeFactor: 2.5,
  intervalDays: 0,
  repetitions: 0,
  lapses: 0,
};

const MIN_EASE = 1.3;
const MAX_INTERVAL_DAYS = 365 * 5;
const HARD_FACTOR = 1.2;
const EASY_BONUS = 1.3;
/** Primeiros intervalos (em dias) para quem acerta de primeira. */
const FIRST_INTERVAL = { hard: 1, good: 1, easy: 4 } as const;
const SECOND_INTERVAL = { hard: 3, good: 6, easy: 10 } as const;

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * SM-2 adaptado, com quatro botões (como no Anki):
 * - again: erro. Zera as repetições, soma um lapso e o cartão volta hoje.
 * - hard: acertou com esforço. Intervalo cresce pouco e a facilidade cai.
 * - good: o SM-2 clássico (1 dia, 6 dias, depois intervalo × facilidade).
 * - easy: intervalo maior e a facilidade sobe.
 * A facilidade nunca fica abaixo de 1,3, e o intervalo sempre cresce ao acertar.
 */
export function schedule(state: SrsState, grade: Grade): SrsState {
  if (grade === 'again') {
    return {
      easeFactor: round2(Math.max(MIN_EASE, state.easeFactor - 0.2)),
      intervalDays: 0,
      repetitions: 0,
      lapses: state.lapses + 1,
    };
  }

  let ease = state.easeFactor;
  if (grade === 'hard') ease -= 0.15;
  if (grade === 'easy') ease += 0.15;
  ease = Math.max(MIN_EASE, ease);

  const previous = state.intervalDays;
  let interval: number;
  if (state.repetitions === 0) {
    interval = FIRST_INTERVAL[grade];
  } else if (state.repetitions === 1) {
    interval = SECOND_INTERVAL[grade];
  } else if (grade === 'hard') {
    interval = previous * HARD_FACTOR;
  } else if (grade === 'good') {
    interval = previous * ease;
  } else {
    interval = previous * ease * EASY_BONUS;
  }
  // Sempre cresce em relação ao anterior, para um acerto nunca encurtar a espera.
  interval = Math.min(
    MAX_INTERVAL_DAYS,
    Math.max(Math.round(interval), previous + 1),
  );

  return {
    easeFactor: round2(ease),
    intervalDays: interval,
    repetitions: state.repetitions + 1,
    lapses: state.lapses,
  };
}

/** Em quantos dias o cartão volta para cada botão (mostrado nos botões do front). */
export function previewIntervals(state: SrsState): Record<Grade, number> {
  return {
    again: schedule(state, 'again').intervalDays,
    hard: schedule(state, 'hard').intervalDays,
    good: schedule(state, 'good').intervalDays,
    easy: schedule(state, 'easy').intervalDays,
  };
}
