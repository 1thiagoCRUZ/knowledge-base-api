import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { Category } from '../categories/category.entity';
import { CategoriesService } from '../categories/categories.service';
import { LinksService } from '../links/links.service';
import { Tag } from '../tags/tag.entity';
import { TagsService } from '../tags/tags.service';
import { Article } from './article.entity';
import { ArticleVersionsService } from './article-versions.service';
import { ArticlesService } from './articles.service';

describe('ArticlesService', () => {
  let service: ArticlesService;
  let repo: jest.Mocked<
    Pick<
      Repository<Article>,
      | 'create'
      | 'save'
      | 'findOne'
      | 'existsBy'
      | 'delete'
      | 'softDelete'
      | 'restore'
      | 'update'
      | 'findAndCount'
    >
  >;
  let categories: { findOne: jest.Mock };
  let tags: { findByIds: jest.Mock; findOrCreateByNames: jest.Mock };
  let links: { sync: jest.Mock; relinkUnresolved: jest.Mock };
  let versions: { snapshot: jest.Mock; findOne: jest.Mock };

  beforeEach(() => {
    repo = {
      create: jest.fn((data) => ({ ...data }) as Article),
      save: jest.fn((article) =>
        Promise.resolve({ ...article, id: 1 } as Article),
      ),
      findOne: jest.fn(),
      existsBy: jest.fn().mockResolvedValue(false),
      delete: jest.fn(),
      softDelete: jest.fn(),
      restore: jest.fn(),
      update: jest.fn(),
      findAndCount: jest.fn(),
    } as never;
    categories = { findOne: jest.fn().mockResolvedValue({ id: 1 }) };
    tags = {
      findByIds: jest.fn().mockResolvedValue([]),
      findOrCreateByNames: jest.fn().mockResolvedValue([]),
    };
    links = {
      sync: jest.fn().mockResolvedValue(undefined),
      relinkUnresolved: jest.fn().mockResolvedValue(undefined),
    };
    versions = {
      snapshot: jest.fn().mockResolvedValue(undefined),
      findOne: jest.fn(),
    };
    service = new ArticlesService(
      repo as unknown as Repository<Article>,
      categories as unknown as CategoriesService,
      tags as unknown as TagsService,
      links as unknown as LinksService,
      versions as unknown as ArticleVersionsService,
    );
  });

  describe('create', () => {
    beforeEach(() => {
      repo.findOne.mockImplementation(() =>
        Promise.resolve({ id: 1 } as Article),
      );
    });

    it('gera slug a partir do título e cria como nota ativa por padrão', async () => {
      await service.create(7, {
        title: 'Introdução ao SQL',
        content: '# SQL',
        categoryId: 1,
      });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          slug: 'introducao-ao-sql',
          userId: 7,
          status: 'active',
          isPinned: false,
          isFavorite: false,
        }),
      );
    });

    it('aceita nota sem categoria', async () => {
      await service.create(7, { title: 'Solta', content: 'x' });
      expect(categories.findOne).not.toHaveBeenCalled();
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ categoryId: null }),
      );
    });

    it('adiciona sufixo quando o slug já existe', async () => {
      repo.existsBy
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      await service.create(1, { title: 'SQL', content: 'x', categoryId: 1 });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ slug: 'sql-3' }),
      );
    });

    it('sincroniza os wikilinks depois de salvar', async () => {
      await service.create(7, { title: 'A', content: 'vê [[B]]' });
      expect(links.sync).toHaveBeenCalledWith(7, 1, 'vê [[B]]');
    });

    it('falha se a categoria não existir', async () => {
      categories.findOne.mockRejectedValue(new NotFoundException());
      await expect(
        service.create(1, { title: 'SQL', content: 'x', categoryId: 99 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('falha se o título não gera slug e nenhum foi informado', async () => {
      await expect(
        service.create(1, { title: '!!!', content: 'x', categoryId: 1 }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('capture', () => {
    beforeEach(() => {
      repo.findOne.mockResolvedValue({ id: 1 } as Article);
    });

    it('cria na inbox, sem categoria, com título da primeira linha', async () => {
      await service.capture(7, {
        content: '# Ideia: grafo de notas\nmais texto',
      });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Ideia: grafo de notas',
          slug: 'ideia-grafo-de-notas',
          status: 'inbox',
          categoryId: null,
          userId: 7,
        }),
      );
    });

    it('respeita o título informado', async () => {
      await service.capture(7, { content: 'texto', title: 'Meu título' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Meu título' }),
      );
    });

    it('valida a categoria quando informada', async () => {
      await service.capture(7, { content: 'x y', categoryId: 3 });
      expect(categories.findOne).toHaveBeenCalledWith(7, 3);
    });
  });

  describe('update', () => {
    const existing = () =>
      ({
        id: 1,
        title: 'Antigo',
        content: 'antigo',
        slug: 'antigo',
        categoryId: 1,
        status: 'active',
        aliases: [],
      }) as unknown as Article;

    it('não altera o slug quando só o título muda', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { title: 'Novo título' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Novo título', slug: 'antigo' }),
      );
    });

    it('guarda o estado anterior e refaz os links quando o conteúdo muda', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { content: 'novo [[X]]' });
      expect(versions.snapshot).toHaveBeenCalledWith(7, 1, {
        title: 'Antigo',
        content: 'antigo',
      });
      expect(links.sync).toHaveBeenCalledWith(7, 1, 'novo [[X]]');
    });

    it('só religa pendentes quando muda apenas o título', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { title: 'Outro' });
      expect(links.sync).not.toHaveBeenCalled();
      expect(links.relinkUnresolved).toHaveBeenCalledWith(7);
    });

    it('não cria versão nem mexe nos links ao fixar uma nota', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { isPinned: true, isFavorite: true });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ isPinned: true, isFavorite: true }),
      );
      expect(versions.snapshot).not.toHaveBeenCalled();
      expect(links.sync).not.toHaveBeenCalled();
    });

    it('remove a categoria com null', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { categoryId: null });
      expect(categories.findOne).not.toHaveBeenCalled();
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ categoryId: null, category: null }),
      );
    });

    it('grava apelidos limpos e as chaves de resolução, e religa pendentes', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { aliases: [' Index ', 'index', 'Índice'] });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          aliases: ['Index', 'Índice'],
          aliasKeys: ['index', 'indice'],
          titleKey: 'antigo',
        }),
      );
      expect(links.relinkUnresolved).toHaveBeenCalledWith(7);
      expect(versions.snapshot).not.toHaveBeenCalled();
    });

    it('atualiza titleKey quando o título muda', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { title: 'Título Novo' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ titleKey: 'titulo-novo' }),
      );
    });

    it('arquiva pelo status', async () => {
      repo.findOne.mockResolvedValue(existing());
      await service.update(7, 1, { status: 'archived' });
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'archived' }),
      );
    });
  });

  describe('restoreVersion', () => {
    it('salva o estado atual (forçado) e aplica a versão escolhida', async () => {
      const current = {
        id: 1,
        title: 'Atual',
        content: 'atual',
        slug: 'atual',
        categoryId: null,
        aliases: [],
      } as unknown as Article;
      repo.findOne.mockResolvedValue(current);
      versions.findOne.mockResolvedValue({ title: 'Velho', content: 'velho' });

      await service.restoreVersion(7, 1, 5);

      expect(versions.snapshot).toHaveBeenNthCalledWith(
        1,
        7,
        1,
        { title: 'Atual', content: 'atual' },
        { force: true },
      );
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Velho', content: 'velho' }),
      );
    });
  });

  describe('upsertExternal', () => {
    const input = {
      source: 'n8n' as const,
      externalId: 'aula-1',
      title: 'JOINs no SQL',
      content: '# JOINs',
      category: { id: 5 } as Category,
      tags: [{ id: 9 } as Tag],
      userId: 1,
      series: 'SQL do zero',
      seriesPosition: 2,
    };

    it('cria na inbox quando o externalId é novo', async () => {
      repo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 1 } as Article);

      const { created } = await service.upsertExternal(input);

      expect(created).toBe(true);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'n8n',
          externalId: 'aula-1',
          slug: 'joins-no-sql',
          categoryId: 5,
          status: 'inbox',
          series: 'SQL do zero',
          seriesPosition: 2,
        }),
      );
      expect(links.sync).toHaveBeenCalled();
    });

    it('atualiza a aula da inbox sem mudar o slug e guarda a versão anterior', async () => {
      repo.findOne
        .mockResolvedValueOnce({
          id: 1,
          slug: 'slug-antigo',
          title: 'Velho',
          content: 'conteúdo velho',
          status: 'inbox',
        } as Article)
        .mockResolvedValueOnce({ id: 1 } as Article);

      const { created } = await service.upsertExternal({
        ...input,
        title: 'Título novo',
      });

      expect(created).toBe(false);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Título novo', slug: 'slug-antigo' }),
      );
      expect(versions.snapshot).toHaveBeenCalledWith(1, 1, {
        title: 'Velho',
        content: 'conteúdo velho',
      });
    });

    it('não sobrescreve aula já revisada', async () => {
      repo.findOne.mockResolvedValueOnce({
        id: 1,
        slug: 'joins',
        status: 'active',
      } as Article);

      await expect(service.upsertExternal(input)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('nota diária', () => {
    it('devolve a existente sem criar outra', async () => {
      repo.findOne.mockResolvedValue({ id: 5 } as Article);
      const { note, created } = await service.openDaily(7, '2026-12-22');
      expect(created).toBe(false);
      expect(note.id).toBe(5);
      expect(repo.save).not.toHaveBeenCalled();
      expect(repo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 7, source: 'daily', externalId: '2026-12-22' },
        }),
      );
    });

    it('cria com título, modelo e tag "diário" quando não existe', async () => {
      repo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 1 } as Article);
      tags.findOrCreateByNames.mockResolvedValue([{ id: 3 }]);
      const { created } = await service.openDaily(7, '2026-12-22');
      expect(created).toBe(true);
      expect(tags.findOrCreateByNames).toHaveBeenCalledWith(7, ['diário']);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '2026-12-22',
          slug: '2026-12-22',
          content: '# 2026-12-22\n\n',
          source: 'daily',
          externalId: '2026-12-22',
          status: 'active',
          titleKey: '2026-12-22',
        }),
      );
    });

    it('se outra requisição criou primeiro, devolve a dela', async () => {
      repo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 8 } as Article);
      repo.save.mockRejectedValueOnce(new Error('unique violation'));
      const { note, created } = await service.openDaily(7, '2026-12-22');
      expect(created).toBe(false);
      expect(note.id).toBe(8);
    });
  });

  describe('lixeira', () => {
    it('remove manda para a lixeira, só com o filtro de dono', async () => {
      repo.existsBy.mockResolvedValue(true);
      await service.remove(7, 3);
      expect(repo.softDelete).toHaveBeenCalledWith({ id: 3, userId: 7 });
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('restore devolve a nota sem mexer no slug se está livre', async () => {
      repo.findOne
        .mockResolvedValueOnce({
          id: 3,
          slug: 'sql',
          externalId: null,
          source: 'manual',
          deletedAt: new Date(),
        } as Article)
        .mockResolvedValueOnce({ id: 3 } as Article);
      await service.restore(7, 3);
      expect(repo.restore).toHaveBeenCalledWith({ id: 3, userId: 7 });
      expect(repo.update).not.toHaveBeenCalled();
      expect(links.relinkUnresolved).toHaveBeenCalledWith(7);
    });

    it('restore troca o slug se outra nota ficou com ele', async () => {
      repo.findOne
        .mockResolvedValueOnce({
          id: 3,
          slug: 'sql',
          externalId: null,
          source: 'manual',
          deletedAt: new Date(),
        } as Article)
        .mockResolvedValueOnce({ id: 3 } as Article);
      repo.existsBy
        .mockResolvedValueOnce(true) // slug "sql" ocupado
        .mockResolvedValueOnce(false); // "sql-2" livre
      await service.restore(7, 3);
      expect(repo.update).toHaveBeenCalledWith(
        { id: 3, userId: 7 },
        { slug: 'sql-2' },
      );
    });

    it('restore e exclusão definitiva dão 404 para nota que não está na lixeira', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.restore(7, 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.removePermanently(7, 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('exclusão definitiva usa o filtro de dono', async () => {
      repo.findOne.mockResolvedValue({
        id: 3,
        deletedAt: new Date(),
      } as Article);
      await service.removePermanently(7, 3);
      expect(repo.delete).toHaveBeenCalledWith({ id: 3, userId: 7 });
    });

    it('esvaziar a lixeira só atinge notas do usuário', async () => {
      repo.delete.mockResolvedValue({ affected: 4, raw: [] });
      await expect(service.emptyTrash(7)).resolves.toBe(4);
      expect(repo.delete).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 7 }),
      );
    });
  });

  it('findOne lança 404 quando não encontra', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne(7, 123)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  describe('isolamento por usuário (IDOR)', () => {
    it('findOne filtra pelo dono na própria consulta', async () => {
      repo.findOne.mockResolvedValue({ id: 3 } as Article);
      await service.findOne(7, 3);
      expect(repo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 3, userId: 7 } }),
      );
    });

    it('findBySlug filtra pelo dono', async () => {
      repo.findOne.mockResolvedValue({ id: 3 } as Article);
      await service.findBySlug(7, 'sql');
      expect(repo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { slug: 'sql', userId: 7 } }),
      );
    });

    it('remove não apaga nota de outro usuário', async () => {
      repo.existsBy.mockResolvedValue(false);
      await expect(service.remove(7, 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.existsBy).toHaveBeenCalledWith({ id: 3, userId: 7 });
      expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('create valida categoria, tags e slug dentro do usuário', async () => {
      repo.findOne.mockResolvedValue({ id: 1 } as Article);
      await service.create(7, {
        title: 'SQL',
        content: 'x',
        categoryId: 2,
        tagIds: [4],
      });
      expect(categories.findOne).toHaveBeenCalledWith(7, 2);
      expect(tags.findByIds).toHaveBeenCalledWith(7, [4]);
      expect(repo.existsBy).toHaveBeenCalledWith({ userId: 7, slug: 'sql' });
    });

    it('update valida a nova categoria dentro do usuário', async () => {
      repo.findOne.mockResolvedValue({
        id: 1,
        title: 'T',
        content: 'c',
        categoryId: 1,
        aliases: [],
      } as unknown as Article);
      await service.update(7, 1, { categoryId: 9 });
      expect(categories.findOne).toHaveBeenCalledWith(7, 9);
    });

    it('upsertExternal procura a aula existente só entre as do usuário', async () => {
      repo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 1 } as Article);
      await service.upsertExternal({
        source: 'n8n',
        externalId: 'x',
        title: 'X',
        content: 'x',
        category: { id: 5 } as Category,
        tags: [],
        userId: 7,
      });
      expect(repo.findOne).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: { userId: 7, source: 'n8n', externalId: 'x' },
        }),
      );
    });
  });
});
