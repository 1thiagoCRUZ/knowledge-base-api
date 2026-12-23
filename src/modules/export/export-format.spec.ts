import { parseMarkdownNote } from '../articles/import/markdown-note';
import {
  fileNameFor,
  notePath,
  renderNote,
  rewriteAttachmentLinks,
} from './export-format';

const note = (over: object = {}) =>
  ({
    title: 'Índices no SQL',
    content: '# Índices\n\nVeja [[JOINs]]',
    aliases: [],
    tags: [],
    status: 'active',
    isPinned: false,
    isFavorite: false,
    series: null,
    seriesPosition: null,
    source: 'manual',
    createdAt: new Date('2026-03-10T12:00:00Z'),
    updatedAt: new Date('2026-04-01T08:30:00Z'),
    ...over,
  }) as Parameters<typeof renderNote>[0];

describe('fileNameFor', () => {
  it('tira o que não vale em nome de arquivo', () => {
    expect(fileNameFor('A/B: "C"?')).toBe(
      'A-B- -C--'.replace(/ +/g, ' ').trim(),
    );
    expect(fileNameFor('..oculto')).toBe('oculto');
    expect(fileNameFor('   ')).toBe('sem-titulo');
    expect(fileNameFor('x'.repeat(300))).toHaveLength(120);
  });
});

describe('notePath', () => {
  it('usa a pasta da categoria e evita nomes repetidos (sem diferenciar maiúsculas)', () => {
    const used = new Set<string>();
    const sql = { name: 'Banco de Dados' };
    expect(
      notePath({ title: 'Joins', source: 'manual', category: sql }, used),
    ).toBe('Banco de Dados/Joins.md');
    expect(
      notePath({ title: 'JOINS', source: 'manual', category: sql }, used),
    ).toBe('Banco de Dados/JOINS (2).md');
    expect(
      notePath({ title: 'Solta', source: 'manual', category: null }, used),
    ).toBe('Solta.md');
    expect(
      notePath({ title: '2026-12-22', source: 'daily', category: null }, used),
    ).toBe('Diário/2026-12-22.md');
  });
});

describe('renderNote', () => {
  it('gera frontmatter que a importação lê de volta', () => {
    const md = renderNote(
      note({
        aliases: ['Index'],
        tags: [{ name: 'Banco de Dados' }, { name: 'estudo/sql' }],
        isPinned: true,
      }),
    );
    expect(md.startsWith('---\n')).toBe(true);

    const parsed = parseMarkdownNote(md, 'x.md');
    expect(parsed.title).toBe('Índices no SQL');
    expect(parsed.aliases).toEqual(['Index']);
    expect(parsed.tags.sort()).toEqual(['Banco de Dados', 'estudo/sql']);
    expect(parsed.createdAt?.toISOString()).toBe('2026-03-10T12:00:00.000Z');
    expect(parsed.content).toBe('# Índices\n\nVeja [[JOINs]]');
  });

  it('título com dois pontos ou aspas não quebra o YAML', () => {
    const md = renderNote(note({ title: 'Aula 1: "Introdução" #tag' }));
    expect(parseMarkdownNote(md, 'x.md').title).toBe(
      'Aula 1: "Introdução" #tag',
    );
  });

  it('só inclui campos opcionais quando têm valor', () => {
    const md = renderNote(note());
    expect(md).not.toMatch(/aliases|tags:|pinned|favorite|series|source/);
  });
});

describe('rewriteAttachmentLinks', () => {
  const paths = new Map([[3, '_attachments/3-foto 1.png']]);

  it('aponta para o arquivo, relativo à pasta da nota', () => {
    expect(
      rewriteAttachmentLinks('![f](attachment:3)', 'Pasta/Nota.md', paths),
    ).toBe('![f](../_attachments/3-foto%201.png)');
    expect(rewriteAttachmentLinks('![f](attachment:3)', 'Nota.md', paths)).toBe(
      '![f](_attachments/3-foto%201.png)',
    );
  });

  it('deixa como está o anexo que não existe mais', () => {
    expect(rewriteAttachmentLinks('[x](attachment:9)', 'N.md', paths)).toBe(
      '[x](attachment:9)',
    );
  });
});
