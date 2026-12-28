import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Transcriber } from '../src/modules/transcription/transcriber';
import { auth, createApp, createUser, TestUser } from './helpers/app';

/** WAV mínimo, mono, 16 kHz, 16 bits, com duas amostras. */
const WAV = Buffer.from(
  '524946462800000057415645666d74201000000001000100803e0000007d0000020010006461746104000000000000400000',
  'hex',
).subarray(0, 48);

describe('Transcrição (e2e)', () => {
  let app: NestExpressApplication;
  let user: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    user = await createUser(app, 'audio');
    // O modelo de verdade é grande: aqui só a rota é testada.
    jest
      .spyOn(Transcriber.prototype, 'transcribe')
      .mockResolvedValue('texto falado');
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  it('devolve o texto do áudio', async () => {
    const res = await http()
      .post('/transcriptions')
      .set(auth(user))
      .attach('audio', WAV, 'fala.wav')
      .expect(201);
    expect(res.body).toEqual({ text: 'texto falado' });
  });

  it('exige login, arquivo e formato certo', async () => {
    await http().post('/transcriptions').expect(401);
    await http().post('/transcriptions').set(auth(user)).expect(400);
    await http()
      .post('/transcriptions')
      .set(auth(user))
      .attach('audio', Buffer.from('não é áudio'), 'fala.wav')
      .expect(400);
  });
});
