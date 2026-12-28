import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { auth, createApp, createUser, TestUser } from './helpers/app';

describe('Slides pela IA (e2e)', () => {
  let app: NestExpressApplication;
  let owner: TestUser;
  let other: TestUser;
  let gemini: jest.SpyInstance;
  const http = () => request(app.getHttpServer());
  const reply = (text: string, finishReason = 'STOP') =>
    new Response(
      `data: ${JSON.stringify({
        candidates: [{ finishReason, content: { parts: [{ text }] } }],
      })}\r\n\r\n`,
    );
  const generate = async (id: number) => {
    const url = `/articles/${id}/slides`;
    await http().post(url).set(auth(owner)).expect(202);
    for (;;) {
      const job = (await http().get(url).set(auth(owner)).expect(200)).body as {
        status: string;
        noteId: number;
      };
      if (job.status !== 'running') return job;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  const lesson = async (content: string) =>
    (
      await http()
        .post('/articles')
        .set(auth(owner))
        .send({ title: `Aula ${Math.random()}`, content })
        .expect(201)
    ).body as { id: number; title: string };

  beforeAll(async () => {
    // Nunca usa a chave de verdade: a chamada ao Gemini é simulada.
    process.env.GEMINI_API_KEY = 'chave-de-teste';
    app = await createApp();
    owner = await createUser(app, 'slides');
    other = await createUser(app, 'slides-other');
  });
  beforeEach(() => {
    gemini = jest.spyOn(global, 'fetch');
  });
  afterEach(() => gemini.mockRestore());
  afterAll(() => app.close());

  it('cria a apresentação na inbox sem mexer na aula', async () => {
    const source = await lesson('Git guarda o histórico.');
    gemini.mockResolvedValue(reply('```markdown\n# Git\n```'));
    const job = await generate(source.id);
    expect(job.status).toBe('done');
    const note = await http()
      .get(`/articles/${job.noteId}`)
      .set(auth(owner))
      .expect(200);
    expect(note.body).toMatchObject({
      title: `Slides: ${source.title}`,
      content: '<!-- tema: ondas -->\n# Git',
      status: 'inbox',
    });
  });

  it('não lê aula de outro usuário nem chama o Gemini', async () => {
    const source = await lesson('segredo');
    const url = `/articles/${source.id}/slides`;
    await http().post(url).set(auth(other)).expect(404);
    expect(gemini).not.toHaveBeenCalled();
    const job = await http().get(url).set(auth(other)).expect(200);
    expect(job.body).toEqual({ status: 'idle' });
  });

  it('avisa o erro quando a resposta vem cortada', async () => {
    const source = await lesson('texto');
    gemini.mockResolvedValue(reply('# pela metade', 'MAX_TOKENS'));
    expect((await generate(source.id)).status).toBe('error');
  });
});
