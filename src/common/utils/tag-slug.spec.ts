import { escapeLike, tagSlug } from './tag-slug';

describe('tagSlug', () => {
  it('mantém a hierarquia e normaliza cada nível', () => {
    expect(tagSlug('Estudo/SQL Avançado')).toBe('estudo/sql-avancado');
    expect(tagSlug(' a / b / ')).toBe('a/b');
  });

  it('sem barra funciona como slugify', () => {
    expect(tagSlug('Banco de Dados')).toBe('banco-de-dados');
  });

  it('devolve vazio quando nada sobra', () => {
    expect(tagSlug('//!!')).toBe('');
  });
});

describe('escapeLike', () => {
  it('escapa os curingas', () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
  });
});
