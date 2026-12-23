import { computeStreaks } from './streak';

describe('computeStreaks', () => {
  it('conta a sequência até hoje', () => {
    expect(
      computeStreaks(['2026-12-20', '2026-12-21', '2026-12-22'], '2026-12-22'),
    ).toEqual({ current: 3, longest: 3 });
  });

  it('hoje sem atividade ainda não quebra a sequência', () => {
    expect(
      computeStreaks(['2026-12-20', '2026-12-21'], '2026-12-22').current,
    ).toBe(2);
  });

  it('um dia inteiro sem atividade quebra', () => {
    const result = computeStreaks(['2026-12-19', '2026-12-20'], '2026-12-22');
    expect(result).toEqual({ current: 0, longest: 2 });
  });

  it('a maior sequência pode estar no passado', () => {
    const dates = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-22'];
    expect(computeStreaks(dates, '2026-12-22')).toEqual({
      current: 1,
      longest: 3,
    });
  });

  it('funciona na virada de mês e ano, e ignora duplicatas', () => {
    const dates = ['2026-12-31', '2027-01-01', '2027-01-01'];
    expect(computeStreaks(dates, '2027-01-01')).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it('sem dados', () => {
    expect(computeStreaks([], '2026-12-22')).toEqual({
      current: 0,
      longest: 0,
    });
  });
});
