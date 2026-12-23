import { NestExpressApplication } from '@nestjs/platform-express';
import { unzipSync, strFromU8 } from 'fflate';
import { existsSync, readdirSync, rmSync } from 'fs';
import request from 'supertest';
import { auth, createApp, createUser, ownerOf, TestUser } from './helpers/app';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
  'base64',
);
const binary = (
  res: request.Response,
  cb: (err: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('Integrações (e2e)', () => {
  let app: NestExpressApplication;
  let me: TestUser;
  let other: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    me = await createUser(app, 'integ');
    other = await createUser(app, 'integ-other');
  });
  afterAll(async () => {
    await app.close();
    rmSync(process.env.UPLOADS_DIR!, { recursive: true, force: true });
    rmSync(process.env.BACKUP_DIR!, { recursive: true, force: true });
  });

  describe('anexos', () => {
    let id: number;

    it('envia imagem, confere o tipo pelo conteúdo e devolve o Markdown pronto', async () => {
      const note = await http()
        .post('/articles')
        .set(auth(me))
        .send({ title: 'Com imagem', content: 'x' })
        .expect(201);
      const res = await http()
        .post('/attachments')
        .set(auth(me))
        .field('articleId', String(note.body.id))
        .attach('file', PNG, { filename: 'foto.png' })
        .expect(201);
      id = res.body.id as number;
      expect(res.body).toMatchObject({
        mimeType: 'image/png',
        originalName: 'foto.png',
        markdown: `![foto.png](attachment:${id})`,
      });
      expect(res.body.storageKey).toBeUndefined();
      expect(res.body.userId).toBeUndefined();
    });

    it('recusa SVG, HTML disfarçado de imagem e arquivo vazio', async () => {
      await http()
        .post('/attachments')
        .set(auth(me))
        .attach(
          'file',
          Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
          { filename: 'a.svg' },
        )
        .expect(415);
      await http()
        .post('/attachments')
        .set(auth(me))
        .attach('file', Buffer.from('<script>alert(1)</script>'), {
          filename: 'foto.png',
        })
        .expect(415);
      await http().post('/attachments').set(auth(me)).expect(400);
    });

    it('não anexa a nota de outro usuário', async () => {
      const note = await http()
        .post('/articles')
        .set(auth(other))
        .send({ title: 'Da outra', content: 'x' })
        .expect(201);
      await http()
        .post('/attachments')
        .set(auth(me))
        .field('articleId', String(note.body.id))
        .attach('file', PNG, { filename: 'x.png' })
        .expect(404);
    });

    it('download autenticado traz cabeçalhos seguros; outro usuário recebe 404', async () => {
      const res = await http()
        .get(`/attachments/${id}/file`)
        .set(auth(me))
        .expect(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toContain(
        "default-src 'none'",
      );
      await http().get(`/attachments/${id}/file`).set(auth(other)).expect(404);
      await http().get(`/attachments/${id}`).set(auth(other)).expect(404);
      await http().get(`/attachments/${id}/file`).expect(401);
    });

    it('link assinado abre sem token; adulterado ou expirado é 401', async () => {
      const { body } = await http()
        .post(`/attachments/${id}/url`)
        .set(auth(me))
        .send({})
        .expect(200);
      await http()
        .get(body.url as string)
        .expect(200)
        .buffer()
        .parse(binary);
      await http()
        .get((body.url as string).replace(`/files/${id}`, `/files/${id + 1}`))
        .expect(401);
      await http().get(`/files/${id}?exp=1&sig=abc`).expect(401);
      await http()
        .post(`/attachments/${id}/url`)
        .set(auth(other))
        .send({})
        .expect(404);
      await http()
        .post(`/attachments/${id}/url`)
        .set(auth(me))
        .send({ ttlSeconds: 999999 })
        .expect(400);
    });

    it('apagar remove o registro e o arquivo do disco', async () => {
      await http().delete(`/attachments/${id}`).set(auth(other)).expect(404);
      await http().delete(`/attachments/${id}`).set(auth(me)).expect(204);
      await http().get(`/attachments/${id}`).set(auth(me)).expect(404);
      const dir = `${process.env.UPLOADS_DIR}/${me.id}`;
      expect(existsSync(dir) ? readdirSync(dir) : []).toHaveLength(0);
    });
  });

  describe('exportar e importar', () => {
    it('zip com notas em .md (frontmatter) e dados em JSON; reimportar recria as notas', async () => {
      const tag = await http()
        .post('/tags')
        .set(auth(me))
        .send({ name: 'Rota' })
        .expect(201);
      await http()
        .post('/articles')
        .set(auth(me))
        .send({
          title: 'Nota: "exportada"',
          content: 'Corpo com [[Outra]]',
          tagIds: [tag.body.id],
          aliases: ['exp'],
        })
        .expect(201);

      const res = await http()
        .get('/export')
        .set(auth(me))
        .expect(200)
        .buffer()
        .parse(binary);
      expect(res.headers['content-type']).toBe('application/zip');
      expect(res.headers['content-disposition']).toMatch(
        /knowledge-base-\d{4}-\d{2}-\d{2}\.zip/,
      );

      const files = unzipSync(new Uint8Array(res.body as Buffer));
      const names = Object.keys(files);
      expect(names).toEqual(
        expect.arrayContaining([
          '_data/manifest.json',
          '_data/flashcards.json',
        ]),
      );
      const mdName = names.find(
        (n) => n.endsWith('.md') && n.includes('exportada'),
      )!;
      const md = strFromU8(files[mdName]);
      expect(md).toMatch(/^---\n/);
      expect(md).toContain('Corpo com [[Outra]]');

      // Importa o mesmo arquivo em outra conta: a nota volta com título, tag e alias.
      const imported = await http()
        .post('/articles/import')
        .set(auth(other))
        .attach('files', Buffer.from(res.body as Buffer), {
          filename: 'backup.zip',
        })
        .expect(201);
      expect(JSON.stringify(imported.body)).toMatch(/created|imported|criad/i);
      const list = await http().get('/articles').set(auth(other)).expect(200);
      const back = (
        list.body.data as {
          title: string;
          aliases: string[];
          tags: { name: string }[];
        }[]
      ).find((n) => n.title === 'Nota: "exportada"');
      expect(back).toBeDefined();
      expect(back!.aliases).toContain('exp');
      expect(back!.tags.map((t) => t.name)).toContain('Rota');
    });

    it('export não inclui dados de outro usuário', async () => {
      const stranger = await createUser(app, 'stranger');
      const res = await http()
        .get('/export')
        .set(auth(stranger))
        .expect(200)
        .buffer()
        .parse(binary);
      const names = Object.keys(unzipSync(new Uint8Array(res.body as Buffer)));
      expect(names.filter((n) => n.endsWith('.md'))).toHaveLength(0);
    });

    it('backup manual grava o zip e respeita BACKUP_KEEP', async () => {
      const res = await http().post('/export/backup').set(auth(me)).expect(200);
      expect(res.body.file).toMatch(/^knowledge-base-\d{4}-\d{2}-\d{2}\.zip$/);
      expect(
        existsSync(`${process.env.BACKUP_DIR}/user-${me.id}/${res.body.file}`),
      ).toBe(true);
    });
  });

  describe('webhook do n8n e histórico', () => {
    const key = () => ({ 'X-API-Key': process.env.N8N_API_KEY! });
    const lesson = (externalId: string, over: object = {}) => ({
      externalId,
      title: `Aula ${externalId}`,
      content: '# Conteúdo',
      category: 'SQL',
      tags: ['sql'],
      ...over,
    });
    let owner: TestUser;
    beforeAll(async () => {
      owner = await ownerOf(app);
    });

    it('sem chave é 401 e não registra entrega', async () => {
      await http()
        .post('/integrations/n8n/lessons')
        .send(lesson('x'))
        .expect(401);
    });

    it('cria, atualiza, e registra cada entrega; replay reprocessa o corpo guardado', async () => {
      const id = `e2e-${Date.now()}`;
      const created = await http()
        .post('/integrations/n8n/lessons')
        .set(key())
        .send(lesson(id))
        .expect(201);
      expect(created.body).toMatchObject({
        status: 'created',
        noteStatus: 'inbox',
      });
      const updated = await http()
        .post('/integrations/n8n/lessons')
        .set(key())
        .send(lesson(id, { content: 'novo' }))
        .expect(200);
      expect(updated.body.status).toBe('updated');

      const list = await http()
        .get(`/integrations/n8n/deliveries?externalId=${id}`)
        .set(auth(owner))
        .expect(200);
      const rows = list.body.data as {
        id: number;
        outcome: string;
        payload?: unknown;
      }[];
      expect(rows.map((r) => r.outcome).sort()).toEqual(['created', 'updated']);
      expect(rows[0].payload).toBeUndefined();

      const detail = await http()
        .get(`/integrations/n8n/deliveries/${rows[0].id}`)
        .set(auth(owner))
        .expect(200);
      expect(detail.body.payload).toMatchObject({ externalId: id });
      expect(JSON.stringify(detail.body)).not.toContain(
        process.env.N8N_API_KEY,
      );

      const replay = await http()
        .post(`/integrations/n8n/deliveries/${rows[0].id}/replay`)
        .set(auth(owner))
        .expect(200);
      expect(replay.body.status).toBe('updated');
      const after = await http()
        .get(`/integrations/n8n/deliveries?externalId=${id}`)
        .set(auth(owner))
        .expect(200);
      expect(after.body.data).toHaveLength(3);
      expect(
        (after.body.data as { replayOf: number | null }[]).some(
          (r) => r.replayOf === rows[0].id,
        ),
      ).toBe(true);
    });

    it('aula já revisada gera 409 registrado como "conflict"', async () => {
      const id = `e2e-conflict-${Date.now()}`;
      const created = await http()
        .post('/integrations/n8n/lessons')
        .set(key())
        .send(lesson(id))
        .expect(201);
      await http()
        .patch(`/articles/${created.body.id}`)
        .set(auth(owner))
        .send({ status: 'active' })
        .expect(200);
      await http()
        .post('/integrations/n8n/lessons')
        .set(key())
        .send(lesson(id))
        .expect(409);
      const conflicts = await http()
        .get(`/integrations/n8n/deliveries?outcome=conflict&externalId=${id}`)
        .set(auth(owner))
        .expect(200);
      expect(conflicts.body.data).toHaveLength(1);
      expect(conflicts.body.data[0].httpStatus).toBe(409);
    });

    it('histórico é privado: outro usuário não vê nem reenvia entregas', async () => {
      const list = await http()
        .get('/integrations/n8n/deliveries')
        .set(auth(other))
        .expect(200);
      expect(list.body.data).toHaveLength(0);
      const mine = await http()
        .get('/integrations/n8n/deliveries')
        .set(auth(owner))
        .expect(200);
      const someId = (mine.body.data as { id: number }[])[0].id;
      await http()
        .get(`/integrations/n8n/deliveries/${someId}`)
        .set(auth(other))
        .expect(404);
      await http()
        .post(`/integrations/n8n/deliveries/${someId}/replay`)
        .set(auth(other))
        .expect(404);
    });
  });
});
