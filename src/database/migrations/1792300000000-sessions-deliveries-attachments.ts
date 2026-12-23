import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Refresh tokens (renovação e logout), histórico de entregas do webhook do n8n
 * e anexos de notas.
 */
export class SessionsDeliveriesAttachments1792300000000 implements MigrationInterface {
  name = 'SessionsDeliveriesAttachments1792300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "refresh_token" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "familyId" uuid NOT NULL,
        "tokenHash" character varying(64) NOT NULL,
        "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "revokedAt" TIMESTAMP WITH TIME ZONE,
        "userAgent" character varying(255),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_refresh_token_tokenHash" UNIQUE ("tokenHash"),
        CONSTRAINT "PK_refresh_token" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_refresh_token_userId" ON "refresh_token" ("userId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_refresh_token_familyId" ON "refresh_token" ("familyId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_token" ADD CONSTRAINT "FK_refresh_token_userId" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "webhook_delivery" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "source" character varying(20) NOT NULL DEFAULT 'n8n',
        "externalId" character varying,
        "title" character varying,
        "outcome" character varying(20) NOT NULL,
        "httpStatus" integer NOT NULL,
        "articleId" integer,
        "error" text,
        "payload" jsonb NOT NULL,
        "replayOf" integer,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_webhook_delivery" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_webhook_delivery_userId_createdAt" ON "webhook_delivery" ("userId", "createdAt")`,
    );
    await queryRunner.query(
      `ALTER TABLE "webhook_delivery" ADD CONSTRAINT "FK_webhook_delivery_userId" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "webhook_delivery" ADD CONSTRAINT "FK_webhook_delivery_articleId" FOREIGN KEY ("articleId") REFERENCES "article"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "attachment" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "articleId" integer,
        "originalName" character varying NOT NULL,
        "mimeType" character varying(100) NOT NULL,
        "sizeBytes" integer NOT NULL,
        "sha256" character varying(64) NOT NULL,
        "storageKey" character varying NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_attachment_storageKey" UNIQUE ("storageKey"),
        CONSTRAINT "PK_attachment" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachment_userId" ON "attachment" ("userId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachment_articleId" ON "attachment" ("articleId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachment" ADD CONSTRAINT "FK_attachment_userId" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachment" ADD CONSTRAINT "FK_attachment_articleId" FOREIGN KEY ("articleId") REFERENCES "article"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "attachment"`);
    await queryRunner.query(`DROP TABLE "webhook_delivery"`);
    await queryRunner.query(`DROP TABLE "refresh_token"`);
  }
}
