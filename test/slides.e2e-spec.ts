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
      JSON.stringify({
        candidates: [{ finishReason, content: { parts: [{ text }] } }],
      }),
    );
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
    const created = await http()
      .post(`/articles/${source.id}/slides`)
      .set(auth(owner))
      .expect(201);
    const note = await http()
      .get(`/articles/${(created.body as { id: number }).id}`)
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
    await http()
      .post(`/articles/${source.id}/slides`)
      .set(auth(other))
      .expect(404);
    expect(gemini).not.toHaveBeenCalled();
  });

  it('não cria nota quando a resposta vem cortada', async () => {
    const source = await lesson('texto');
    gemini.mockResolvedValue(reply('# pela metade', 'MAX_TOKENS'));
    await http()
      .post(`/articles/${source.id}/slides`)
      .set(auth(owner))
      .expect(502);
  });
});
