import { MigrationInterface, QueryRunner } from 'typeorm';

/** Planos marcados para a IA: o n8n monta o roteiro e gera uma aula por tópico. */
export class StudyPlanAi1798400000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "study_plan" ADD "aiEnabled" boolean NOT NULL DEFAULT false`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "study_plan" DROP COLUMN "aiEnabled"`);
  }
}
