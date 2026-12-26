import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { auth, createApp, createUser, TestUser } from './helpers/app';

/** [o que está escrito na nota, o que se pesquisa] */
const CASES: [string, string][] = [
  ['JOINs', 'join'],
  ['JOIN', 'joins'],
  ['queries', 'query'],
  ['APIs', 'api'],
  ['índices', 'indice'],
  ['coerção', 'coercao'],
  ['funções', 'função'],
  ['função', 'funcoes'],
  ['botões', 'botao'],
  ['normalizações', 'normalizacao'],
  ['animais', 'animal'],
  ['papel', 'papéis'],
  ['variáveis', 'variavel'],
  ['itens', 'item'],
];

describe('Busca: variações de palavras (e2e)', () => {
  let app: NestExpressApplication;
  let me: TestUser;
  const http = () => request(app.getHttpServer());

  const titlesFor = async (search: string) => {
    const res = await http()
      .get('/articles')
      .query({ search, limit: 100 })
      .set(auth(me))
      .expect(200);
    return (res.body.data as { title: string; snippet: string }[]).map(
      (note) => note.title,
    );
  };

  beforeAll(async () => {
    app = await createApp();
    me = await createUser(app, 'search');
    for (const [index, [written]] of CASES.entries()) {
      await http()
        .post('/articles')
        .set(auth(me))
        .send({ title: `Caso ${index}`, content: `Sobre ${written} aqui.` })
        .expect(201);
    }
  });
  afterAll(async () => {
    await app.close();
  });

  it.each(CASES.map(([written, search], index) => [search, written, index]))(
    'pesquisando "%s" acha "%s"',
    async (search, _written, index) => {
      expect(await titlesFor(search)).toContain(`Caso ${index}`);
    },
  );

  it('não traz palavras diferentes', async () => {
    expect(await titlesFor('joinha')).toEqual([]);
    expect(await titlesFor('mal')).toEqual([]);
  });

  it('destaca o plural em inglês no trecho', async () => {
    const res = await http()
      .get('/articles')
      .query({ search: 'query' })
      .set(auth(me))
      .expect(200);
    expect(res.body.data[0].snippet).toContain('⟪queries⟫');
  });

  it('vale também para a busca geral e para os tópicos de estudo', async () => {
    await http()
      .post('/study-plans')
      .set(auth(me))
      .send({ title: 'Plano', topics: [{ title: 'Funções e JOINs' }] })
      .expect(201);
    const res = await http()
      .get('/search')
      .query({ q: 'funcao join' })
      .set(auth(me))
      .expect(200);
    expect(JSON.stringify(res.body)).toContain('Funções e JOINs');
  });
});
