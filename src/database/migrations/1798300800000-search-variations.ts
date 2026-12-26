import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Busca que acha variações: singular/plural (português e inglês) e palavras
 * sem acento. O texto e a pesquisa passam pelas mesmas três leituras:
 *
 * 1. português, como está escrito (o que já funcionava);
 * 2. inglês, sem acento (JOIN = JOINs, query = queries);
 * 3. português, sem acento e com plurais irregulares no singular
 *    (funções = função, animais = animal, papéis = papel, itens = item).
 *
 * Os nomes são qualificados (public./pg_catalog.) porque o Postgres 17 restringe
 * o search_path ao reconstruir índices.
 */
export class SearchVariations1798300800000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE FUNCTION public.kb_unaccent(value text) RETURNS text
      LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
        SELECT lower(translate(value,
          'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ',
          'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'))
      $$
    `);
    await queryRunner.query(`
      CREATE FUNCTION public.kb_singular(value text) RETURNS text
      LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
        SELECT regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
          public.kb_unaccent(value),
          '(\\w)(oes|aes)\\M', '\\1ao', 'g'),
          '(\\w{2})ais\\M', '\\1al', 'g'),
          '(\\w{2})eis\\M', '\\1el', 'g'),
          '(\\w{2})ois\\M', '\\1ol', 'g'),
          '(\\w[aeiou])ns\\M', '\\1m', 'g')
      $$
    `);
    await queryRunner.query(`
      CREATE FUNCTION public.kb_search_vector(value text) RETURNS tsvector
      LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
        SELECT to_tsvector('pg_catalog.portuguese', value)
          || to_tsvector('pg_catalog.english', public.kb_unaccent(value))
          || to_tsvector('pg_catalog.portuguese', public.kb_singular(value))
      $$
    `);
    await queryRunner.query(`
      CREATE FUNCTION public.kb_search_query(value text) RETURNS tsquery
      LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
        SELECT websearch_to_tsquery('pg_catalog.portuguese', value)
          || websearch_to_tsquery('pg_catalog.english', public.kb_unaccent(value))
          || websearch_to_tsquery('pg_catalog.portuguese', public.kb_singular(value))
      $$
    `);
    await queryRunner.query(`DROP INDEX "public"."IDX_article_search"`);
    await queryRunner.query(
      `CREATE INDEX "IDX_article_search" ON "article" USING GIN (public.kb_search_vector("title" || ' ' || "content"))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_article_search"`);
    await queryRunner.query(
      `CREATE INDEX "IDX_article_search" ON "article" USING GIN (to_tsvector('portuguese', "title" || ' ' || "content"))`,
    );
    await queryRunner.query(`DROP FUNCTION public.kb_search_query(text)`);
    await queryRunner.query(`DROP FUNCTION public.kb_search_vector(text)`);
    await queryRunner.query(`DROP FUNCTION public.kb_singular(text)`);
    await queryRunner.query(`DROP FUNCTION public.kb_unaccent(text)`);
  }
}
