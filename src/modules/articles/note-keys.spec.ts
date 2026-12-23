import { cleanAliases, noteKeys } from './note-keys';

describe('noteKeys', () => {
  it('gera as chaves do título e dos apelidos', () => {
    expect(noteKeys('Índices no SQL', ['Index', 'índice', 'Index'])).toEqual({
      titleKey: 'indices-no-sql',
      aliasKeys: ['index', 'indice'],
    });
  });
});

describe('cleanAliases', () => {
  it('tira vazios e repetidos', () => {
    expect(cleanAliases([' SQL ', 'sql', '', '  ', 'Banco'])).toEqual([
      'SQL',
      'Banco',
    ]);
  });
});
