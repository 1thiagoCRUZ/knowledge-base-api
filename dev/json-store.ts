/**
 * Lê e grava o banco em memória (PGlite) num arquivo JSON:
 * { "user": [ ...linhas ], "article": [ ... ], ... }
 */
import type { PGlite } from '@electric-sql/pglite';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'fs';
import { dirname } from 'path';

type Row = Record<string, unknown>;
type Snapshot = Record<string, Row[]>;

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Tabelas de dados e suas colunas graváveis (colunas geradas pelo banco ficam de fora). */
async function schema(db: PGlite): Promise<Map<string, string[]>> {
  const { rows } = await db.query<{ table_name: string; column_name: string }>(`
    SELECT c.table_name, c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('migrations', 'typeorm_metadata')
      AND c.is_generated <> 'ALWAYS'
    ORDER BY c.table_name, c.ordinal_position
  `);
  const tables = new Map<string, string[]>();
  for (const { table_name, column_name } of rows) {
    tables.set(table_name, [...(tables.get(table_name) ?? []), column_name]);
  }
  return tables;
}

export class JsonStore {
  private last = '';
  private tables = new Map<string, string[]>();

  constructor(
    private readonly db: PGlite,
    readonly file: string,
  ) {}

  /** Carrega o JSON no banco (já migrado). Devolve false se o arquivo ainda não existe. */
  async load(): Promise<boolean> {
    this.tables = await schema(this.db);
    if (!existsSync(this.file)) return false;

    // Se o JSON estiver quebrado, para aqui: melhor do que sobrescrever seus dados.
    const snapshot = JSON.parse(readFileSync(this.file, 'utf8')) as Snapshot;

    // Desliga as chaves estrangeiras durante a carga, para a ordem das tabelas não importar.
    await this.db.exec('SET session_replication_role = replica');
    for (const [table, columns] of this.tables) {
      const rows = snapshot[table] ?? [];
      if (rows.length === 0) continue;
      // Só as colunas presentes no arquivo: colunas novas (migration) ficam com o padrão.
      const present = columns.filter((c) => rows.some((row) => c in row));
      const list = present.map(quote).join(', ');
      await this.db.query(
        `INSERT INTO ${quote(table)} (${list})
         SELECT ${list} FROM json_populate_recordset(NULL::${quote(table)}, $1::json)`,
        [JSON.stringify(rows)],
      );
    }
    await this.db.exec('SET session_replication_role = origin');
    await this.resetSequences();
    return true;
  }

  /** Grava o arquivo se algo mudou. */
  async save(): Promise<void> {
    // No meio de uma transação os dados ainda não valem; a próxima rodada grava.
    if (this.db.isInTransaction()) return;

    const parts = [...this.tables].map(
      ([table, columns]) =>
        `'${table}', (SELECT coalesce(json_agg(r), '[]'::json) FROM
           (SELECT ${columns.map(quote).join(', ')} FROM ${quote(table)} ORDER BY 1, 2) r)`,
    );
    // Uma única consulta, para o arquivo ser um retrato consistente.
    const { rows } = await this.db.query<{ data: Snapshot }>(
      `SELECT json_build_object(${parts.join(', ')}) AS data`,
    );
    const next = `${JSON.stringify(rows[0].data, null, 2)}\n`;
    if (next === this.last) return;

    mkdirSync(dirname(this.file), { recursive: true });
    // Grava num temporário e renomeia: um Ctrl+C no meio não corrompe o arquivo.
    writeFileSync(`${this.file}.tmp`, next);
    renameSync(`${this.file}.tmp`, this.file);
    this.last = next;
  }

  /** Depois de inserir IDs prontos, o próximo autoincremento precisa vir depois do maior. */
  private async resetSequences(): Promise<void> {
    for (const [table, columns] of this.tables) {
      if (!columns.includes('id')) continue;
      await this.db.exec(`
        SELECT setval(seq, coalesce((SELECT max(id) FROM ${quote(table)}), 0) + 1, false)
        FROM (SELECT pg_get_serial_sequence('${quote(table)}', 'id') AS seq) s
        WHERE seq IS NOT NULL
      `);
    }
  }
}
