import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { auth, createApp, createUser, TestUser } from './helpers/app';

describe('Notas (e2e)', () => {
  let app: NestExpressApplication;
  let me: TestUser;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object) =>
    http().post(path).set(auth(me)).send(body);
  const get = (path: string) => http().get(path).set(auth(me));

  beforeAll(async () => {
    app = await createApp();
    me = await createUser(app, 'notes');
  });
  afterAll(() => app.close());

  it('cria nota, gera slug e valida o corpo', async () => {
    const res = await post('/articles', {
      title: 'Índices no SQL',
      content: '# Índices\nUm índice acelera buscas.',
    }).expect(201);
    expect(res.body).toMatchObject({
      slug: 'indices-no-sql',
      status: 'active',
    });
    expect(res.body.userId).toBeUndefined();

    await post('/articles', { title: '', content: 'x' }).expect(400);
    await post('/articles', { title: 'x', content: 'x', extra: 1 }).expect(400);
  });

  it('wikilinks: backlinks, links de saída e grafo; link para nota inexistente fica pendente', async () => {
    const target = await post('/articles', {
      title: 'JOINs',
      content: 'Combina tabelas.',
      aliases: ['join'],
    }).expect(201);
    const source = await post('/articles', {
      title: 'Consultas',
      content: 'Veja [[JOINs]], [[join]] e [[Nota Que Não Existe]].',
    }).expect(201);

    const backlinks = await get(`/articles/${target.body.id}/backlinks`).expect(
      200,
    );
    expect(
      (backlinks.body as { note: { id: number } }[]).map((b) => b.note.id),
    ).toContain(source.body.id);

    const links = await get(`/articles/${source.body.id}/links`).expect(200);
    const unresolved = (
      links.body as { targetTitle?: string; resolved?: boolean }[]
    ).filter((l) => l.resolved === false);
    expect(unresolved.length).toBeGreaterThanOrEqual(1);

    const graph = await get('/graph').expect(200);
    expect(graph.body.nodes.length).toBeGreaterThanOrEqual(2);
    expect(graph.body.edges.length).toBeGreaterThanOrEqual(1);

    // Renomear o alvo mantém a ligação (relink pelo novo título/alias).
    await http()
      .patch(`/articles/${target.body.id}`)
      .set(auth(me))
      .send({ title: 'Junções' })
      .expect(200);
  });

  it('busca devolve trecho destacado e tags hierárquicas filtram por prefixo', async () => {
    const tag = await post('/tags', {
      name: 'SQL',
      slug: 'estudo/banco-de-dados/sql',
    }).expect(201);
    await post('/articles', {
      title: 'Normalização',
      content: 'A terceira forma normal elimina dependências transitivas.',
      tagIds: [tag.body.id],
    }).expect(201);

    const search = await get('/search?q=transitivas').expect(200);
    const hit = JSON.stringify(search.body);
    expect(hit).toContain('Normalização');
    expect(hit).toContain('⟪');

    const tree = await get('/tags/tree').expect(200);
    expect(JSON.stringify(tree.body)).toContain('banco-de-dados');

    const byPrefix = await get('/articles?tag=estudo').expect(200);
    expect(byPrefix.body.data.map((n: { title: string }) => n.title)).toContain(
      'Normalização',
    );
  });

  it('lixeira: apagar, listar, restaurar e apagar de vez', async () => {
    const note = await post('/articles', {
      title: 'Temporária',
      content: 'x',
    }).expect(201);
    await http().delete(`/articles/${note.body.id}`).set(auth(me)).expect(204);
    await get(`/articles/${note.body.id}`).expect(404);

    const trash = await get('/articles/trash').expect(200);
    expect(trash.body.data.map((n: { id: number }) => n.id)).toContain(
      note.body.id,
    );

    await post(`/articles/${note.body.id}/restore`, {}).expect(201);
    await get(`/articles/${note.body.id}`).expect(200);

    await http().delete(`/articles/${note.body.id}`).set(auth(me)).expect(204);
    await http()
      .delete(`/articles/${note.body.id}/permanent`)
      .set(auth(me))
      .expect(204);
    await post(`/articles/${note.body.id}/restore`, {}).expect(404);
  });

  it('versões: guarda o histórico e restaura uma versão antiga', async () => {
    const note = await post('/articles', {
      title: 'Versionada',
      content: 'versão 1',
    }).expect(201);
    await http()
      .patch(`/articles/${note.body.id}`)
      .set(auth(me))
      .send({ content: 'versão 2' })
      .expect(200);

    const versions = await get(`/articles/${note.body.id}/versions`).expect(
      200,
    );
    const list = (versions.body.data ?? versions.body) as { id: number }[];
    expect(list.length).toBeGreaterThanOrEqual(1);

    await post(
      `/articles/${note.body.id}/versions/${list[list.length - 1].id}/restore`,
      {},
    ).expect((res) => expect([200, 201]).toContain(res.status));
  });

  it('captura rápida cai na caixa de entrada e o diário é idempotente', async () => {
    const capture = await post('/articles/capture', {
      content: 'ideia solta sobre cache',
    }).expect(201);
    expect(capture.body.status).toBe('inbox');

    const a = await post('/daily/today', {});
    const b = await post('/daily/today', {});
    expect([200, 201]).toContain(a.status);
    expect(b.body.id).toBe(a.body.id);
  });
});
