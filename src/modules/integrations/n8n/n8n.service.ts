import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';
import { ArticlesService } from '../../articles/articles.service';
import { CategoriesService } from '../../categories/categories.service';
import { StudyPlansService } from '../../study-plans/study-plans.service';
import { TagsService } from '../../tags/tags.service';
import { UsersService } from '../../users/users.service';
import { N8nLessonDto } from './dto/n8n-lesson.dto';
import { N8nRoadmapDto } from './dto/n8n-roadmap.dto';
import { DeliveryOutcome } from './webhook-delivery.entity';
import { WebhookDeliveriesService } from './webhook-deliveries.service';

export interface LessonResult {
  status: 'created' | 'updated';
  id: number;
  slug: string;
  noteStatus: string;
}

@Injectable()
export class N8nService {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly categoriesService: CategoriesService,
    private readonly tagsService: TagsService,
    private readonly usersService: UsersService,
    private readonly deliveries: WebhookDeliveriesService,
    private readonly studyPlansService: StudyPlansService,
  ) {}

  async pendingRoadmap() {
    const owner = await this.usersService.findOwner();
    return { plan: await this.studyPlansService.findPendingRoadmap(owner.id) };
  }

  async receiveRoadmap(planId: number, dto: N8nRoadmapDto) {
    const owner = await this.usersService.findOwner();
    const plan = await this.studyPlansService.fillRoadmap(
      owner.id,
      planId,
      dto.topics,
    );
    return { planId, topics: plan.topics.length };
  }

  async nextLesson() {
    const owner = await this.usersService.findOwner();
    return this.studyPlansService.findNextLessonTopic(owner.id);
  }

  async receiveLesson(dto: N8nLessonDto): Promise<LessonResult> {
    // A chave do n8n ainda é única; as aulas vão para o dono da base.
    const owner = await this.usersService.findOwner();
    return this.process(owner.id, dto, null);
  }

  /** Reenvia uma entrega registrada, como se o n8n tivesse chamado de novo. */
  async replay(userId: number, deliveryId: number): Promise<LessonResult> {
    const delivery = await this.deliveries.findOne(userId, deliveryId);
    return this.process(
      userId,
      delivery.payload as unknown as N8nLessonDto,
      delivery.id,
    );
  }

  /** Processa a aula e registra o resultado, inclusive os erros e conflitos. */
  private async process(
    userId: number,
    dto: N8nLessonDto,
    replayOf: number | null,
  ): Promise<LessonResult> {
    const payload = instanceToPlain(dto);
    const base = {
      userId,
      payload,
      externalId: dto.externalId ?? null,
      title: dto.title ?? null,
      replayOf,
    };

    try {
      const result = await this.ingest(userId, dto);
      await this.deliveries.record({
        ...base,
        outcome: result.status,
        httpStatus:
          result.status === 'created' ? HttpStatus.CREATED : HttpStatus.OK,
        articleId: result.id,
        error: null,
      });
      return result;
    } catch (error) {
      const httpStatus: number =
        error instanceof HttpException
          ? error.getStatus()
          : HttpStatus.INTERNAL_SERVER_ERROR;
      const outcome: DeliveryOutcome =
        httpStatus === 409 ? 'conflict' : 'error';
      await this.deliveries.record({
        ...base,
        outcome,
        httpStatus,
        articleId: null,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  private async ingest(
    userId: number,
    dto: N8nLessonDto,
  ): Promise<LessonResult> {
    // Antes de criar a nota: tópico inexistente ou alheio não deixa resto.
    if (dto.topicId != null) {
      await this.studyPlansService.assertTopicOwned(userId, dto.topicId);
    }

    const [category, tags] = await Promise.all([
      this.categoriesService.findOrCreateByName(userId, dto.category),
      this.tagsService.findOrCreateByNames(userId, dto.tags ?? []),
    ]);

    const { article, created } = await this.articlesService.upsertExternal({
      source: 'n8n',
      externalId: dto.externalId,
      title: dto.title,
      content: dto.content,
      category,
      tags,
      userId,
      series: dto.series,
      seriesPosition: dto.seriesPosition,
      metadata: dto.metadata,
    });

    if (dto.topicId != null) {
      await this.studyPlansService.linkLesson(dto.topicId, article.id);
    }

    return {
      status: created ? 'created' : 'updated',
      id: article.id,
      slug: article.slug,
      noteStatus: article.status,
    };
  }
}
