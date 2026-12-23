import { isValidIsoDate, todayIn } from './date';

describe('isValidIsoDate', () => {
  it('aceita datas reais', () => {
    expect(isValidIsoDate('2026-12-22')).toBe(true);
    expect(isValidIsoDate('2028-02-29')).toBe(true);
  });

  it('rejeita formato errado e datas que não existem', () => {
    expect(isValidIsoDate('2026-02-31')).toBe(false);
    expect(isValidIsoDate('2027-02-29')).toBe(false);
    expect(isValidIsoDate('22/12/2026')).toBe(false);
    expect(isValidIsoDate('2026-1-5')).toBe(false);
  });
});

describe('todayIn', () => {
  it('respeita o fuso (virada de dia)', () => {
    const now = new Date('2026-12-23T01:30:00Z');
    expect(todayIn('America/Sao_Paulo', now)).toBe('2026-12-22');
    expect(todayIn('UTC', now)).toBe('2026-12-23');
  });
});
