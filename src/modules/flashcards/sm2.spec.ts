import { INITIAL_STATE, previewIntervals, schedule, SrsState } from './sm2';

describe('schedule (SM-2 adaptado)', () => {
  it('good: 1 dia, 6 dias, depois intervalo × facilidade', () => {
    const first = schedule(INITIAL_STATE, 'good');
    expect(first).toMatchObject({
      intervalDays: 1,
      repetitions: 1,
      easeFactor: 2.5,
    });

    const second = schedule(first, 'good');
    expect(second).toMatchObject({ intervalDays: 6, repetitions: 2 });

    const third = schedule(second, 'good');
    expect(third.intervalDays).toBe(15); // 6 × 2,5
    expect(schedule(third, 'good').intervalDays).toBe(38); // 15 × 2,5 = 37,5
  });

  it('again zera as repetições, soma lapso, baixa a facilidade e volta hoje', () => {
    const state: SrsState = {
      easeFactor: 2.5,
      intervalDays: 15,
      repetitions: 3,
      lapses: 1,
    };
    expect(schedule(state, 'again')).toEqual({
      easeFactor: 2.3,
      intervalDays: 0,
      repetitions: 0,
      lapses: 2,
    });
  });

  it('depois de errar recomeça a escada (1 dia, 6 dias)', () => {
    const lapsed = schedule(
      { easeFactor: 2.5, intervalDays: 30, repetitions: 5, lapses: 0 },
      'again',
    );
    expect(schedule(lapsed, 'good').intervalDays).toBe(1);
  });

  it('a facilidade nunca passa de baixo de 1,3', () => {
    let state: SrsState = { ...INITIAL_STATE, easeFactor: 1.35 };
    state = schedule(state, 'again');
    expect(state.easeFactor).toBe(1.3);
    state = schedule({ ...state, repetitions: 3, intervalDays: 10 }, 'hard');
    expect(state.easeFactor).toBe(1.3);
  });

  it('easy cresce mais que good e sobe a facilidade; hard cresce menos e a desce', () => {
    const state: SrsState = {
      easeFactor: 2.5,
      intervalDays: 10,
      repetitions: 4,
      lapses: 0,
    };
    const hard = schedule(state, 'hard');
    const good = schedule(state, 'good');
    const easy = schedule(state, 'easy');
    expect(hard.intervalDays).toBeLessThan(good.intervalDays);
    expect(good.intervalDays).toBeLessThan(easy.intervalDays);
    expect(hard.easeFactor).toBe(2.35);
    expect(easy.easeFactor).toBe(2.65);
  });

  it('um acerto nunca encurta o intervalo', () => {
    const state: SrsState = {
      easeFactor: 1.3,
      intervalDays: 2,
      repetitions: 5,
      lapses: 0,
    };
    expect(schedule(state, 'hard').intervalDays).toBeGreaterThan(2);
  });

  it('respeita o teto de 5 anos', () => {
    const state: SrsState = {
      easeFactor: 3,
      intervalDays: 1800,
      repetitions: 20,
      lapses: 0,
    };
    expect(schedule(state, 'easy').intervalDays).toBe(365 * 5);
  });

  it('não altera o estado recebido', () => {
    const state = { ...INITIAL_STATE };
    schedule(state, 'good');
    expect(state).toEqual(INITIAL_STATE);
  });
});

describe('previewIntervals', () => {
  it('mostra o intervalo de cada botão para um cartão novo', () => {
    expect(previewIntervals(INITIAL_STATE)).toEqual({
      again: 0,
      hard: 1,
      good: 1,
      easy: 4,
    });
  });
});
