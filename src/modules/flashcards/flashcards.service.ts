import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm';
import { Paginated, paginate } from '../../common/dto/pagination.dto';
import { addDays, todayIn } from '../../common/utils/date';
import { escapeLike } from '../../common/utils/tag-slug';
import { ArticlesService } from '../articles/articles.service';
import { PomodoroSettingsService } from '../pomodoro/pomodoro-settings.service';
import {
  BulkCreateFlashcardsDto,
  CreateFlashcardDto,
  FlashcardStatsQueryDto,
  ListFlashcardsQueryDto,
  QueueQueryDto,
  UpdateFlashcardDto,
} from './dto/flashcard.dto';
import { FlashcardReview } from './flashcard-review.entity';
import { Flashcard } from './flashcard.entity';
import { extractNoteCards } from './note-cards';
import { Grade, previewIntervals, schedule, SrsState } from './sm2';

const stateOf = (card: Flashcard): SrsState => ({
  easeFactor: card.easeFactor,
  intervalDays: card.intervalDays,
  repetitions: card.repetitions,
  lapses: card.lapses,
});

/** Cartão com os intervalos de cada botão, para o front rotular "1d / 6d / 15d". */
export type QueueCard = Flashcard & {
  preview: Record<Grade, number>;
};

/** Todas as operações são restritas aos cartões do próprio usuário (404 para os de outros). */
@Injectable()
export class FlashcardsService {
  constructor(
    @InjectRepository(Flashcard)
    private readonly cardsRepository: Repository<Flashcard>,
    @InjectRepository(FlashcardReview)
    private readonly reviewsRepository: Repository<FlashcardReview>,
    private readonly articlesService: ArticlesService,
    private readonly settingsService: PomodoroSettingsService,
  ) {}

  // ------------------------------------------------------------- cartões

  async create(userId: number, dto: CreateFlashcardDto): Promise<Flashcard> {
    if (dto.articleId !== undefined) {
      await this.articlesService.assertOwned(userId, dto.articleId);
    }
    const today = await this.today(userId);
    return this.cardsRepository.save(
      this.cardsRepository.create({
        userId,
        articleId: dto.articleId ?? null,
        front: dto.front,
        back: dto.back,
        dueOn: today,
      }),
    );
  }

  async createBulk(
    userId: number,
    dto: BulkCreateFlashcardsDto,
  ): Promise<Flashcard[]> {
    if (dto.articleId !== undefined) {
      await this.articlesService.assertOwned(userId, dto.articleId);
    }
    const today = await this.today(userId);
    return this.cardsRepository.save(
      dto.cards.map((card) =>
        this.cardsRepository.create({
          userId,
          articleId: dto.articleId ?? null,
          front: card.front,
          back: card.back,
          dueOn: today,
        }),
      ),
    );
  }

  /**
   * Cria cartões a partir das linhas `Pergunta :: Resposta` da nota.
   * Perguntas que já viraram cartão dessa nota são puladas.
   */
  async createFromNote(userId: number, articleId: number) {
    const note = await this.articlesService.findOne(userId, articleId);
    const found = extractNoteCards(note.content);

    const existing = new Set(
      (
        await this.cardsRepository.find({
          where: { userId, articleId },
          select: { front: true },
        })
      ).map((card) => card.front),
    );
    const fresh = found.filter((card) => !existing.has(card.front));
    const created = fresh.length
      ? await this.createBulk(userId, { articleId, cards: fresh })
      : [];
    return {
      found: found.length,
      created: created.length,
      skipped: found.length - created.length,
      cards: created,
    };
  }

