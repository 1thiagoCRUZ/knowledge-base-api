import { addDays } from './date';

export interface Streaks {
  /** Dias seguidos até hoje. Se hoje ainda não teve atividade, conta até ontem. */
  current: number;
  longest: number;
}

/** Sequências de dias com atividade. `dates` são YYYY-MM-DD, em qualquer ordem. */
export function computeStreaks(dates: string[], today: string): Streaks {
  const days = new Set(dates);

  // A sequência só quebra quando o dia termina sem atividade.
  let cursor = days.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (days.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of [...days].sort()) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current, longest };
}
