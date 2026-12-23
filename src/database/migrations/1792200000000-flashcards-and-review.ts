import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Flashcards com revisão espaçada (cartões + histórico de revisões), revisão
 * periódica de notas e ligação das sessões de Pomodoro aos tópicos de estudo.
 */
export class FlashcardsAndReview1792200000000 implements MigrationInterface {
  name = 'FlashcardsAndReview1792200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "flashcard" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "articleId" integer,
        "front" text NOT NULL,
        "back" text NOT NULL,
        "easeFactor" double precision NOT NULL DEFAULT 2.5,
        "intervalDays" integer NOT NULL DEFAULT 0,
        "repetitions" integer NOT NULL DEFAULT 0,
        "lapses" integer NOT NULL DEFAULT 0,
        "dueOn" date NOT NULL DEFAULT CURRENT_DATE,
        "lastReviewedAt" TIMESTAMP WITH TIME ZONE,
        "suspended" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_flashcard" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_flashcard_userId_dueOn" ON "flashcard" ("userId", "dueOn")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_flashcard_articleId" ON "flashcard" ("articleId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "flashcard" ADD CONSTRAINT "FK_flashcard_userId" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "flashcard" ADD CONSTRAINT "FK_flashcard_articleId" FOREIGN KEY ("articleId") REFERENCES "article"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "flashcard_review" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "flashcardId" integer NOT NULL,
        "grade" character varying(5) NOT NULL,
        "wasNew" boolean NOT NULL,
        "intervalBefore" integer NOT NULL,
        "intervalAfter" integer NOT NULL,
        "easeAfter" double precision NOT NULL,
        "reviewedOn" date NOT NULL,
        "reviewedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_flashcard_review" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_flashcard_review_userId_reviewedOn" ON "flashcard_review" ("userId", "reviewedOn")`,
    );
    await queryRunner.query(
      `ALTER TABLE "flashcard_review" ADD CONSTRAINT "FK_flashcard_review_flashcardId" FOREIGN KEY ("flashcardId") REFERENCES "flashcard"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    // Revisão periódica de notas (opt-in: nextReviewOn nulo = fora da rotação).
    await queryRunner.query(
      `ALTER TABLE "article" ADD "reviewCount" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(`ALTER TABLE "article" ADD "nextReviewOn" date`);
    await queryRunner.query(
      `ALTER TABLE "article" ADD "lastReviewedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_article_userId_nextReviewOn" ON "article" ("userId", "nextReviewOn") WHERE "nextReviewOn" IS NOT NULL`,
    );

    // Pomodoro: tópico estudado durante o bloco.
    await queryRunner.query(
      `ALTER TABLE "pomodoro_session" ADD "topicId" integer`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pomodoro_session_topicId" ON "pomodoro_session" ("topicId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "pomodoro_session" ADD CONSTRAINT "FK_pomodoro_session_topicId" FOREIGN KEY ("topicId") REFERENCES "study_topic"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pomodoro_session" DROP CONSTRAINT "FK_pomodoro_session_topicId"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_pomodoro_session_topicId"`);
    await queryRunner.query(
      `ALTER TABLE "pomodoro_session" DROP COLUMN "topicId"`,
    );

    await queryRunner.query(`DROP INDEX "IDX_article_userId_nextReviewOn"`);
    await queryRunner.query(
      `ALTER TABLE "article" DROP COLUMN "lastReviewedAt"`,
    );
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "nextReviewOn"`);
    await queryRunner.query(`ALTER TABLE "article" DROP COLUMN "reviewCount"`);

    await queryRunner.query(`DROP TABLE "flashcard_review"`);
    await queryRunner.query(`DROP TABLE "flashcard"`);
  }
}
