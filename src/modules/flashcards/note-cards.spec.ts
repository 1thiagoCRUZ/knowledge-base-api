import { extractNoteCards } from './note-cards';

describe('extractNoteCards', () => {
  it('extrai Pergunta :: Resposta, com ou sem marcador de lista', () => {
    const md = [
      '# SQL',
      'O que é um JOIN? :: Combina linhas de duas tabelas',
      '- Qual a chave de uma tabela::Identifica cada linha',
      'texto normal com : dois pontos',
    ].join('\n');
    expect(extractNoteCards(md)).toEqual([
      { front: 'O que é um JOIN?', back: 'Combina linhas de duas tabelas' },
      { front: 'Qual a chave de uma tabela', back: 'Identifica cada linha' },
    ]);
  });

  it('ignora código, ::: e lados vazios', () => {
    const md = [
      '```',
      'a :: b',
      '```',
      'x ::: y',
      ':: sem frente',
      'sem verso ::',
    ].join('\n');
    expect(extractNoteCards(md)).toEqual([]);
  });

  it('a mesma pergunta duas vezes vira um cartão só', () => {
    expect(extractNoteCards('a :: 1\na :: 2')).toHaveLength(1);
  });
});
