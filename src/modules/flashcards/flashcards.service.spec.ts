import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ArticlesService } from '../articles/articles.service';
import { PomodoroSettingsService } from '../pomodoro/pomodoro-settings.service';
import { FlashcardReview } from './flashcard-review.entity';
import { Flashcard } from './flashcard.entity';
import { FlashcardsService } from './flashcards.service';

/** Cartão com o estado SM-2; o getter `state` vem da classe de verdade. */
const card = (data: Partial<Flashcard> = {}): Flashcard =>
  Object.assign(new Flashcard(), {
    id: 1,
    userId: 7,
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    dueOn: '2026-12-22',
    lastReviewedAt: null,
    suspended: false,
    ...data,
  });

describe('FlashcardsService', () => {
  let service: FlashcardsService;
  let cards: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    delete: jest.Mock;
    query: jest.Mock;
    createQueryBuilder: jest.Mock;
    manager: { transaction: jest.Mock };
  };
  let articles: { assertOwned: jest.Mock; findOne: jest.Mock };
  let manager: { update: jest.Mock; insert: jest.Mock };
  let qb: Record<string, jest.Mock>;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-22T15:00:00Z'));
    manager = { update: jest.fn(), insert: jest.fn() };
    qb = {};
    for (const name of [
      'leftJoin',
      'addSelect',
      'where',
      'andWhere',
      'orderBy',
      'addOrderBy',
      'limit',
    ]) {
      qb[name] = jest.fn(() => qb);
    }
    qb.getOne = jest.fn();
    qb.getMany = jest.fn().mockResolvedValue([]);

    cards = {
      create: jest.fn((data: object) => data),
      save: jest.fn((data: unknown) => Promise.resolve(data)),
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn(),
      query: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
      manager: {
        transaction: jest.fn((fn: (m: typeof manager) => Promise<void>) =>
          fn(manager),
        ),
      },
    };
    articles = {
      assertOwned: jest.fn().mockResolvedValue(undefined),
      findOne: jest.fn(),
    };
    const settings = {
      get: jest.fn().mockResolvedValue({ timezone: 'America/Sao_Paulo' }),
    };
    service = new FlashcardsService(
      cards as unknown as Repository<Flashcard>,
      {} as Repository<FlashcardReview>,
      articles as unknown as ArticlesService,
      settings as unknown as PomodoroSettingsService,
    );
  });

  afterEach(() => jest.useRealTimers());

  describe('criação', () => {
    it('cria para o usuário, vencendo hoje, validando a nota dentro do usuário', async () => {
      await service.create(7, { front: 'P', back: 'R', articleId: 3 });
      expect(articles.assertOwned).toHaveBeenCalledWith(7, 3);
      expect(cards.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 7,
          articleId: 3,
          dueOn: '2026-12-22',
        }),
      );
    });

    it('nota de outro usuário impede a criação', async () => {
      articles.assertOwned.mockRejectedValue(new NotFoundException());
      await expect(
        service.create(7, { front: 'P', back: 'R', articleId: 99 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(cards.save).not.toHaveBeenCalled();
    });

    it('from-note cria só as perguntas que ainda não são cartões', async () => {
      articles.findOne.mockResolvedValue({
        content: 'Q1 :: A1\nQ2 :: A2\nQ3 :: A3',
      });
      cards.find.mockResolvedValue([{ front: 'Q2' }]);

      const result = await service.createFromNote(7, 3);

      expect(result).toMatchObject({ found: 3, created: 2, skipped: 1 });
      expect(cards.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 7, articleId: 3 } }),
      );
      const saved = (cards.save.mock.calls as unknown[][])[0][0] as {
        front: string;
      }[];
      expect(saved.map((c) => c.front)).toEqual(['Q1', 'Q3']);
    });

    it('from-note não grava nada se tudo já existe', async () => {
      articles.findOne.mockResolvedValue({ content: 'Q1 :: A1' });
      cards.find.mockResolvedValue([{ front: 'Q1' }]);
      const result = await service.createFromNote(7, 3);
      expect(result.created).toBe(0);
      expect(cards.save).not.toHaveBeenCalled();
    });
  });

  describe('isolamento por usuário', () => {
    it('findOne filtra pelo dono na consulta', async () => {
      qb.getOne.mockResolvedValue(card());
      await service.findOne(7, 1);
      expect(qb.where).toHaveBeenCalledWith('card.userId = :userId', {
        userId: 7,
      });
    });

    it('cartão de outro usuário é 404', async () => {
      qb.getOne.mockResolvedValue(null);
      await expect(service.findOne(7, 1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.review(7, 1, 'good')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('remove só com o filtro de dono, e 404 se nada foi apagado', async () => {
      cards.delete.mockResolvedValue({ affected: 0 });
      await expect(service.remove(7, 1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(cards.delete).toHaveBeenCalledWith({ id: 1, userId: 7 });
    });
  });

  describe('update', () => {
    it('desvincula da nota com null e pausa o cartão', async () => {
      qb.getOne.mockResolvedValue(card({ articleId: 3 }));
      await service.update(7, 1, { articleId: null, suspended: true });
      expect(articles.assertOwned).not.toHaveBeenCalled();
      expect(cards.save).toHaveBeenCalledWith(
        expect.objectContaining({ articleId: null, suspended: true }),
      );
    });

    it('valida a nova nota dentro do usuário', async () => {
      qb.getOne.mockResolvedValue(card());
      await service.update(7, 1, { articleId: 5 });
      expect(articles.assertOwned).toHaveBeenCalledWith(7, 5);
    });
  });

  describe('review', () => {
    it('reagenda pelo SM-2 e registra o histórico, na mesma transação', async () => {
      qb.getOne.mockResolvedValue(card());
      await service.review(7, 1, 'good');

      expect(cards.manager.transaction).toHaveBeenCalled();
      expect(manager.update).toHaveBeenCalledWith(
        Flashcard,
        { id: 1, userId: 7 },
        expect.objectContaining({
          intervalDays: 1,
          repetitions: 1,
          dueOn: '2026-12-23',
        }),
      );
      expect(manager.insert).toHaveBeenCalledWith(
        FlashcardReview,
        expect.objectContaining({
          userId: 7,
          flashcardId: 1,
          grade: 'good',
          wasNew: true,
          intervalBefore: 0,
          intervalAfter: 1,
          reviewedOn: '2026-12-22',
        }),
      );
    });

    it('errar volta o cartão para hoje e conta um lapso', async () => {
      qb.getOne.mockResolvedValue(
        card({
          intervalDays: 15,
          repetitions: 3,
          lastReviewedAt: new Date('2026-12-01'),
        }),
      );
      await service.review(7, 1, 'again');
      expect(manager.update).toHaveBeenCalledWith(
        Flashcard,
        { id: 1, userId: 7 },
        expect.objectContaining({
          intervalDays: 0,
          repetitions: 0,
          lapses: 1,
          dueOn: '2026-12-22',
        }),
      );
      expect(manager.insert).toHaveBeenCalledWith(
        FlashcardReview,
        expect.objectContaining({ wasNew: false, intervalBefore: 15 }),
      );
    });

    it('usa o dia do fuso do usuário, não o do servidor (UTC)', async () => {
      jest.setSystemTime(new Date('2026-12-23T01:30:00Z')); // ainda dia 22 em São Paulo
      qb.getOne.mockResolvedValue(card());
      await service.review(7, 1, 'good');
      expect(manager.insert).toHaveBeenCalledWith(
        FlashcardReview,
        expect.objectContaining({ reviewedOn: '2026-12-22' }),
      );
    });
  });

  describe('queue', () => {
    it('traz vencidos primeiro, depois novos até o limite diário', async () => {
      cards.query.mockResolvedValue([{ due: 2, newTotal: 20, newToday: 8 }]);
      const due = [
        card({ id: 1, lastReviewedAt: new Date() }),
        card({ id: 2, lastReviewedAt: new Date() }),
      ];
      const fresh = [card({ id: 3 }), card({ id: 4 })];
      qb.getMany.mockResolvedValueOnce(due).mockResolvedValueOnce(fresh);

      const result = await service.queue(7, { limit: 50, newLimit: 10 });

      expect(result.counts).toEqual({
        due: 2,
        newAvailable: 20,
        newRemainingToday: 2, // 10 - 8 já vistos hoje
        total: 4,
      });
      expect(result.cards.map((c) => c.id)).toEqual([1, 2, 3, 4]);
      // Cada cartão traz o intervalo de cada botão.
      expect(result.cards[2].preview).toEqual({
        again: 0,
        hard: 1,
        good: 1,
        easy: 4,
      });
      expect(qb.limit).toHaveBeenLastCalledWith(2); // só 2 novos cabem hoje
    });

    it('não busca novos quando o limite diário já foi usado', async () => {
      cards.query.mockResolvedValue([{ due: 1, newTotal: 5, newToday: 10 }]);
      qb.getMany.mockResolvedValueOnce([
        card({ id: 1, lastReviewedAt: new Date() }),
      ]);
      const result = await service.queue(7, { limit: 50, newLimit: 10 });
      expect(qb.getMany).toHaveBeenCalledTimes(1);
      expect(result.counts.newRemainingToday).toBe(0);
      expect(result.counts.total).toBe(1);
    });

    it('o limite da fila divide o espaço entre vencidos e novos', async () => {
      cards.query.mockResolvedValue([{ due: 3, newTotal: 9, newToday: 0 }]);
      qb.getMany.mockResolvedValueOnce([
        card({ id: 1, lastReviewedAt: new Date() }),
        card({ id: 2, lastReviewedAt: new Date() }),
        card({ id: 3, lastReviewedAt: new Date() }),
      ]);
      qb.getMany.mockResolvedValueOnce([]);
      await service.queue(7, { limit: 5, newLimit: 10 });
      expect(qb.limit).toHaveBeenLastCalledWith(2); // 5 - 3 vencidos
    });
  });

  describe('state', () => {
    it('new, learning e review', () => {
      expect(card().state).toBe('new');
      expect(card({ lastReviewedAt: new Date(), repetitions: 0 }).state).toBe(
        'learning',
      );
      expect(card({ lastReviewedAt: new Date(), repetitions: 2 }).state).toBe(
        'review',
      );
    });
  });
});
