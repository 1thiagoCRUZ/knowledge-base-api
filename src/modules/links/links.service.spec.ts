import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Article } from '../articles/article.entity';
import { LinksService } from './links.service';
import { NoteLink } from './note-link.entity';

const note = (id: number, title: string, extra: Partial<Article> = {}) =>
  ({
    id,
    title,
    slug: title.toLowerCase().replace(/\s+/g, '-'),
    titleKey: title.toLowerCase().replace(/\s+/g, '-'),
    aliasKeys: [],
    status: 'active',
    isPinned: false,
    categoryId: null,
    tags: [],
    ...extra,
  }) as Article;

describe('LinksService', () => {
  let service: LinksService;
  let linksRepo: {
    find: jest.Mock;
    delete: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
  };
  let articlesRepo: { find: jest.Mock; existsBy: jest.Mock };

  beforeEach(() => {
    linksRepo = {
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
    };
    articlesRepo = {
      find: jest.fn().mockResolvedValue([]),
      existsBy: jest.fn().mockResolvedValue(true),
    };
    service = new LinksService(
      linksRepo as unknown as Repository<NoteLink>,
      articlesRepo as unknown as Repository<Article>,
    );
  });

  describe('sync', () => {
    it('apaga os links antigos da nota e grava os atuais já resolvidos', async () => {
      articlesRepo.find.mockResolvedValue([note(1, 'Origem'), note(2, 'SQL')]);
      await service.sync(7, 1, 'veja [[SQL]] e [[Ainda não existe]]');

      expect(linksRepo.delete).toHaveBeenCalledWith({ sourceId: 1, userId: 7 });
      expect(linksRepo.insert).toHaveBeenCalledWith([
        expect.objectContaining({ targetId: 2, targetKey: 'sql', userId: 7 }),
        expect.objectContaining({
          targetId: null,
          targetTitle: 'Ainda não existe',
        }),
      ]);
    });

    it('ignora link da nota para ela mesma', async () => {
      articlesRepo.find.mockResolvedValue([note(1, 'Eu')]);
      await service.sync(7, 1, '[[Eu]] [[Outra]]');
      const inserted = (linksRepo.insert.mock.calls as unknown[][])[0][0] as {
        targetKey: string;
      }[];
      expect(inserted.map((l) => l.targetKey)).toEqual(['outra']);
    });

    it('não insere nada quando não há links', async () => {
      await service.sync(7, 1, 'texto puro');
      expect(linksRepo.delete).toHaveBeenCalled();
      expect(linksRepo.insert).not.toHaveBeenCalled();
    });
  });

  describe('relinkUnresolved', () => {
    it('liga links pendentes quando a nota passa a existir', async () => {
      linksRepo.find.mockResolvedValue([
        { id: 10, sourceId: 1, targetKey: 'nova-nota' },
        { id: 11, sourceId: 1, targetKey: 'continua-faltando' },
      ]);
      articlesRepo.find.mockResolvedValue([note(1, 'A'), note(5, 'Nova nota')]);

      await service.relinkUnresolved(7);

      expect(linksRepo.update).toHaveBeenCalledTimes(1);
      expect(linksRepo.update).toHaveBeenCalledWith(
        { id: 10 },
        { targetId: 5 },
      );
    });
  });

  describe('backlinks e links de saída', () => {
    it('dão 404 para nota de outro usuário', async () => {
      articlesRepo.existsBy.mockResolvedValue(false);
      await expect(service.backlinks(7, 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.outgoing(7, 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(articlesRepo.existsBy).toHaveBeenCalledWith({ id: 3, userId: 7 });
    });
  });

  describe('graph', () => {
    const notes = [
      note(1, 'A'),
      note(2, 'B'),
      note(3, 'C'),
      note(4, 'Arquivada', { status: 'archived' }),
      note(5, 'Sozinha'),
    ];
    const links = [
      { sourceId: 1, targetId: 2, targetTitle: 'B', targetKey: 'b' },
      { sourceId: 2, targetId: 3, targetTitle: 'C', targetKey: 'c' },
      {
        sourceId: 1,
        targetId: 4,
        targetTitle: 'Arquivada',
        targetKey: 'arquivada',
      },
      {
        sourceId: 3,
        targetId: null,
        targetTitle: 'Fantasma',
        targetKey: 'fantasma',
      },
    ];

    beforeEach(() => {
      articlesRepo.find.mockResolvedValue(notes);
      linksRepo.find.mockResolvedValue(links);
    });

    it('esconde arquivadas e conta as ligações de cada nó', async () => {
      const { nodes, edges } = await service.graph(7, { depth: 2 });
      expect(nodes.map((n) => n.id)).toEqual([1, 2, 3, 5]);
      expect(edges).toEqual([
        { source: 1, target: 2 },
        { source: 2, target: 3 },
      ]);
      const byId = new Map(nodes.map((n) => [n.id, n.linkCount]));
      expect(byId.get(2)).toBe(2);
      expect(byId.get(5)).toBe(0); // órfã
    });

    it('inclui arquivadas e fantasmas quando pedido', async () => {
      const { nodes, edges } = await service.graph(7, {
        depth: 2,
        includeArchived: true,
        includeUnresolved: true,
      });
      expect(nodes.map((n) => n.id)).toContain(4);
      const ghost = nodes.find((n) => n.unresolved);
      expect(ghost).toMatchObject({
        id: 'unresolved:fantasma',
        title: 'Fantasma',
      });
      expect(edges).toContainEqual({
        source: 3,
        target: 'unresolved:fantasma',
      });
    });

    it('grafo local respeita a profundidade', async () => {
      const depth1 = await service.graph(7, { depth: 1, center: 1 });
      expect(depth1.nodes.map((n) => n.id).sort()).toEqual([1, 2, 4]);

      const depth2 = await service.graph(7, { depth: 2, center: 1 });
      expect(depth2.nodes.map((n) => n.id).sort()).toEqual([1, 2, 3, 4]);
    });

    it('dá 404 se o centro não é do usuário', async () => {
      await expect(
        service.graph(7, { depth: 2, center: 99 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
