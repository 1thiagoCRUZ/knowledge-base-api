import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Article } from './article.entity';

export const TRASH_RETENTION_DAYS = 30;

/** Apaga de vez as notas que passaram o prazo na lixeira. */
@Injectable()
export class TrashPurgeService {
  private readonly logger = new Logger(TrashPurgeService.name);

  constructor(
    @InjectRepository(Article)
    private readonly articlesRepository: Repository<Article>,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeExpired(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(
      now.getTime() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    const result = await this.articlesRepository
      .createQueryBuilder()
      .delete()
      .from(Article)
      .where('"deletedAt" IS NOT NULL AND "deletedAt" < :cutoff', { cutoff })
      .execute();
    const removed = result.affected ?? 0;
    if (removed > 0) {
      this.logger.log(`${removed} nota(s) removida(s) da lixeira.`);
    }
    return removed;
  }
}
