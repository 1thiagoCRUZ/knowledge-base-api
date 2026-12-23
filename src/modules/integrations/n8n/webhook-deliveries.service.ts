import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { Paginated, paginate } from '../../../common/dto/pagination.dto';
import { ListDeliveriesQueryDto } from './dto/list-deliveries-query.dto';
import { WebhookDelivery } from './webhook-delivery.entity';

export const DELIVERY_RETENTION_DAYS = 90;

export type NewDelivery = Pick<
  WebhookDelivery,
  | 'userId'
  | 'outcome'
  | 'httpStatus'
  | 'payload'
  | 'externalId'
  | 'title'
  | 'articleId'
  | 'error'
  | 'replayOf'
>;

@Injectable()
export class WebhookDeliveriesService {
  private readonly logger = new Logger(WebhookDeliveriesService.name);

  constructor(
    @InjectRepository(WebhookDelivery)
    private readonly deliveriesRepository: Repository<WebhookDelivery>,
  ) {}

  /** Registra uma entrega. Falha ao registrar nunca pode derrubar o webhook. */
  async record(delivery: NewDelivery): Promise<void> {
    try {
      await this.deliveriesRepository.insert({
        ...delivery,
        source: 'n8n',
      } as QueryDeepPartialEntity<WebhookDelivery>);
    } catch (error) {
      this.logger.error(
        `Não foi possível registrar a entrega: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Lista sem o payload (que pode ser grande); use `findOne` para ver o corpo. */
  async findAll(
    userId: number,
    query: ListDeliveriesQueryDto,
  ): Promise<Paginated<WebhookDelivery>> {
    const qb = this.deliveriesRepository
      .createQueryBuilder('delivery')
      .select([
        'delivery.id',
        'delivery.outcome',
        'delivery.httpStatus',
        'delivery.externalId',
        'delivery.title',
        'delivery.articleId',
        'delivery.error',
        'delivery.replayOf',
        'delivery.createdAt',
      ])
      .where('delivery.userId = :userId', { userId });
    if (query.outcome) {
      qb.andWhere('delivery.outcome = :outcome', { outcome: query.outcome });
    }
    if (query.externalId) {
      qb.andWhere('delivery.externalId = :externalId', {
        externalId: query.externalId,
      });
    }
    const [data, total] = await qb
      .orderBy('delivery.createdAt', 'DESC')
      .addOrderBy('delivery.id', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    return paginate(data, total, query);
  }

  async findOne(userId: number, id: number): Promise<WebhookDelivery> {
    const delivery = await this.deliveriesRepository.findOneBy({ id, userId });
    if (!delivery) {
      throw new NotFoundException(`Entrega ${id} não encontrada.`);
    }
    return delivery;
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeOld(now: Date = new Date()): Promise<void> {
    const cutoff = new Date(
      now.getTime() - DELIVERY_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.deliveriesRepository.delete({ createdAt: LessThan(cutoff) });
  }
}
