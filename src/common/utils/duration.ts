const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86_400,
  w: 604_800,
  y: 31_536_000,
};

/** "15m" -> 900. Mesmo formato validado em JWT_EXPIRES_IN. */
export function parseDurationSeconds(value: string): number {
  const match = /^(\d+)(s|m|h|d|w|y)$/.exec(value);
  if (!match) {
    throw new Error(`Duração inválida: "${value}" (ex.: 15m, 12h, 7d)`);
  }
  return Number(match[1]) * UNIT_SECONDS[match[2]];
}
