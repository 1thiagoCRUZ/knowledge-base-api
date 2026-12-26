import { anyTermQuery } from './search-terms';

describe('anyTermQuery', () => {
  it('troca a frase por alternativas, sem enchimento, repetição ou pontuação', () => {
    expect(anyTermQuery('o que anotei sobre "JOIN"? -JOIN')).toBe('JOIN');
  });

  it('mantém acentos e devolve null sem termos úteis', () => {
    expect(anyTermQuery('índices e partições')).toBe('índices or partições');
    expect(anyTermQuery('e a ?!')).toBeNull();
  });
});
