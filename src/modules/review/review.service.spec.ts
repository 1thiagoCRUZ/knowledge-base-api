import { NotFoundException } from '@nestjs/common';
import { IsNull, Repository } from 'typeorm';
import { Article } from '../articles/article.entity';
import { FlashcardsService } from '../flashcards/flashcards.service';
import { PomodoroSettingsService } from '../pomodoro/pomodoro-settings.service';
import { ReviewService } from './review.service';

describe('ReviewService', () => {
  let service: ReviewService;
  let repo: {
    findOne: jest.Mock;
    findOneOrFail: jest.Mock;
    existsBy: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let flashcards: { counts: jest.Mock };
  let qb: Record<string, jest.Mock>;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-22T15:00:00Z'));
    qb = {};
    for (const name of [
      'where',
      'andWhere',
      'select',
      'orderBy',
      'addOrderBy',
      'limit',
    ]) {
      qb[name] = jest.fn(() => qb);
    }
    qb.clone = jest.fn(() => qb);
    qb.getCount = jest.fn().mockResolvedValue(0);
    qb.getMany = jest.fn().mockResolvedValue([]);
    repo = {
      findOne: jest.fn(),
      findOneOrFail: jest.fn().mockResolvedValue({
        id: 1,
        reviewCount: 1,
        nextReviewOn: '2026-12-25',
        lastReviewedAt: null,
      }),
      existsBy: jest.fn().mockResolvedValue(true),
      update: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
    };
    flashcards = {
      counts: jest.fn().mockResolvedValue({
        due: 4,
        newAvailable: 9,
        newRemainingToday: 3,
        total: 7,
      }),
    };
    service = new ReviewService(
      repo as unknown as Repository<Article>,
      flashcards as unknown as FlashcardsService,
      {
        get: jest.fn().mockResolvedValue({ timezone: 'America/Sao_Paulo' }),
      } as unknown as PomodoroSettingsService,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('overview soma cartões e notas e usa só notas ativas do usuário', async () => {
    qb.getCount.mockResolvedValue(2);
    qb.getMany.mockResolvedValue([
      {
        id: 5,
        title: 'A',
        slug: 'a',
        nextReviewOn: '2026-12-20',
        reviewCount: 2,
      },
    ]);

    const result = await service.overview(7);

    expect(result.total).toBe(9); // 7 cartões + 2 notas
    expect(result.notes.items).toEqual([
      { id: 5, title: 'A', slug: 'a', dueOn: '2026-12-20', reviewCount: 2 },
    ]);
    expect(qb.where).toHaveBeenCalledWith(
      expect.stringContaining('note.userId = :userId'),
      { userId: 7, status: 'active' },
    );
  });

  describe('setPlan', () => {
    it('entrar na rotação só preenche quando ainda está fora', async () => {
      await service.setPlan(7, 1, true);
      expect(repo.update).toHaveBeenCalledWith(
        { id: 1, userId: 7, nextReviewOn: IsNull() },
        { nextReviewOn: '2026-12-22' },
      );
    });

    it('sair da rotação limpa a data', async () => {
      await service.setPlan(7, 1, false);
      expect(repo.update).toHaveBeenCalledWith(
        { id: 1, userId: 7 },
        { nextReviewOn: null },
      );
    });

    it('nota de outro usuário é 404', async () => {
      repo.existsBy.mockResolvedValue(false);
      await expect(service.setPlan(7, 1, true)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('markReviewed', () => {
    it('sobe a escada e agenda a próxima revisão', async () => {
      repo.findOne.mockResolvedValue({ id: 1, reviewCount: 1 });
      await service.markReviewed(7, 1, 'good');
      expect(repo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1, userId: 7 } }),
      );
      expect(repo.update).toHaveBeenCalledWith(
        { id: 1, userId: 7 },
        expect.objectContaining({ reviewCount: 2, nextReviewOn: '2026-12-29' }),
      );
    });

    it('nota de outro usuário é 404', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.markReviewed(7, 1, 'good')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
