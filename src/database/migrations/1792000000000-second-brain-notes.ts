import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Notas passam a ter ciclo de vida (inbox/active/archived) no lugar de
 * isPublished, categoria opcional, fixar/favoritar e lixeira (soft delete).
 * Cria também o histórico de versões e a tabela de links entre notas.
 */
export class SecondBrainNotes1792000000000 implements MigrationInterface {
  name = 'SecondBrainNotes1792000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Ciclo de vida: publicada vira "active"; rascunho vira "inbox".
    await queryRunner.query(
      `ALTER TABLE "article" ADD "status" character varying(20) NOT NULL DEFAULT 'inbox'`,
    );
    await queryRunner.query(
      `UPDATE "article" SET "status" = CASE WHEN "isPublished" THEN 'active' ELSE 'inbox' END`,
    );
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "isPublished"`);
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "publishedAt"`);

    await queryRunner.query(
      `ALTER TABLE "article" ADD "isPinned" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD "isFavorite" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD "deletedAt" TIMESTAMP WITH TIME ZONE`,
    );

    // Categoria opcional; ao excluir a categoria, notas (da lixeira) ficam sem ela.
    await queryRunner.query(
      `ALTER TABLE "article" ALTER COLUMN "categoryId" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" DROP CONSTRAINT "FK_12824e4598ee46a0992d99ba553"`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD CONSTRAINT "FK_12824e4598ee46a0992d99ba553" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    // Unicidade só entre notas fora da lixeira.
    await queryRunner.query(
      `ALTER TABLE "article" DROP CONSTRAINT "UQ_7eb283345eb0c87b1ffe3c45995"`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" DROP CONSTRAINT "UQ_b94eb81aff26b20fd1ad7966cd5"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_article_userId_slug" ON "article" ("userId", "slug") WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_article_userId_source_externalId" ON "article" ("userId", "source", "externalId") WHERE "deletedAt" IS NULL`,
    );

    await queryRunner.query(
      `CREATE TABLE "article_version" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "articleId" integer NOT NULL,
        "title" character varying NOT NULL,
        "content" text NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_article_version" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_article_version_articleId_createdAt" ON "article_version" ("articleId", "createdAt")`,
    );
    await queryRunner.query(
      `ALTER TABLE "article_version" ADD CONSTRAINT "FK_article_version_articleId" FOREIGN KEY ("articleId") REFERENCES "article"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "note_link" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "sourceId" integer NOT NULL,
        "targetId" integer,
        "targetTitle" character varying NOT NULL,
        "targetKey" character varying NOT NULL,
        "context" text NOT NULL DEFAULT '',
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_note_link_source_key" UNIQUE ("sourceId", "targetKey"),
        CONSTRAINT "PK_note_link" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_note_link_userId" ON "note_link" ("userId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_note_link_targetId" ON "note_link" ("targetId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "note_link" ADD CONSTRAINT "FK_note_link_sourceId" FOREIGN KEY ("sourceId") REFERENCES "article"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "note_link" ADD CONSTRAINT "FK_note_link_targetId" FOREIGN KEY ("targetId") REFERENCES "article"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "note_link"`);
    await queryRunner.query(`DROP TABLE "article_version"`);

    // Notas na lixeira não existiam antes: removê-las evita conflito de slug.
    await queryRunner.query(
      `DELETE FROM "article" WHERE "deletedAt" IS NOT NULL`,
    );
    await queryRunner.query(`DROP INDEX "UQ_article_userId_source_externalId"`);
    await queryRunner.query(`DROP INDEX "UQ_article_userId_slug"`);
    await queryRunner.query(
      `ALTER TABLE "article" ADD CONSTRAINT "UQ_b94eb81aff26b20fd1ad7966cd5" UNIQUE ("userId", "source", "externalId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD CONSTRAINT "UQ_7eb283345eb0c87b1ffe3c45995" UNIQUE ("userId", "slug")`,
    );

    await queryRunner.query(
      `ALTER TABLE "article" DROP CONSTRAINT "FK_12824e4598ee46a0992d99ba553"`,
    );
    // Notas sem categoria precisam de uma para voltar ao NOT NULL.
    await queryRunner.query(
      `INSERT INTO "category" ("userId", "name", "slug")
       SELECT DISTINCT a."userId", 'Sem categoria', 'sem-categoria'
       FROM "article" a WHERE a."categoryId" IS NULL
       ON CONFLICT ("userId", "slug") DO NOTHING`,
    );
    await queryRunner.query(
      `UPDATE "article" a SET "categoryId" = c."id"
       FROM "category" c
       WHERE a."categoryId" IS NULL AND c."userId" = a."userId" AND c."slug" = 'sem-categoria'`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ALTER COLUMN "categoryId" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD CONSTRAINT "FK_12824e4598ee46a0992d99ba553" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "deletedAt"`);
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "isFavorite"`);
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "isPinned"`);

    await queryRunner.query(
      `ALTER TABLE "article" ADD "isPublished" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "article" ADD "publishedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `UPDATE "article" SET "isPublished" = ("status" = 'active'),
        "publishedAt" = CASE WHEN "status" = 'active' THEN "createdAt" END`,
    );
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "status"`);
  }
}
