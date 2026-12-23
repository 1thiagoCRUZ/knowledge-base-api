import { slugify } from './slugify';

/** "Estudo/SQL Avançado" -> "estudo/sql-avancado". A barra separa os níveis da hierarquia. */
export function tagSlug(name: string): string {
  return name
    .split('/')
    .map(slugify)
    .filter((part) => part !== '')
    .join('/');
}

/** Escapa `\`, `%` e `_` para usar o texto literalmente num LIKE. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
