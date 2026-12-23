import { parse as parseYaml } from 'yaml';
import { tagSlug } from '../../../common/utils/tag-slug';
import { stripCode } from '../../links/wiki-links';

export interface ParsedNote {
  title: string;
  /** Corpo sem o frontmatter. */
  content: string;
  tags: string[];
  aliases: string[];
  createdAt: Date | null;
}

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
/** #tag no corpo: precisa de pelo menos uma letra e não pode ser parte de um link ou palavra. */
const INLINE_TAG = /(?:^|[\s(])#([\p{L}][\p{L}\p{N}_\-/]*)/gu;

/** Tags no frontmatter: texto ("a, b" ou "a b") separa por vírgula/espaço; lista mantém cada item inteiro. */
function asTagList(value: unknown): string[] {
  if (typeof value === 'string') {
    return value.split(/[,\s]+/);
  }
  return asStringList(value);
}

function asStringList(value: unknown): string[] {
  if (typeof value === 'string') {
    return value.split(/[,\n]/);
  }
  if (Array.isArray(value)) {
    return value
      .filter((v): v is string | number =>
        ['string', 'number'].includes(typeof v),
      )
      .map(String);
  }
  return [];
}

function asDate(value: unknown): Date | null {
  if (typeof value !== 'string' && !(value instanceof Date)) return null;
  const date = new Date(value);
  const year = date.getFullYear();
  return Number.isNaN(date.getTime()) || year < 1990 || year > 2100
    ? null
    : date;
}

function frontmatterOf(raw: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const match = FRONTMATTER.exec(raw);
  if (!match) {
    return { data: {}, body: raw.replace(/^\uFEFF/, '') };
  }
  try {
    const data: unknown = parseYaml(match[1]);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      return {
        data: data as Record<string, unknown>,
        body: raw.slice(match[0].length),
      };
    }
  } catch {
    // YAML quebrado: trata o arquivo todo como texto, sem perder nada.
  }
  return { data: {}, body: raw.replace(/^\uFEFF/, '') };
}

/**
 * Lê um arquivo .md/.txt (estilo Obsidian): frontmatter YAML com `title`,
 * `tags`, `aliases` e `created`/`date`, mais #tags no corpo.
 * O título cai para o primeiro `# Título` e depois para o nome do arquivo.
 */
export function parseMarkdownNote(raw: string, fileName: string): ParsedNote {
  const { data, body } = frontmatterOf(raw);
  const content = body.replace(/^\s*\n/, '').trimEnd();

  const heading = /^#\s+(.+?)\s*#*\s*$/m.exec(stripCode(content))?.[1];
  const fromName = fileName.replace(/\.[^.]+$/, '').trim();
  const fmTitle = typeof data.title === 'string' ? data.title.trim() : '';
  const title = fmTitle || heading?.trim() || fromName;

  const tagNames = new Set<string>();
  const addTag = (name: string) => {
    const cleaned = name.trim().replace(/^#+/, '');
    if (tagSlug(cleaned)) tagNames.add(cleaned);
  };
  [...asTagList(data.tags), ...asTagList(data.tag)].forEach(addTag);
  for (const match of stripCode(content).matchAll(INLINE_TAG)) {
    addTag(match[1]);
  }

  return {
    title,
    content,
    tags: [...tagNames],
    aliases: [...asStringList(data.aliases), ...asStringList(data.alias)]
      .map((alias) => alias.trim())
      .filter(Boolean),
    createdAt: asDate(data.created) ?? asDate(data.date),
  };
}
