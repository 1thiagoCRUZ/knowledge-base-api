import { decodeWav } from './wav';

function wav(samples: number[], rate = 16_000) {
  const file = Buffer.alloc(44 + samples.length * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + samples.length * 2, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => file.writeInt16LE(value, 44 + i * 2));
  return file;
}

describe('decodeWav', () => {
  it('converte as amostras para o intervalo de -1 a 1', () => {
    expect([...decodeWav(wav([0, 16384, -32768]))]).toEqual([0, 0.5, -1]);
  });

  it.each([
    ['outro formato', Buffer.from('isto não é um áudio'.repeat(5))],
    ['outra taxa', wav([1, 2], 44_100)],
    ['sem amostras', wav([])],
  ])('recusa %s', (_, file) => {
    expect(() => decodeWav(file)).toThrow('WAV');
  });
});
