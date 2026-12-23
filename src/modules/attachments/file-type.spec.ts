import { detectFile, safeFileName } from './file-type';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

describe('detectFile', () => {
  it('reconhece imagens e PDF pelo conteúdo', () => {
    expect(detectFile(png, 'x.bin')).toMatchObject({
      mime: 'image/png',
      inline: true,
    });
    expect(
      detectFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'a'),
    ).toMatchObject({
      mime: 'image/jpeg',
    });
    expect(detectFile(Buffer.from('GIF89a...'), 'a')).toMatchObject({
      mime: 'image/gif',
    });
    expect(detectFile(Buffer.from('%PDF-1.7 ...'), 'a')).toMatchObject({
      mime: 'application/pdf',
    });
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([1, 0, 0, 0]),
      Buffer.from('WEBPVP8 '),
    ]);
    expect(detectFile(webp, 'a')).toMatchObject({ mime: 'image/webp' });
  });

  it('não confia na extensão nem no tipo declarado', () => {
    // Um HTML disfarçado de .png não passa.
    expect(
      detectFile(Buffer.from('<script>alert(1)</script>'), 'foto.png'),
    ).toBeNull();
  });

  it('recusa SVG, executáveis e arquivo vazio', () => {
    expect(
      detectFile(Buffer.from('<svg xmlns="..."></svg>'), 'a.svg'),
    ).toBeNull();
    expect(detectFile(Buffer.from('MZ\x90\x00'), 'a.exe')).toBeNull();
    expect(detectFile(Buffer.alloc(0), 'a.txt')).toBeNull();
  });

  it('texto só por extensão e sem byte nulo, e nunca inline', () => {
    expect(detectFile(Buffer.from('olá'), 'nota.md')).toEqual({
      mime: 'text/plain',
      ext: '.md',
      inline: false,
    });
    expect(detectFile(Buffer.from([0x61, 0x00, 0x62]), 'x.txt')).toBeNull();
    expect(detectFile(Buffer.from('a,b'), 'x.csv')).toMatchObject({
      mime: 'text/csv',
    });
  });
});

describe('safeFileName', () => {
  it('tira caminho, aspas e caracteres de controle', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('C:\\temp\\foto "x".png')).toBe('foto x.png');
    expect(safeFileName('a\r\nb.txt')).toBe('ab.txt');
    expect(safeFileName('')).toBe('arquivo');
  });
});
