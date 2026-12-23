import { extractWikiLinks } from './wiki-links';

describe('extractWikiLinks', () => {
  it('extrai links simples', () => {
    const links = extractWikiLinks('Veja [[JOINs no SQL]] e [[Índices]].');
    expect(links.map((l) => l.target)).toEqual(['JOINs no SQL', 'Índices']);
    expect(links.map((l) => l.key)).toEqual(['joins-no-sql', 'indices']);
  });

  it('ignora alias e seção ao resolver o alvo', () => {
    const links = extractWikiLinks(
      '[[Nota|apelido]] [[Outra#Seção]] ![[Embed]]',
    );
    expect(links.map((l) => l.target)).toEqual(['Nota', 'Outra', 'Embed']);
  });

  it('conta uma vez links repetidos para a mesma nota', () => {
    const links = extractWikiLinks('[[SQL]] ... [[sql]] ... [[SQL|de novo]]');
    expect(links).toHaveLength(1);
  });

  it('não lê links dentro de código', () => {
    const md = [
      'Texto `[[inline]]` aqui',
      '```js',
      'const a = [[1, 2], [3]];',
      '[[bloco]]',
      '```',
      '[[real]]',
    ].join('\n');
    expect(extractWikiLinks(md).map((l) => l.target)).toEqual(['real']);
  });

  it('descarta links vazios', () => {
    expect(extractWikiLinks('[[ ]] [[|x]] [[#só-seção]]')).toEqual([]);
  });

  it('guarda a linha como contexto', () => {
    const [link] = extractWikiLinks('primeira\nSegue em [[Alvo]] hoje\núltima');
    expect(link.context).toBe('Segue em [[Alvo]] hoje');
  });
});
