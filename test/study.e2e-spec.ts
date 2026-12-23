import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { auth, createApp, createUser, TestUser } from './helpers/app';

describe('Estudo (e2e)', () => {
  let app: NestExpressApplication;
  let me: TestUser;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object) =>
    http().post(path).set(auth(me)).send(body);
  const get = (path: string) => http().get(path).set(auth(me));

  beforeAll(async () => {
    app = await createApp();
    me = await createUser(app, 'study');
  });
  afterAll(() => app.close());

  it('Pomodoro com topicId alimenta focusMinutes do plano', async () => {
    const plan = await post('/study-plans', {
      title: 'SQL',
      topics: [{ title: 'JOINs', estimatedMinutes: 120 }],
    }).expect(201);
    const full = await get(`/study-plans/${plan.body.id}`).expect(200);
    const topicId = (full.body.topics as { id: number }[])[0].id;

    const start = new Date(Date.now() - 25 * 60_000).toISOString();
    await post('/pomodoro/sessions', {
      type: 'focus',
      startedAt: start,
      endedAt: new Date().toISOString(),
      plannedSeconds: 1500,
      completed: true,
      topicId,
    }).expect(201);

    const after = await get(`/study-plans/${plan.body.id}`).expect(200);
    expect(after.body.topics[0].focusMinutes).toBeGreaterThanOrEqual(24);
    expect(after.body.progress.focusMinutes).toBeGreaterThanOrEqual(24);
  });

  it('flashcards: fila, revisão muda o agendamento e some da fila', async () => {
    const card = await post('/flashcards', {
      front: 'O que é um índice?',
      back: 'Estrutura de busca',
    }).expect(201);

    const queue = await get('/flashcards/queue').expect(200);
    expect(JSON.stringify(queue.body)).toContain('O que é um índice?');

    const review = await post(`/flashcards/${card.body.id}/review`, {
      grade: 'good',
    }).expect((res) => expect([200, 201]).toContain(res.status));
    expect(JSON.stringify(review.body)).toMatch(/dueOn/);

    const after = await get('/flashcards/queue').expect(200);
    expect(JSON.stringify(after.body)).not.toContain('O que é um índice?');

    await post(`/flashcards/${card.body.id}/review`, {
      grade: 'invalida',
    }).expect(400);
  });

  it('cards gerados da nota (Pergunta :: Resposta)', async () => {
    const note = await post('/articles', {
      title: 'Cards',
      content: 'Qual a capital? :: Brasília\nOutra pergunta :: Outra resposta',
    }).expect(201);
    const res = await post(`/flashcards/from-note/${note.body.id}`, {}).expect(
      201,
    );
    expect(JSON.stringify(res.body)).toMatch(/2|created/);
  });

  it('revisão do dia e estatísticas respondem', async () => {
    await get('/review/today').expect(200);
    const stats = await get('/stats/study').expect(200);
    expect(stats.body).toBeDefined();
    await get('/flashcards/stats').expect(200);
  });
});
