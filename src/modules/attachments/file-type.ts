export interface DetectedFile {
  mime: string;
  ext: string;
  /** Pode abrir direto no navegador (imagem, PDF). O resto é baixado. */
  inline: boolean;
}

const startsWith = (buffer: Buffer, bytes: number[], offset = 0) =>
  bytes.every((byte, index) => buffer[offset + index] === byte);

const TEXT_EXTENSIONS: Record<string, string> = {
  '.txt': 'text/plain',
  '.md': 'text/plain',
  '.markdown': 'text/plain',
  '.csv': 'text/csv',
};

/**
 * Descobre o tipo pelo conteúdo, ignorando o que o cliente declarou: o tipo
 * enviado pelo navegador é fácil de falsificar. SVG fica de fora de propósito,
 * porque pode carregar scripts. Devolve null para tipos não permitidos.
 */
export function detectFile(
  buffer: Buffer,
  originalName: string,
): DetectedFile | null {
  if (buffer.length === 0) return null;

  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: 'image/png', ext: '.png', inline: true };
  }
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return { mime: 'image/jpeg', ext: '.jpg', inline: true };
  }
  if (startsWith(buffer, [0x47, 0x49, 0x46, 0x38])) {
    return { mime: 'image/gif', ext: '.gif', inline: true };
  }
  if (
    startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { mime: 'image/webp', ext: '.webp', inline: true };
  }
  if (startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { mime: 'application/pdf', ext: '.pdf', inline: true };
  }

  // Texto: só pela extensão, e só se o conteúdo parecer texto (sem byte nulo).
  const dot = originalName.lastIndexOf('.');
  const ext = dot === -1 ? '' : originalName.slice(dot).toLowerCase();
  const textMime = TEXT_EXTENSIONS[ext];
  if (textMime && !buffer.includes(0)) {
    return { mime: textMime, ext, inline: false };
  }
  return null;
}

/** Nome seguro para mostrar e para o cabeçalho de download: sem caminho nem caracteres de controle. */
export function safeFileName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? '';
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"]/g, '')
    .trim()
    .slice(0, 200);
  return cleaned || 'arquivo';
}
