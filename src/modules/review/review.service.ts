import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { todayIn } from '../../common/utils/date';
import { Article } from '../articles/article.entity';
import { FlashcardsService } from '../flashcards/flashcards.service';
import { PomodoroSettingsService } from '../pomodoro/pomodoro-settings.service';
import { NoteRating, nextNoteReview } from './note-review';

const NOTES_PREVIEW_LIMIT = 20;

/** Tudo que pede revisão hoje: cartões vencidos e notas que voltam à rotação. */
@Injectable()
export class ReviewService {
  constructor(
    @InjectRepository(Article)
    private readonly articlesRepository: Repository<Article>,
    private readonly flashcardsService: FlashcardsService,
    private readonly settingsService: PomodoroSettingsService,
  ) {}

  async overview(userId: number) {
    const today = await this.today(userId);
    const dueNotes = this.articlesRepository
      .createQueryBuilder('note')
      .where('note.userId = :userId AND note.status = :status', {
        userId,
        status: 'active',
      })
      .andWhere(
        'note.nextReviewOn IS NOT NULL AND note.nextReviewOn <= :today',
        {
          today,
        },
      );

    const [flashcards, noteTotal, notes] = await Promise.all([
      this.flashcardsService.counts(userId, today),
      dueNotes.getCount(),
      dueNotes
        .clone()
        .select([
          'note.id',
          'note.title',
          'note.slug',
          'note.nextReviewOn',
          'note.reviewCount',
        ])
        .orderBy('note.nextReviewOn', 'ASC')
        .addOrderBy('note.id', 'ASC')
        .limit(NOTES_PREVIEW_LIMIT)
        .getMany(),
    ]);

    return {
      date: today,
      total: flashcards.total + noteTotal,
      flashcards,
      notes: {
        total: noteTotal,
        items: notes.map((note) => ({
          id: note.id,
          title: note.title,
          slug: note.slug,
          dueOn: note.nextReviewOn,
          reviewCount: note.reviewCount,
        })),
      },
    };
  }

  /** Entra (hoje) ou sai da rotação de revisão periódica. Entrar de novo não reinicia a data. */
  async setPlan(userId: number, id: number, enabled: boolean) {
    await this.assertOwned(userId, id);
    if (enabled) {
      const today = await this.today(userId);
      await this.articlesRepository.update(
        { id, userId, nextReviewOn: IsNull() },
        { nextReviewOn: today },
      );
    } else {
      await this.articlesRepository.update(
        { id, userId },
        { nextReviewOn: null },
      );
    }
    return this.state(userId, id);
  }

  /** Marca a nota como revisada e agenda a próxima revisão. */
  async markReviewed(userId: number, id: number, rating: NoteRating) {
    const note = await this.articlesRepository.findOne({
      where: { id, userId },
      select: { id: true, reviewCount: true },
    });
    if (!note) {
      throw new NotFoundException(`Artigo ${id} não encontrado.`);
    }
    const today = await this.today(userId);
    const next = nextNoteReview(note.reviewCount, rating, today);
    await this.articlesRepository.update(
      { id, userId },
      { ...next, lastReviewedAt: new Date() },
    );
    return this.state(userId, id);
  }

  private async state(userId: number, id: number) {
    const note = await this.articlesRepository.findOneOrFail({
      where: { id, userId },
      select: {
        id: true,
        reviewCount: true,
        nextReviewOn: true,
        lastReviewedAt: true,
      },
    });
    return {
      id: note.id,
      inRotation: note.nextReviewOn !== null,
      nextReviewOn: note.nextReviewOn,
      reviewCount: note.reviewCount,
      lastReviewedAt: note.lastReviewedAt,
    };
  }

  private async assertOwned(userId: number, id: number): Promise<void> {
    if (!(await this.articlesRepository.existsBy({ id, userId }))) {
      throw new NotFoundException(`Artigo ${id} não encontrado.`);
    }
  }

  private async today(userId: number): Promise<string> {
    const { timezone } = await this.settingsService.get(userId);
    return todayIn(timezone);
  }
}
