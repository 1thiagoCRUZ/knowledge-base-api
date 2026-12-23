import { parseMarkdownNote } from './markdown-note';

describe('parseMarkdownNote', () => {
  it('lê frontmatter, remove do conteúdo e junta tags de todo lugar', () => {
    const raw = [
      '---',
      'title: Índices no SQL',
      'tags: [banco, estudo/sql]',
      'aliases:',
      '  - Index',
      '  - Idx',
      'created: 2025-03-10',
      '---',
      '',
      '# Outro título',
      'Texto com #performance e um link http://x.com/#ancora',
    ].join('\n');

    const note = parseMarkdownNote(raw, 'indices.md');

    expect(note.title).toBe('Índices no SQL');
    expect(note.content).toBe(
      '# Outro título\nTexto com #performance e um link http://x.com/#ancora',
    );
    expect(note.tags.sort()).toEqual(['banco', 'estudo/sql', 'performance']);
    expect(note.aliases).toEqual(['Index', 'Idx']);
    expect(note.createdAt?.toISOString().slice(0, 10)).toBe('2025-03-10');
  });

  it('título: primeiro # heading, depois nome do arquivo', () => {
    expect(parseMarkdownNote('# Joins\ntexto', 'a.md').title).toBe('Joins');
    expect(parseMarkdownNote('só texto', 'minha nota.txt').title).toBe(
      'minha nota',
    );
  });

  it('aceita tags como texto e com #', () => {
    const note = parseMarkdownNote('---\ntags: "#a, b"\n---\ncorpo', 'x.md');
    expect(note.tags.sort()).toEqual(['a', 'b']);
  });

  it('tag com espaço numa lista do frontmatter continua sendo uma tag só', () => {
    const note = parseMarkdownNote(
      '---\ntags:\n  - Banco de Dados\n  - estudo/sql\n---\ncorpo',
      'x.md',
    );
    expect(note.tags.sort()).toEqual(['Banco de Dados', 'estudo/sql']);
  });

  it('não confunde heading, número ou código com tag', () => {
    const raw = '# Título\n## Seção\nIssue #123 e `#codigo`\n```\n#bloco\n```';
    expect(parseMarkdownNote(raw, 'x.md').tags).toEqual([]);
  });

  it('frontmatter quebrado não perde o arquivo', () => {
    const raw = '---\ntitle: [quebrado\n---\ncorpo';
    const note = parseMarkdownNote(raw, 'x.md');
    expect(note.content).toContain('corpo');
    expect(note.title).toBe('x');
  });

  it('ignora data inválida', () => {
    const note = parseMarkdownNote('---\ncreated: ontem\n---\nx', 'x.md');
    expect(note.createdAt).toBeNull();
  });
});
