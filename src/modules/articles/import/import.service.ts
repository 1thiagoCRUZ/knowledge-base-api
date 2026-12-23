import { BadRequestException, Injectable } from '@nestjs/common';
import { unzipSync } from 'fflate';
import { CategoriesService } from '../../categories/categories.service';
import { TagsService } from '../../tags/tags.service';
import { ArticleStatus } from '../article.entity';
import { ArticlesService } from '../articles.service';
import { parseMarkdownNote } from './markdown-note';

export const MAX_IMPORT_FILES = 500;
const MAX_NOTE_BYTES = 2 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 5000;
const NOTE_EXTENSION = /\.(md|markdown|txt)$/i;

export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
}

interface RawNote {
  /** Caminho dentro do zip, ou o nome do arquivo enviado. */
  path: string;
  text: string;
}

export interface ImportResult {
  imported: number;
  skipped: { file: string; reason: string }[];
  notes: { id: number; title: string; slug: string }[];
}

@Injectable()
export class ImportService {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly categoriesService: CategoriesService,
    private readonly tagsService: TagsService,
  ) {}

  /**
   * Importa arquivos .md/.txt, ou .zip com uma pasta de notas (vault do
   * Obsidian). A primeira pasta vira categoria; reimportar o mesmo caminho
   * não duplica.
   */
  async importFiles(
    userId: number,
    files: UploadedFile[],
    status: ArticleStatus = 'active',
  ): Promise<ImportResult> {
    if (!files?.length) {
      throw new BadRequestException('Envie ao menos um arquivo em "files".');
    }

    const skipped: ImportResult['skipped'] = [];
    const raw: RawNote[] = [];
    for (const file of files) {
      raw.push(...this.collect(file, skipped));
    }
    if (raw.length > MAX_IMPORT_FILES) {
      throw new BadRequestException(
        `Máximo de ${MAX_IMPORT_FILES} notas por importação (recebidas: ${raw.length}).`,
      );
    }

    const result: ImportResult = { imported: 0, skipped, notes: [] };
    const rootFolder = commonRootFolder(raw.map((note) => note.path));

    for (const entry of raw) {
      const relative = rootFolder
        ? entry.path.slice(rootFolder.length + 1)
        : entry.path;
      try {
        if (await this.articlesService.hasImported(userId, entry.path)) {
          skipped.push({ file: entry.path, reason: 'já importado' });
          continue;
        }
        const parsed = parseMarkdownNote(entry.text, baseName(relative));
        if (!parsed.content.trim()) {
          skipped.push({ file: entry.path, reason: 'arquivo vazio' });
          continue;
        }

        const folder = relative.includes('/') ? relative.split('/')[0] : null;
        const [category, tags] = await Promise.all([
          folder
            ? this.categoriesService.findOrCreateByName(userId, folder)
            : null,
          this.tagsService.findOrCreateByNames(userId, parsed.tags),
        ]);
        const note = await this.articlesService.createImported(userId, {
          title: parsed.title,
          content: parsed.content,
          aliases: parsed.aliases,
          categoryId: category?.id ?? null,
          tags,
          externalId: entry.path,
          status,
          createdAt: parsed.createdAt,
        });
        result.imported++;
        result.notes.push({ id: note.id, title: note.title, slug: note.slug });
      } catch (error) {
        skipped.push({
          file: entry.path,
          reason: error instanceof Error ? error.message : 'erro desconhecido',
        });
      }
    }
    return result;
  }

  private collect(
    file: UploadedFile,
    skipped: ImportResult['skipped'],
  ): RawNote[] {
    const name = file.originalname;
    if (/\.zip$/i.test(name)) {
      return this.readZip(file, skipped);
    }
    if (!NOTE_EXTENSION.test(name)) {
      skipped.push({ file: name, reason: 'só .md, .markdown, .txt ou .zip' });
      return [];
    }
    const text = decode(file.buffer);
    if (text === null) {
      skipped.push({ file: name, reason: 'não parece texto' });
      return [];
    }
    return [{ path: name, text }];
  }

  private readZip(
    file: UploadedFile,
    skipped: ImportResult['skipped'],
  ): RawNote[] {
    let entries: Record<string, Uint8Array>;
    let seen = 0;
    try {
      entries = unzipSync(file.buffer, {
        // Só descompacta o que interessa; o limite de tamanho barra zip bomb.
        filter: ({ name, originalSize }) => {
          if (++seen > MAX_ZIP_ENTRIES) return false;
          const path = normalizePath(name);
          if (!isNotePath(path)) return false;
          if (originalSize > MAX_NOTE_BYTES) {
            skipped.push({ file: path, reason: 'maior que 2 MB' });
            return false;
          }
          return true;
        },
      });
    } catch {
      throw new BadRequestException(
        `"${file.originalname}" não é um zip válido.`,
      );
    }

    const notes: RawNote[] = [];
    for (const [name, data] of Object.entries(entries)) {
      const path = normalizePath(name);
      const text = decode(Buffer.from(data));
      if (text === null) {
        skipped.push({ file: path, reason: 'não parece texto' });
      } else {
        notes.push({ path, text });
      }
    }
    return notes;
  }
}

function normalizePath(name: string): string {
  return name.replace(/\\/g, '/').replace(/^\/+/, '');
}

/** Notas de verdade: ignora pastas ocultas (.obsidian, .git), __MACOSX e lixo de sistema. */
function isNotePath(path: string): boolean {
  if (!NOTE_EXTENSION.test(path)) return false;
  return !path
    .split('/')
    .some((part) => part.startsWith('.') || part === '__MACOSX');
}

function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}

/** Se todas as notas estão dentro de uma mesma pasta (a raiz do vault), devolve o nome dela. */
function commonRootFolder(paths: string[]): string | null {
  if (paths.length === 0 || !paths.every((path) => path.includes('/'))) {
    return null;
  }
  const first = paths[0].split('/')[0];
  return paths.every((path) => path.split('/')[0] === first) ? first : null;
}

function decode(buffer: Buffer): string | null {
  if (buffer.includes(0)) return null; // byte nulo: binário
  return buffer.toString('utf8');
}