  async findAll(
    userId: number,
    query: ListFlashcardsQueryDto,
  ): Promise<Paginated<Flashcard>> {
    const qb = this.cardsRepository
      .createQueryBuilder('card')
      .where('card.userId = :userId', { userId });

    if (query.articleId !== undefined) {
      qb.andWhere('card.articleId = :articleId', {
        articleId: query.articleId,
      });
    }
    if (query.suspended !== undefined) {
      qb.andWhere('card.suspended = :suspended', {
        suspended: query.suspended,
      });
    }
    if (query.state === 'new') {
      qb.andWhere('card.lastReviewedAt IS NULL');
    } else if (query.state === 'learning') {
      qb.andWhere('card.lastReviewedAt IS NOT NULL AND card.repetitions = 0');
    } else if (query.state === 'review') {
      qb.andWhere('card.repetitions > 0');
    }
    if (query.due) {
      qb.andWhere('card.dueOn <= :today', { today: await this.today(userId) });
    }
    if (query.search) {
      const like = `%${escapeLike(query.search)}%`;
      qb.andWhere(
        new Brackets((inner) =>
          inner
            .where(`card.front ILIKE :like ESCAPE '\\'`, { like })
            .orWhere(`card.back ILIKE :like ESCAPE '\\'`, { like }),
        ),
      );
    }

    const [data, total] = await qb
      .orderBy('card.dueOn', 'ASC')
      .addOrderBy('card.id', 'ASC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    return paginate(data, total, query);
  }

  async findOne(userId: number, id: number): Promise<Flashcard> {
    const card = await this.baseQuery(userId, true)
      .andWhere('card.id = :id', { id })
      .getOne();
    if (!card) {
      throw new NotFoundException(`Cartão ${id} não encontrado.`);
    }
    return card;
  }

  async update(
    userId: number,
    id: number,
    dto: UpdateFlashcardDto,
  ): Promise<Flashcard> {
    const card = await this.findOne(userId, id);
    if (dto.articleId !== undefined && dto.articleId !== null) {
      await this.articlesService.assertOwned(userId, dto.articleId);
    }
    if (dto.front !== undefined) card.front = dto.front;
    if (dto.back !== undefined) card.back = dto.back;
    if (dto.suspended !== undefined) card.suspended = dto.suspended;
    if (dto.articleId !== undefined) {
      card.articleId = dto.articleId;
      // Sem isso o TypeORM usaria a relação carregada e ignoraria o novo articleId.
      card.article = null;
    }
    await this.cardsRepository.save(card);
    return this.findOne(userId, id);
  }

  async remove(userId: number, id: number): Promise<void> {
    const result = await this.cardsRepository.delete({ id, userId });
    if (!result.affected) {
      throw new NotFoundException(`Cartão ${id} não encontrado.`);
    }
  }

  // ------------------------------------------------------------- revisão

  /**
   * Fila de hoje: primeiro os cartões vencidos (os mais atrasados antes),
   * depois os novos, respeitando o limite diário de novos.
   */
  async queue(userId: number, { limit, newLimit }: QueueQueryDto) {
    const today = await this.today(userId);
    const counts = await this.counts(userId, today, newLimit);

    const dueCards = await this.baseQuery(userId)
      .andWhere('card.lastReviewedAt IS NOT NULL AND card.dueOn <= :today', {
        today,
      })
      .orderBy('card.dueOn', 'ASC')
      .addOrderBy('card.id', 'ASC')
      .limit(limit)
      .getMany();

    const room = Math.min(counts.newRemainingToday, limit - dueCards.length);
    const newCards =
      room > 0
        ? await this.baseQuery(userId)
            .andWhere('card.lastReviewedAt IS NULL')
            .orderBy('card.id', 'ASC')
            .limit(room)
            .getMany()
        : [];

    const cards: QueueCard[] = [...dueCards, ...newCards].map((card) =>
      Object.assign(card, { preview: previewIntervals(stateOf(card)) }),
    );
    return { date: today, counts, cards };
  }

  /** Quantos cartões estão vencidos e quantos novos ainda podem entrar hoje. */
  async counts(userId: number, today: string, newLimit = 10) {
    const [row] = await this.cardsRepository.query<
      { due: number; newTotal: number; newToday: number }[]
    >(
      `SELECT
         (SELECT COUNT(*)::int FROM flashcard
           WHERE "userId" = $1 AND NOT suspended
             AND "lastReviewedAt" IS NOT NULL AND "dueOn" <= $2) AS due,
         (SELECT COUNT(*)::int FROM flashcard
           WHERE "userId" = $1 AND NOT suspended
             AND "lastReviewedAt" IS NULL) AS "newTotal",
         (SELECT COUNT(*)::int FROM flashcard_review
           WHERE "userId" = $1 AND "reviewedOn" = $2 AND "wasNew") AS "newToday"`,
      [userId, today],
    );
    const newRemainingToday = Math.max(0, newLimit - row.newToday);
    return {
      due: row.due,
      newAvailable: row.newTotal,
      newRemainingToday,
      /** Cartões que a fila de hoje deve trazer. */
      total: row.due + Math.min(row.newTotal, newRemainingToday),
    };
  }

  /** Registra a nota dada pelo usuário e reagenda o cartão. */
  async review(userId: number, id: number, grade: Grade) {
    const card = await this.findOne(userId, id);
    const today = await this.today(userId);
    const before = stateOf(card);
    const after = schedule(before, grade);
    const wasNew = card.lastReviewedAt === null;

    await this.cardsRepository.manager.transaction(async (manager) => {
      await manager.update(
        Flashcard,
        { id, userId },
        {
          ...after,
          dueOn: addDays(today, after.intervalDays),
          lastReviewedAt: new Date(),
        },
      );
      await manager.insert(FlashcardReview, {
        userId,
        flashcardId: id,
        grade,
        wasNew,
        intervalBefore: before.intervalDays,
        intervalAfter: after.intervalDays,
        easeAfter: after.easeFactor,
        reviewedOn: today,
      });
    });
    return this.findOne(userId, id);
  }

  // --------------------------------------------------------- estatísticas

  async stats(userId: number, { days }: FlashcardStatsQueryDto) {
    const today = await this.today(userId);
    const since = addDays(today, -(days - 1));

    const daily = await this.reviewsRepository.query<
      { date: string; reviews: number; newCards: number; correct: number }[]
    >(
      `SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
              COUNT(r.id)::int AS reviews,
              (COUNT(r.id) FILTER (WHERE r."wasNew"))::int AS "newCards",
              (COUNT(r.id) FILTER (WHERE r.grade <> 'again'))::int AS correct
         FROM generate_series($2::date, $3::date, interval '1 day') AS d(day)
         LEFT JOIN flashcard_review r
           ON r."userId" = $1 AND r."reviewedOn" = d.day::date
        GROUP BY d.day ORDER BY d.day`,
      [userId, since, today],
    );

    const [cardsByState] = await this.cardsRepository.query<
      {
        newCards: number;
        learning: number;
        review: number;
        suspended: number;
      }[]
    >(
      `SELECT
         (COUNT(*) FILTER (WHERE NOT suspended AND "lastReviewedAt" IS NULL))::int AS "newCards",
         (COUNT(*) FILTER (WHERE NOT suspended AND "lastReviewedAt" IS NOT NULL AND repetitions = 0))::int AS learning,
         (COUNT(*) FILTER (WHERE NOT suspended AND repetitions > 0))::int AS review,
         (COUNT(*) FILTER (WHERE suspended))::int AS suspended
       FROM flashcard WHERE "userId" = $1`,
      [userId],
    );

    const forecastRows = await this.cardsRepository.query<
      { date: string; cards: number }[]
    >(
      `SELECT to_char(GREATEST("dueOn", $2::date), 'YYYY-MM-DD') AS date,
              COUNT(*)::int AS cards
         FROM flashcard
        WHERE "userId" = $1 AND NOT suspended AND "lastReviewedAt" IS NOT NULL
          AND "dueOn" <= $3::date
        GROUP BY 1 ORDER BY 1`,
      [userId, today, addDays(today, 13)],
    );
    const forecastByDate = new Map(forecastRows.map((r) => [r.date, r.cards]));
    // Os atrasados entram em "hoje", porque é quando você vai revisá-los.
    const forecast = Array.from({ length: 14 }, (_, i) => {
      const date = addDays(today, i);
      return { date, cards: forecastByDate.get(date) ?? 0 };
    });

    const totalReviews = daily.reduce((sum, d) => sum + d.reviews, 0);
    const totalCorrect = daily.reduce((sum, d) => sum + d.correct, 0);
    return {
      date: today,
      days,
      today: daily[daily.length - 1],
      cards: cardsByState,
      /** % de revisões que não foram "again" no período. */
      retentionPercent: totalReviews
        ? Math.round((totalCorrect / totalReviews) * 100)
        : null,
      totalReviews,
      daily,
      forecast,
    };
  }

  // ------------------------------------------------------------- internos

  /** Cartões do usuário com título e slug da nota de origem; sem os pausados, a menos que `withSuspended`. */
  private baseQuery(
    userId: number,
    withSuspended = false,
  ): SelectQueryBuilder<Flashcard> {
    const qb = this.cardsRepository
      .createQueryBuilder('card')
      .leftJoin('card.article', 'article')
      .addSelect(['article.id', 'article.title', 'article.slug'])
      .where('card.userId = :userId', { userId });
    return withSuspended ? qb : qb.andWhere('NOT card.suspended');
  }

  /** "Hoje" no fuso das configurações do usuário. */
  private async today(userId: number): Promise<string> {
    const { timezone } = await this.settingsService.get(userId);
    return todayIn(timezone);
  }
}
