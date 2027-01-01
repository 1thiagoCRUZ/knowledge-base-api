/**
 * Ambiente dos testes e2e. Usa E2E_DB_* (nunca o .env do projeto, que pode
 * apontar para um banco real) e se recusa a rodar contra um host que não seja local.
 * Os testes apagam e criam dados à vontade: use um banco só para eles.
 */
const host = process.env.E2E_DB_HOST ?? '127.0.0.1';
if (!['127.0.0.1', 'localhost', '::1', 'postgres'].includes(host)) {
  throw new Error(
    `E2E_DB_HOST=${host}: os testes e2e só rodam contra banco local.`,
  );
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  DB_HOST: host,
  DB_PORT: process.env.E2E_DB_PORT ?? '5432',
  DB_USER: process.env.E2E_DB_USER ?? 'kb',
  DB_PASSWORD: process.env.E2E_DB_PASSWORD ?? 'kb',
  DB_NAME: process.env.E2E_DB_NAME ?? 'knowledge_base',
  DB_SSL: 'false',
  DB_POOL_MAX: process.env.E2E_DB_POOL_MAX ?? '4',
  JWT_SECRET: 'e2e-secret-'.padEnd(48, 'x'),
  JWT_EXPIRES_IN: '15m',
  N8N_API_KEY: 'e2e-n8n-key-'.padEnd(40, 'k'),
  // Os testes nunca avisam um n8n de verdade (o do .env).
  N8N_WEBHOOK_URL: '',
  MCP_API_KEY: 'e2e-mcp-key-'.padEnd(40, 'k'),
  UPLOADS_DIR: process.env.E2E_UPLOADS_DIR ?? './.e2e-uploads',
  BACKUP_DIR: process.env.E2E_BACKUP_DIR ?? './.e2e-backups',
  BACKUP_KEEP: '2',
});
