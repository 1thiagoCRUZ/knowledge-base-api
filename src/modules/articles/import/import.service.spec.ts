import { BadRequestException } from '@nestjs/common';
import { strToU8, zipSync } from 'fflate';
import { CategoriesService } from '../../categories/categories.service';
import { TagsService } from '../../tags/tags.service';
import { ArticlesService } from '../articles.service';
import { ImportService } from './import.service';

const file = (originalname: string, text: string) => ({
  originalname,
  buffer: Buffer.from(text),
});

describe('ImportService', () => {
  let service: ImportService;
  let articles: { hasImported: jest.Mock; createImported: jest.Mock };
  let categories: { findOrCreateByName: jest.Mock };
  let tags: { findOrCreateByNames: jest.Mock };
  let nextId: number;

  beforeEach(() => {
    nextId = 1;
    articles = {
      hasImported: jest.fn().mockResolvedValue(false),
      createImported: jest.fn((_userId: number, input: { title: string }) =>
        Promise.resolve({ id: nextId++, title: input.title, slug: 's' }),
      ),
    };
    categories = {
      findOrCreateByName: jest.fn((_u: number, name: string) =>
        Promise.resolve({ id: 100, name }),
      ),
    };
    tags = { findOrCreateByNames: jest.fn().mockResolvedValue([]) };
    service = new ImportService(
      articles as unknown as ArticlesService,
      categories as unknown as CategoriesService,
      tags as unknown as TagsService,
    );
  });

  it('importa arquivos soltos, sem categoria', async () => {
    const result = await service.importFiles(7, [
      file('SQL.md', '# Joins\ntexto #banco'),
    ]);

    expect(result.imported).toBe(1);
    expect(categories.findOrCreateByName).not.toHaveBeenCalled();
    expect(tags.findOrCreateByNames).toHaveBeenCalledWith(7, ['banco']);
    expect(articles.createImported).toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        title: 'Joins',
        categoryId: null,
        externalId: 'SQL.md',
        status: 'active',
      }),
    );
  });

  it('lê um vault em zip: pasta vira categoria, ignora .obsidian e binários', async () => {
    const zip = zipSync({
      'Vault/Banco/Joins.md': strToU8('# Joins\n[[Indices]]'),
      'Vault/Banco/Indices.md': strToU8('Indices\n'),
      'Vault/Raiz.md': strToU8('na raiz'),
      'Vault/.obsidian/workspace.json': strToU8('{}'),
      'Vault/imagem.png': new Uint8Array([0, 1, 2]),
    });

    const result = await service.importFiles(7, [
      { originalname: 'vault.zip', buffer: Buffer.from(zip) },
    ]);

    expect(result.imported).toBe(3);
    const calls = articles.createImported.mock.calls as [
      number,
      { title: string; categoryId: number | null; externalId: string },
    ][];
    const byTitle = new Map(calls.map(([, input]) => [input.title, input]));
    expect(byTitle.get('Joins')?.categoryId).toBe(100);
    expect(byTitle.get('Raiz')?.categoryId).toBeNull();
    expect(categories.findOrCreateByName).toHaveBeenCalledWith(7, 'Banco');
    // O caminho completo identifica o arquivo numa reimportação.
    expect(byTitle.get('Joins')?.externalId).toBe('Vault/Banco/Joins.md');
  });

  it('pula o que já foi importado, vazio e extensão inválida', async () => {
    articles.hasImported.mockImplementation((_u: number, path: string) =>
      Promise.resolve(path === 'a.md'),
    );
    const result = await service.importFiles(7, [
      file('a.md', 'x'),
      file('vazio.md', '   \n'),
      file('foto.png', 'x'),
    ]);

    expect(result.imported).toBe(0);
    expect(result.skipped).toEqual(
      expect.arrayContaining([
        { file: 'a.md', reason: 'já importado' },
        { file: 'vazio.md', reason: 'arquivo vazio' },
        { file: 'foto.png', reason: 'só .md, .markdown, .txt ou .zip' },
      ]),
    );
    expect(result.skipped).toHaveLength(3);
  });

  it('uma nota com erro não derruba as outras', async () => {
    articles.createImported
      .mockRejectedValueOnce(new Error('slug duplicado'))
      .mockImplementation(() =>
        Promise.resolve({ id: 9, title: 'b', slug: 'b' }),
      );
    const result = await service.importFiles(7, [
      file('a.md', 'a'),
      file('b.md', 'b'),
    ]);
    expect(result.imported).toBe(1);
    expect(result.skipped).toEqual([
      { file: 'a.md', reason: 'slug duplicado' },
    ]);
  });

  it('rejeita requisição sem arquivos e zip corrompido', async () => {
    await expect(service.importFiles(7, [])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.importFiles(7, [file('x.zip', 'isso não é um zip')]),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
