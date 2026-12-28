import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { auth, createApp, createUser, ownerOf, TestUser } from './helpers/app';

describe('MCP (e2e)', () => {
  let app: NestExpressApplication;
  let owner: TestUser;
  let other: TestUser;
  const http = () => request(app.getHttpServer());

  const rpc = (method: string, params: object = {}) =>
    http()
      .post('/mcp')
      .set('x-api-key', process.env.MCP_API_KEY!)
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method, params });

  const call = async (name: string, args: object) => {
    const res = await rpc('tools/call', { name, arguments: args }).expect(200);
    const result = res.body.result as {
      content: { text: string }[];
      isError?: boolean;
    };
    return { text: result.content[0].text, isError: result.isError ?? false };
  };

  beforeAll(async () => {
    app = await createApp();
    await createUser(app, 'mcp');
    owner = await ownerOf(app);
    other = await createUser(app, 'mcp-other');
  });
  afterAll(async () => {
    await app.close();
  });

  it('recusa sem chave, com chave errada e com token de usuário', async () => {
    await http().post('/mcp').send({}).expect(401);
    await http().post('/mcp').set('x-api-key', 'errada').send({}).expect(401);
    await http().post('/mcp').set(auth(owner)).send({}).expect(401);
  });

  it('só aceita POST', async () => {
    await http()
      .get('/mcp')
      .set('x-api-key', process.env.MCP_API_KEY!)
      .expect(405);
  });

  it('se apresenta e lista exatamente as três ferramentas', async () => {
    const init = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'e2e', version: '1' },
    }).expect(200);
    expect(init.body.result.serverInfo.name).toBe('base-de-conhecimento');

    const list = await rpc('tools/list').expect(200);
    const names = (list.body.result.tools as { name: string }[]).map(
      (tool) => tool.name,
    );
    expect(names.sort()).toEqual(['capture_note', 'read_note', 'search_notes']);
  });

  it('salva como aula quando pedido', async () => {
    const created = await call('capture_note', {
      title: `Aula ditada ${Date.now()}`,
      content: 'Conteúdo.',
      kind: 'aula',
    });
    const id = Number(/id (\d+)/.exec(created.text)![1]);
    const note = await http()
      .get(`/articles/${id}`)
      .set(auth(owner))
      .expect(200);
    expect(note.body).toMatchObject({ source: 'n8n', status: 'inbox' });
  });

  it('captura na inbox do dono, acha com uma frase e lê', async () => {
    const word = `zircônio${Date.now()}`;
    const created = await call('capture_note', {
      title: `Nota ${word}`,
      content: `Anotação sobre ${word}.`,
    });
    expect(created.isError).toBe(false);
    const id = Number(/id (\d+)/.exec(created.text)![1]);

    const note = await http()
      .get(`/articles/${id}`)
      .set(auth(owner))
      .expect(200);
    expect(note.body.status).toBe('inbox');

    // Frase com palavras que não estão na nota: cai na busca por qualquer termo.
    const found = await call('search_notes', {
      query: `o que anotei ontem sobre ${word}?`,
    });
    expect(found.text).toContain(`"id": ${id}`);

    const read = await call('read_note', { id });
    expect(read.text).toContain(`Anotação sobre ${word}.`);
  });

  it('não enxerga notas de outro usuário', async () => {
    const word = `obsidiana${Date.now()}`;
    const note = await http()
      .post('/articles')
      .set(auth(other))
      .send({ title: word, content: word })
      .expect(201);

    expect((await call('search_notes', { query: word })).text).toBe(
      'Nenhuma nota encontrada.',
    );
    const read = await call('read_note', { id: note.body.id });
    expect(read.isError).toBe(true);
    expect(read.text).not.toContain(word);
  });
});
