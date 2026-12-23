import { DataSource } from 'typeorm';

/** Aplica as migrations no banco de teste antes de qualquer spec. */
export default async function globalSetup() {
  require('./helpers/env');
  // Importa depois do env, porque o data-source lê process.env ao carregar.
  const { dataSourceOptions } = require('../src/database/data-source') as {
    dataSourceOptions: ConstructorParameters<typeof DataSource>[0];
  };
  const dataSource = new DataSource(dataSourceOptions);
  await dataSource.initialize();
  await dataSource.runMigrations();
  await dataSource.destroy();
}
