import { deriveTitle } from './note-title';

describe('deriveTitle', () => {
  const now = new Date('2026-12-22T14:30:45Z');

  it('usa a primeira linha com texto', () => {
    expect(deriveTitle('\n\nIdeia solta\noutra linha', now)).toBe(
      'Ideia solta',
    );
  });

  it('remove a marcação Markdown', () => {
    expect(deriveTitle('## Aprender **JOIN** no `SQL`', now)).toBe(
      'Aprender JOIN no SQL',
    );
    expect(deriveTitle('- [ ] Ler [docs](http://x.y)', now)).toBe('Ler docs');
    expect(deriveTitle('Ver [[Índices|idx]] depois', now)).toBe(
      'Ver Índices depois',
    );
  });

  it('corta títulos longos', () => {
    const title = deriveTitle('a'.repeat(200), now);
    expect(title).toHaveLength(80);
    expect(title.endsWith('…')).toBe(true);
  });

  it('cai para data e hora quando não há texto aproveitável', () => {
    expect(deriveTitle('???', now)).toBe('Nota 2026-12-22 14:30');
    expect(deriveTitle('   \n  ', now)).toBe('Nota 2026-12-22 14:30');
  });
});
