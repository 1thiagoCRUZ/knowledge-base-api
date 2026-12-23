import { parseDurationSeconds } from './duration';

describe('parseDurationSeconds', () => {
  it('converte as unidades', () => {
    expect(parseDurationSeconds('30s')).toBe(30);
    expect(parseDurationSeconds('15m')).toBe(900);
    expect(parseDurationSeconds('12h')).toBe(43_200);
    expect(parseDurationSeconds('7d')).toBe(604_800);
  });

  it('rejeita formato inválido', () => {
    expect(() => parseDurationSeconds('15')).toThrow();
    expect(() => parseDurationSeconds('abc')).toThrow();
  });
});
