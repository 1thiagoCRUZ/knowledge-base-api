import { MigrationInterface, QueryRunner } from 'typeorm';
import { slugify } from '../../common/utils/slugify';

/**
 * Apelidos de nota e chaves de resolução de links (titleKey/aliasKeys), para
 * achar o alvo de um `[[link]]` por índice em vez de varrer todas as notas.
 */
export class AliasesAndLinkKeys1792100000000 implements MigrationInterface {
  name = 'AliasesAndLinkKeys1792100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "article" ADD "aliases" character varying array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD "aliasKeys" character varying array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD "titleKey" character varying NOT NULL DEFAULT ''`,
    );

    // O slug do título usa remoção de acentos do JS; por isso o preenchimento é feito aqui.
    const rows = (await queryRunner.query(
      `SELECT "id", "title" FROM "article"`,
    )) as { id: number; title: string }[];
    for (const row of rows) {
      await queryRunner.query(
        `UPDATE "article" SET "titleKey" = $1 WHERE "id" = $2`,
        [slugify(row.title), row.id],
      );
    }

    await queryRunner.query(
      `CREATE INDEX "IDX_article_userId_titleKey" ON "article" ("userId", "titleKey")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_article_aliasKeys" ON "article" USING GIN ("aliasKeys")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_article_aliasKeys"`);
    await queryRunner.query(`DROP INDEX "IDX_article_userId_titleKey"`);
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "titleKey"`);
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "aliasKeys"`);
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "aliases"`);
  }
}
