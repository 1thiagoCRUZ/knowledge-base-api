import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { auth, createApp, createUser, TestUser } from './helpers/app';

/** Cada recurso criado por "alice" tem de ser invisível e intocável para "bob" (404, nunca 403 nem dado). */
describe('Isolamento entre usuários (e2e)', () => {
  let app: NestExpressApplication;
  let alice: TestUser;
  let bob: TestUser;
  const http = () => request(app.getHttpServer());
  const as = (
    u: TestUser,
    method: 'get' | 'post' | 'patch' | 'delete' | 'put',
    path: string,
  ) => http()[method](path).set(auth(u));

  const ids: Record<string, number> = {};

  beforeAll(async () => {
    app = await createApp();
    alice = await createUser(app, 'alice');
    bob = await createUser(app, 'bob');

    const create = async (key: string, path: string, body: object) => {
      const res = await as(alice, 'post', path).send(body).expect(201);
      ids[key] = res.body.id as number;
    };
    await create('article', '/articles', {
      title: 'Segredo da Alice',
      content: 'conteúdo privado',
    });
    await create('category', '/categories', { name: 'Privada' });
    await create('tag', '/tags', { name: 'privada' });
    await create('plan', '/study-plans', {
      title: 'Plano da Alice',
      topics: [{ title: 'Tópico A' }],
    });
    await create('card', '/flashcards', { front: 'P?', back: 'R' });
  });
  afterAll(() => app.close());

  it.each([
    ['get', 'article', '/articles/{article}'],
    ['patch', 'article', '/articles/{article}'],
    ['delete', 'article', '/articles/{article}'],
    ['get', 'article', '/articles/{article}/backlinks'],
    ['get', 'article', '/articles/{article}/versions'],
    ['get', 'category', '/categories/{category}'],
    ['patch', 'category', '/categories/{category}'],
    ['delete', 'category', '/categories/{category}'],
    ['get', 'tag', '/tags/{tag}'],
    ['delete', 'tag', '/tags/{tag}'],
    ['get', 'plan', '/study-plans/{plan}'],
    ['patch', 'plan', '/study-plans/{plan}'],
    ['delete', 'plan', '/study-plans/{plan}'],
    ['get', 'card', '/flashcards/{card}'],
    ['delete', 'card', '/flashcards/{card}'],
  ] as const)(
    '%s %s: %s é 404 para outro usuário',
    async (method, _key, template) => {
      const path = template.replace(/\{(\w+)\}/, (_m, key: string) =>
        String(ids[key]),
      );
      await as(bob, method, path)
        .send(method === 'get' ? undefined : {})
        .expect(404);
    },
  );

  it('revisar o card de outro usuário é 404', async () => {
    await as(bob, 'post', `/flashcards/${ids.card}/review`)
      .send({ grade: 'good' })
      .expect(404);
  });

  it('criar algo apontando para a nota de outro usuário é recusado', async () => {
    await as(bob, 'post', '/flashcards')
      .send({ front: 'x', back: 'y', articleId: ids.article })
      .expect(404);
    await as(bob, 'post', '/articles')
      .send({ title: 'Minha', content: 'x', categoryId: ids.category })
      .expect((res) => expect([400, 404]).toContain(res.status));
  });

  it('listas, busca e grafo de bob não mostram nada da alice', async () => {
    for (const path of [
      '/articles',
      '/flashcards',
      '/study-plans',
      '/categories',
      '/tags',
    ]) {
      const res = await as(bob, 'get', path).expect(200);
      expect(JSON.stringify(res.body)).not.toMatch(/Alice|privad/i);
    }
    const search = await as(bob, 'get', '/search?q=privado').expect(200);
    expect(JSON.stringify(search.body)).not.toContain('Segredo da Alice');
    const graph = await as(bob, 'get', '/graph').expect(200);
    expect(JSON.stringify(graph.body)).not.toContain('Segredo da Alice');
  });

  it('a nota continua intacta para a dona', async () => {
    const res = await as(alice, 'get', `/articles/${ids.article}`).expect(200);
    expect(res.body.title).toBe('Segredo da Alice');
  });
});
