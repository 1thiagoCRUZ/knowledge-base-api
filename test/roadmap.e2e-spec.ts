import { NestExpressApplication } from '@nestjs/platform-express';
import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';
import { auth, createApp, createUser, ownerOf, TestUser } from './helpers/app';

interface Next {
  topic: { id: number; title: string } | null;
  plan?: { id: number; title: string };
  previous?: string[];
}

describe('Roteiro e aulas pela IA (e2e)', () => {
  let app: NestExpressApplication;
  let owner: TestUser;
  let other: TestUser;
  const http = () => request(app.getHttpServer());
  const key = () => ({ 'X-API-Key': process.env.N8N_API_KEY! });

  const createPlan = async (user: TestUser, body: object) =>
    (await http().post('/study-plans').set(auth(user)).send(body).expect(201))
      .body.id as number;
  const pending = async () =>
    (
      await http()
        .get('/integrations/n8n/roadmaps/pending')
        .set(key())
        .expect(200)
    ).body.plan as { id: number; title: string } | null;
  const next = async () =>
    (await http().get('/integrations/n8n/lessons/next').set(key()).expect(200))
      .body as Next;
  const lesson = (topicId: number) => ({
    externalId: `topic-${topicId}`,
    topicId,
    title: `Aula ${topicId}`,
    content: 'Conteúdo',
    category: 'Estudos',
  });

  let n8n: Server;
  const notices: { key?: string; body: unknown }[] = [];
  const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

  beforeAll(async () => {
    n8n = createServer((req: IncomingMessage, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        notices.push({
          key: req.headers['x-api-key'] as string,
          body: JSON.parse(raw),
        });
        res.end();
      });
    });
    await new Promise<void>((resolve) => n8n.listen(0, '127.0.0.1', resolve));
    const { port } = n8n.address() as AddressInfo;
    process.env.N8N_WEBHOOK_URL = `http://127.0.0.1:${port}/webhook`;
    app = await createApp();
    await createUser(app, 'roadmap');
    owner = await ownerOf(app);
    other = await createUser(app, 'roadmap-other');
    // Planos da IA que outros testes tenham deixado não podem passar na frente.
    const plans = await http().get('/study-plans').set(auth(owner)).expect(200);
    for (const plan of plans.body as { id: number }[]) {
      await http()
        .patch(`/study-plans/${plan.id}`)
        .set(auth(owner))
        .send({ aiEnabled: false })
        .expect(200);
    }
  });
  afterAll(async () => {
    await app.close();
    process.env.N8N_WEBHOOK_URL = '';
    n8n.close();
  });

  it('exige a chave', async () => {
    await http().get('/integrations/n8n/roadmaps/pending').expect(401);
    await http().get('/integrations/n8n/lessons/next').expect(401);
    await http().post('/integrations/n8n/roadmaps/1').send({}).expect(401);
  });

  it('ignora planos sem a IA ligada e de outros usuários', async () => {
    await createPlan(owner, { title: 'Manual' });
    await createPlan(other, { title: 'De outra pessoa', aiEnabled: true });
    expect(await pending()).toBeNull();
    expect((await next()).topic).toBeNull();
  });

  it('avisa o n8n só quando um plano da IA fica sem roteiro', async () => {
    notices.length = 0;
    await createPlan(other, { title: 'Sem IA' });
    await createPlan(other, {
      title: 'Já tem tópicos',
      aiEnabled: true,
      topics: [{ title: 'a' }],
    });
    await settle();
    expect(notices).toEqual([]);

    const planId = await createPlan(other, { title: 'Liga depois' });
    const enable = () =>
      http()
        .patch(`/study-plans/${planId}`)
        .set(auth(other))
        .send({ aiEnabled: true })
        .expect(200);
    await enable();
    await enable();
    await settle();
    expect(notices).toEqual([
      {
        key: process.env.N8N_API_KEY,
        body: { event: 'roadmap.pending', planId },
      },
    ]);
  });

  it('monta o roteiro uma vez e entrega uma aula por tópico, em ordem', async () => {
    const planId = await createPlan(owner, {
      title: 'Aprender Redis',
      aiEnabled: true,
    });
    expect(await pending()).toMatchObject({ id: planId });

    const body = {
      topics: [
        { title: 'Estruturas', module: 'Base', estimatedMinutes: 60 },
        { title: 'Persistência', module: 'Base' },
      ],
    };
    await http()
      .post(`/integrations/n8n/roadmaps/${planId}`)
      .set(key())
      .send(body)
      .expect(201);
    expect(await pending()).toBeNull();
    await http()
      .post(`/integrations/n8n/roadmaps/${planId}`)
      .set(key())
      .send(body)
      .expect(409);

    const first = await next();
    expect(first).toMatchObject({
      plan: { id: planId },
      topic: { title: 'Estruturas' },
      previous: [],
    });
    const sent = await http()
      .post('/integrations/n8n/lessons')
      .set(key())
      .send(lesson(first.topic!.id))
      .expect(201);

    const detail = await http()
      .get(`/study-plans/${planId}`)
      .set(auth(owner))
      .expect(200);
    expect(detail.body.topics[0].articleId).toBe(sent.body.id);

    const second = await next();
    expect(second).toMatchObject({
      topic: { title: 'Persistência' },
      previous: ['Estruturas'],
    });
    await http()
      .post('/integrations/n8n/lessons')
      .set(key())
      .send(lesson(second.topic!.id))
      .expect(201);
    expect((await next()).topic).toBeNull();
  });

  it('não liga aula a tópico de outro usuário nem cria a nota', async () => {
    const planId = await createPlan(other, {
      title: 'Alheio',
      topics: [{ title: 'Segredo' }],
    });
    const detail = await http()
      .get(`/study-plans/${planId}`)
      .set(auth(other))
      .expect(200);
    const topicId = detail.body.topics[0].id as number;

    await http()
      .post('/integrations/n8n/lessons')
      .set(key())
      .send(lesson(topicId))
      .expect(404);
    await http()
      .post(`/integrations/n8n/roadmaps/${planId}`)
      .set(key())
      .send({ topics: [{ title: 'x' }] })
      .expect(404);
    const notes = await http()
      .get('/articles')
      .query({ search: `Aula ${topicId}` })
      .set(auth(owner))
      .expect(200);
    expect(
      (notes.body.data as { title: string }[]).map((n) => n.title),
    ).not.toContain(`Aula ${topicId}`);
  });
});
