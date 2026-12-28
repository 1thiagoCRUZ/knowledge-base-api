import { BadRequestException } from '@nestjs/common';

export const SAMPLE_RATE = 16_000;

const invalid = () =>
  new BadRequestException('Envie um áudio WAV mono, 16 kHz e 16 bits.');

/**
 * Lê o WAV que o front monta. Aceitar só este formato evita depender de ffmpeg:
 * quem grava ou escolhe o arquivo já converte antes de enviar.
 */
export function decodeWav(file: Buffer): Float32Array {
  if (
    file.length < 44 ||
    file.toString('ascii', 0, 4) !== 'RIFF' ||
    file.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw invalid();
  }
  let formatOk = false;
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString('ascii', at, at + 4);
    const size = file.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ' && body + 16 <= file.length) {
      formatOk =
        file.readUInt16LE(body) === 1 &&
        file.readUInt16LE(body + 2) === 1 &&
        file.readUInt32LE(body + 4) === SAMPLE_RATE &&
        file.readUInt16LE(body + 14) === 16;
    }
    if (id === 'data') {
      const length = Math.floor(Math.min(size, file.length - body) / 2);
      if (!formatOk || length === 0) throw invalid();
      const samples = new Float32Array(length);
      for (let i = 0; i < length; i++) {
        samples[i] = file.readInt16LE(body + i * 2) / 32768;
      }
      return samples;
    }
    at = body + size + (size % 2);
  }
  throw invalid();
}
