import { createHmac, timingSafeEqual } from 'crypto';

/** Chave própria para URLs de arquivo, derivada do segredo do JWT (um não serve de chave do outro). */
function key(secret: string): Buffer {
  return createHmac('sha256', secret).update('attachment-url').digest();
}

export function signAttachmentUrl(
  secret: string,
  id: number,
  expiresAt: number,
): string {
  return createHmac('sha256', key(secret))
    .update(`${id}.${expiresAt}`)
    .digest('base64url');
}

/** Confere assinatura e validade. `expiresAt` é em segundos (Unix). */
export function verifyAttachmentUrl(
  secret: string,
  id: number,
  expiresAt: number,
  signature: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!Number.isFinite(expiresAt) || expiresAt < nowSeconds) return false;
  const expected = Buffer.from(signAttachmentUrl(secret, id, expiresAt));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
