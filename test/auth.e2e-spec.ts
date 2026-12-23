import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { auth, createApp, createUser, TestUser } from './helpers/app';

describe('Auth (e2e)', () => {
  let app: NestExpressApplication;
  let user: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    user = await createUser(app, 'auth');
  });
  afterAll(() => app.close());

  it('rotas protegidas exigem token', async () => {
    await http().get('/articles').expect(401);
    await http()
      .get('/articles')
      .set('Authorization', 'Bearer lixo')
      .expect(401);
    await http().get('/articles').set(auth(user)).expect(200);
  });

  it('health é público e não vaza detalhes de erro', async () => {
    const live = await http().get('/health/live').expect(200);
    expect(live.body).toEqual({ status: 'ok' });
    const health = await http().get('/health').expect(200);
    expect(health.body).toMatchObject({
      db: { ok: true },
      migrationsPending: false,
    });
    expect(live.headers['x-request-id']).toBeDefined();
  });

  it('login, refresh com rotação, reuso derruba a sessão, logout', async () => {
    // Máximo de 5 logins por minuto: este teste usa 2.
    await http()
      .post('/auth/login')
      .send({ email: user.email, password: 'errada' })
      .expect(401);

    const login = await http()
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(200);
    expect(login.body).toMatchObject({ token_type: 'Bearer', expires_in: 900 });
    const first = login.body.refresh_token as string;

    await http()
      .get('/articles')
      .set('Authorization', `Bearer ${login.body.access_token}`)
      .expect(200);

    const refreshed = await http()
      .post('/auth/refresh')
      .send({ refresh_token: first })
      .expect(200);
    const second = refreshed.body.refresh_token as string;
    expect(second).not.toBe(first);

    // Reapresentar o antigo logo após a troca só é recusado (duas abas)...
    await http()
      .post('/auth/refresh')
      .send({ refresh_token: first })
      .expect(401);
    // ...e o novo continua valendo.
    const third = await http()
      .post('/auth/refresh')
      .send({ refresh_token: second })
      .expect(200);

    await http()
      .post('/auth/logout')
      .send({ refresh_token: third.body.refresh_token })
      .expect(204);
    await http()
      .post('/auth/refresh')
      .send({ refresh_token: third.body.refresh_token })
      .expect(401);
    // Logout é idempotente.
    await http()
      .post('/auth/logout')
      .send({ refresh_token: 'qualquer-coisa' })
      .expect(204);
  });

  it('logout-all encerra todas as sessões', async () => {
    const other = await createUser(app, 'logoutall');
    const login = await http()
      .post('/auth/login')
      .send({ email: other.email, password: other.password })
      .expect(200);
    await http().post('/auth/logout-all').set(auth(other)).expect(204);
    await http()
      .post('/auth/refresh')
      .send({ refresh_token: login.body.refresh_token })
      .expect(401);
  });

  it('refresh sem corpo válido é 400', async () => {
    await http().post('/auth/refresh').send({}).expect(400);
  });
});
