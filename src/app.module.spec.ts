// Garante que o app monta (injeção de dependências e rotas) sem precisar de banco:
// o DataSource é trocado por um stub e nenhuma query roda.
jest.mock('./database/data-source', () => ({
  dataSourceOptions: { type: 'postgres', entities: [] },
}));

// Antes dos imports: o AppModule valida o ambiente assim que é carregado, e o CI
// não tem .env.
Object.assign(process.env, {
  JWT_SECRET: 'x'.repeat(48),
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_USER: 'x',
  DB_PASSWORD: 'x',
  DB_NAME: 'x',
});

import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';

interface RouterLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

describe('AppModule', () => {
  it('resolve todas as dependências e registra as rotas principais', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useValue({
        options: { type: 'postgres' },
        getRepository: () => ({}),
        manager: {},
        entityMetadatas: [],
        isInitialized: true,
        destroy: () => undefined,
      })
      .compile();
    const app = moduleRef.createNestApplication();
    await app.init();

    const instance = app.getHttpAdapter().getInstance() as {
      router?: { stack: RouterLayer[] };
      _router?: { stack: RouterLayer[] };
    };
    const routes = (instance.router ?? instance._router)!.stack
      .filter((layer) => layer.route)
      .map(
        (layer) =>
          `${Object.keys(layer.route!.methods)[0].toUpperCase()} ${layer.route!.path}`,
      );

    expect(routes).toEqual(
      expect.arrayContaining([
        'POST /articles/capture',
        'POST /auth/refresh',
        'POST /auth/logout',
        'POST /auth/logout-all',
        'GET /integrations/n8n/deliveries',
        'POST /integrations/n8n/deliveries/:id/replay',
        'POST /attachments',
        'GET /files/:id',
        'GET /export',
        'POST /export/backup',
        'GET /health/live',
        'POST /articles/import',
        'GET /articles/:id/backlinks',
        'GET /graph',
        'GET /tags/tree',
        'POST /daily/today',
        'GET /search',
        'GET /flashcards/queue',
        'POST /flashcards/:id/review',
        'GET /review/today',
        'GET /stats/study',
      ]),
    );
    await app.close();
  });
});
