import { signAttachmentUrl, verifyAttachmentUrl } from './signed-url';

describe('signed-url', () => {
  const secret = 'x'.repeat(48);
  const now = 1_800_000_000;

  it('aceita assinatura válida dentro do prazo', () => {
    const sig = signAttachmentUrl(secret, 5, now + 60);
    expect(verifyAttachmentUrl(secret, 5, now + 60, sig, now)).toBe(true);
  });

  it('recusa expirada, de outro arquivo, de outro prazo ou de outro segredo', () => {
    const sig = signAttachmentUrl(secret, 5, now + 60);
    expect(verifyAttachmentUrl(secret, 5, now + 60, sig, now + 61)).toBe(false);
    expect(verifyAttachmentUrl(secret, 6, now + 60, sig, now)).toBe(false);
    expect(verifyAttachmentUrl(secret, 5, now + 3600, sig, now)).toBe(false);
    expect(verifyAttachmentUrl('y'.repeat(48), 5, now + 60, sig, now)).toBe(
      false,
    );
  });

  it('recusa assinatura vazia, truncada ou lixo', () => {
    expect(verifyAttachmentUrl(secret, 5, now + 60, '', now)).toBe(false);
    expect(verifyAttachmentUrl(secret, 5, now + 60, 'abc', now)).toBe(false);
    expect(verifyAttachmentUrl(secret, 5, Number.NaN, 'abc', now)).toBe(false);
  });
});
