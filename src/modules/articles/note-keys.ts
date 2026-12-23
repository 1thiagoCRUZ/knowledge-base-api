import { slugify } from '../../common/utils/slugify';

/**
 * Chaves usadas para achar a nota pelo texto de um `[[link]]`: o slug do
 * título e o slug de cada apelido. Ficam guardadas no banco para a busca de
 * alvos não precisar varrer todas as notas.
 */
export function noteKeys(
  title: string,
  aliases: string[],
): { titleKey: string; aliasKeys: string[] } {
  const aliasKeys = [...new Set(aliases.map(slugify).filter((k) => k !== ''))];
  return { titleKey: slugify(title), aliasKeys };
}

/** Remove apelidos vazios e repetidos (ignorando maiúsculas e acentos). */
export function cleanAliases(aliases: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const alias of aliases) {
    const trimmed = alias.trim();
    const key = slugify(trimmed);
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}
