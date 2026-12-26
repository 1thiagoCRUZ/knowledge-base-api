/**
 * `npm run start:dev`: sobe a API sem precisar de Postgres. Os dados ficam em
 * dev/data/db.json; para rodar as consultas, o arquivo é carregado num Postgres
 * em memória (PGlite) e regravado a cada mudança.
 *
 *   --reset   apaga o db.json e recria os dados de exemplo
 *
 * O banco do .env é ignorado neste modo.
 */
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import * as bcrypt from 'bcrypt';
import { ChildProcess, spawn } from 'child_process';
import 'dotenv/config';
import { rmSync } from 'fs';
import { AddressInfo, createServer } from 'net';
import { join } from 'path';
import type { DataSource } from 'typeorm';
import { JsonStore } from './json-store';
import { DEV_USER, seed } from './seed';

const DATA_DIR = join(__dirname, 'data');
const DB_FILE = process.env.DEV_DB_FILE ?? join(DATA_DIR, 'db.json');

const log = (message: string) => console.log(`[dev-db] ${message}`);

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/** Sem limite de tempo: a primeira compilação pode passar de um minuto. Se a API morrer, o script encerra. */
async function waitForApi(baseUrl: string): Promise<void> {
  for (;;) {
    try {
      if ((await fetch(`${baseUrl}/health/live`)).ok) return;
    } catch {
      // ainda compilando
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

let api: ChildProcess | undefined;

async function main() {
  if (process.argv.includes('--reset')) {
    rmSync(DB_FILE, { force: true });
  }

  const db = await PGlite.create();
  const dbPort = await freePort();
  const apiPort = process.env.PORT || '3000';

  // Sobrescreve o .env: neste modo nada toca no banco configurado lá.
  Object.assign(process.env, {
    DB_HOST: '127.0.0.1',
    DB_PORT: String(dbPort),
    DB_USER: 'postgres',
    DB_PASSWORD: 'postgres',
    DB_NAME: 'postgres',
    DB_SSL: 'false',
    DB_POOL_MAX: '5',
    PORT: apiPort,
    JWT_SECRET: 'dev-only-secret-'.padEnd(48, 'x'),
    N8N_API_KEY: 'dev-only-n8n-key-'.padEnd(40, 'x'),
    MCP_API_KEY: 'dev-only-mcp-key-'.padEnd(40, 'x'),
    UPLOADS_DIR: join(DATA_DIR, 'uploads'),
    BACKUP_DIR: join(DATA_DIR, 'backups'),
  });

  const server = new PGLiteSocketServer({
    db,
    host: '127.0.0.1',
    port: dbPort,
    maxConnections: 20,
  });
  await server.start();

  // Importado só agora porque o data-source lê process.env ao carregar.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: dataSource } = require('../src/database/data-source') as {
    default: DataSource;
  };
  await dataSource.initialize();
  await dataSource.runMigrations();
  await dataSource.destroy();

  const store = new JsonStore(db, DB_FILE);
  const existed = await store.load();
  if (!existed) {
    await db.query(
      'INSERT INTO "user" (name, email, password) VALUES ($1, $2, $3)',
      [DEV_USER.name, DEV_USER.email, await bcrypt.hash(DEV_USER.password, 10)],
    );
    await store.save();
  }
  log(`${existed ? 'Carregado' : 'Criado'}: ${DB_FILE}`);

  let saving = Promise.resolve();
  const save = () =>
    (saving = saving
      .then(() => store.save())
      .catch((error) => console.error('[dev-db] Falha ao salvar:', error)));
  const timer = setInterval(() => void save(), 1000);

  api = spawn(
    process.execPath,
    [require.resolve('@nestjs/cli/bin/nest.js'), 'start', '--watch'],
    { stdio: 'inherit', env: process.env },
  );

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    api?.kill();
    await save();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
  api.on('exit', () => void stop());

  const baseUrl = `http://127.0.0.1:${apiPort}`;
  await waitForApi(baseUrl);
  if (!existed) {
    await seed(baseUrl);
    await save();
    log('Dados de exemplo criados.');
  }
  log(`API em ${baseUrl}/api — login ${DEV_USER.email} / ${DEV_USER.password}`);
}

main().catch((error) => {
  console.error('[dev-db]', error);
  api?.kill();
  process.exit(1);
});
