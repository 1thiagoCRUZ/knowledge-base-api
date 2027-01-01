import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { instanceToPlain } from 'class-transformer';
import { EntityManager, Repository } from 'typeorm';
import { Article } from '../articles/article.entity';
import { ArticlesService } from '../articles/articles.service';
import { RoadmapNotifier } from './roadmap-notifier';
import { StudyPlan } from './study-plan.entity';
import { StudyTopic, StudyTopicStatus } from './study-topic.entity';
import {
  AddStudyTopicsDto,
  CreateStudyPlanDto,
  ReorderStudyTopicsDto,
  UpdateStudyPlanDto,
} from './dto/study-plan.dto';
import {
  CreateStudyTopicDto,
  UpdateStudyTopicDto,
} from './dto/study-topic.dto';

export interface StudyPlanProgress {
  totalTopics: number;
  doneTopics: number;
  inProgressTopics: number;
  totalMinutes: number;
  doneMinutes: number;
  /** % de tópicos concluídos (0–100). */
  percentDone: number;
}

/** Mantém `completedAt` coerente com o status. */
export function applyTopicStatus(
  topic: Pick<StudyTopic, 'status' | 'completedAt'>,
  status: StudyTopicStatus,
  now: Date = new Date(),
): void {
  if (status === 'done' && topic.status !== 'done') {
    topic.completedAt = now;
  } else if (status !== 'done') {
    topic.completedAt = null;
  }
  topic.status = status;
}

export function summarizeTopics(
  topics: Pick<StudyTopic, 'status' | 'estimatedMinutes'>[],
): StudyPlanProgress {
  let doneTopics = 0;
  let inProgressTopics = 0;
  let totalMinutes = 0;
  let doneMinutes = 0;

  for (const topic of topics) {
    const minutes = topic.estimatedMinutes ?? 0;
    totalMinutes += minutes;
    if (topic.status === 'done') {
      doneTopics++;
      doneMinutes += minutes;
    } else if (topic.status === 'in_progress') {
      inProgressTopics++;
    }
  }

  return {
    totalTopics: topics.length,
    doneTopics,
    inProgressTopics,
    totalMinutes,
    doneMinutes,
    percentDone: topics.length
      ? Math.round((doneTopics / topics.length) * 100)
      : 0,
  };
}

@Injectable()
export class StudyPlansService {
  constructor(
    @InjectRepository(StudyPlan)
    private readonly plansRepository: Repository<StudyPlan>,
    @InjectRepository(StudyTopic)
    private readonly topicsRepository: Repository<StudyTopic>,
    private readonly articlesService: ArticlesService,
    private readonly notifier: RoadmapNotifier,
  ) {}

  // ---------------------------------------------------------------- planos

  async findAll(userId: number) {
    const plans = await this.plansRepository.find({
      where: { userId },
      relations: { topics: true },
      order: { updatedAt: 'DESC' },
    });
    return plans.map((plan) => {
      // instanceToPlain antes do spread para respeitar o @Exclude() de userId.
      const fields = instanceToPlain(plan);
      delete fields.topics;
      return { ...fields, progress: summarizeTopics(plan.topics) };
    });
  }

  /** Garante que o tópico existe e pertence a um plano do usuário. */
  async assertTopicOwned(userId: number, topicId: number): Promise<void> {
    const exists = await this.topicsRepository
      .createQueryBuilder('topic')
      .innerJoin('topic.plan', 'plan', 'plan.userId = :userId', { userId })
      .where('topic.id = :topicId', { topicId })
      .getExists();
    if (!exists) {
      throw new NotFoundException(`Tópico ${topicId} não encontrado.`);
    }
  }

  /** Minutos de foco (Pomodoro) gastos em cada tópico, contando blocos interrompidos também. */
  private async focusMinutesByTopic(
    userId: number,
    topicIds: number[],
  ): Promise<Map<number, number>> {
    if (topicIds.length === 0) {
      return new Map();
    }
    const rows = await this.topicsRepository.query<
      { topicId: number; seconds: number }[]
    >(
      `SELECT "topicId", SUM("durationSeconds")::int AS seconds
         FROM pomodoro_session
        WHERE "userId" = $1 AND type = 'focus' AND "topicId" = ANY($2::int[])
        GROUP BY "topicId"`,
      [userId, topicIds],
    );
    return new Map(
      rows.map((row) => [row.topicId, Math.round(row.seconds / 60)]),
    );
  }

  /** Busca full-text nos tópicos (título, módulo e anotações), só nos planos do usuário. */
  async searchTopics(userId: number, search: string, limit: number) {
    const vector = `public.kb_search_vector(topic.title || ' ' || coalesce(topic.module, '') || ' ' || coalesce(topic.notes, ''))`;
    const query = `public.kb_search_query(:search)`;
    const rows = await this.topicsRepository
      .createQueryBuilder('topic')
      .innerJoin('topic.plan', 'plan', 'plan.userId = :userId', { userId })
      .select([
        'topic.id',
        'topic.planId',
        'topic.title',
        'topic.module',
        'topic.status',
        'topic.articleId',
        'plan.title',
      ])
      .where(`${vector} @@ ${query}`, { search })
      .orderBy(`ts_rank(${vector}, ${query})`, 'DESC')
      .addOrderBy('topic.id', 'ASC')
      .limit(limit)
      .getMany();
    return rows.map((topic) => ({
      id: topic.id,
      planId: topic.planId,
      planTitle: topic.plan.title,
      title: topic.title,
      module: topic.module,
      status: topic.status,
      articleId: topic.articleId,
    }));
  }

  async findOne(userId: number, id: number) {
    const plan = await this.findOwnedPlan(userId, id);
    const topics = await this.topicsRepository
      .createQueryBuilder('topic')
      .leftJoin('topic.article', 'article')
      .addSelect([
        'article.id',
        'article.title',
        'article.slug',
        'article.status',
      ])
      .where('topic.planId = :planId', { planId: id })
      .orderBy('topic.position', 'ASC')
      .addOrderBy('topic.id', 'ASC')
      .getMany();

    const focusByTopic = await this.focusMinutesByTopic(
      userId,
      topics.map((topic) => topic.id),
    );
    const withFocus = topics.map((topic) =>
      Object.assign(topic, { focusMinutes: focusByTopic.get(topic.id) ?? 0 }),
    );
    const focusMinutes = [...focusByTopic.values()].reduce((a, b) => a + b, 0);

    return {
      ...instanceToPlain(plan),
      progress: { ...summarizeTopics(topics), focusMinutes },
      topics: withFocus,
    };
  }

  async create(userId: number, dto: CreateStudyPlanDto) {
    const topics = dto.topics ?? [];
    await this.assertArticlesOwned(userId, topics);

    const planId = await this.plansRepository.manager.transaction(
      async (manager) => {
        const plan = await manager.save(
          manager.create(StudyPlan, {
            userId,
            title: dto.title,
            description: dto.description ?? null,
            aiEnabled: dto.aiEnabled ?? false,
          }),
        );
        await this.insertTopics(manager, plan.id, topics, 0);
        return plan.id;
      },
    );

    if (dto.aiEnabled && topics.length === 0) {
      this.notifier.roadmapPending(planId);
    }
    return this.findOne(userId, planId);
  }

  async update(userId: number, id: number, dto: UpdateStudyPlanDto) {
    const plan = await this.findOwnedPlan(userId, id);
    if (dto.title !== undefined) {
      plan.title = dto.title;
    }
    if (dto.description !== undefined) {
      plan.description = dto.description;
    }
    const turnedOn = dto.aiEnabled === true && !plan.aiEnabled;
    if (dto.aiEnabled !== undefined) {
      plan.aiEnabled = dto.aiEnabled;
    }
    await this.plansRepository.save(plan);
    if (turnedOn && !(await this.topicsRepository.existsBy({ planId: id }))) {
      this.notifier.roadmapPending(id);
    }
    return this.findOne(userId, id);
  }

  async remove(userId: number, id: number): Promise<void> {
    await this.findOwnedPlan(userId, id);
    // Os tópicos são removidos em cascata.
    await this.plansRepository.delete(id);
  }

  // --------------------------------------------------------------- tópicos

  /** Adiciona tópicos ao fim da tabela. */
  async addTopics(userId: number, planId: number, dto: AddStudyTopicsDto) {
    await this.findOwnedPlan(userId, planId);
    await this.assertArticlesOwned(userId, dto.topics);

    const { max } = (await this.topicsRepository
      .createQueryBuilder('topic')
      .select('MAX(topic.position)', 'max')
      .where('topic.planId = :planId', { planId })
      .getRawOne<{ max: number | null }>()) ?? { max: null };
    const start = max === null ? 0 : max + 1;

    await this.topicsRepository.manager.transaction((manager) =>
      this.insertTopics(manager, planId, dto.topics, start),
    );
    return this.findOne(userId, planId);
  }

  async updateTopic(
    userId: number,
    planId: number,
    topicId: number,
    dto: UpdateStudyTopicDto,
  ): Promise<StudyTopic> {
    const topic = await this.findOwnedTopic(userId, planId, topicId);

    if (dto.articleId !== undefined && dto.articleId !== null) {
      await this.articlesService.assertOwned(userId, dto.articleId);
    }

    const { status, ...fields } = dto;
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        Object.assign(topic, { [key]: value });
      }
    }
    if (status !== undefined) {
      applyTopicStatus(topic, status);
    }
    if (dto.articleId !== undefined) {
      // Sem isso o TypeORM usaria a relação carregada e ignoraria o novo articleId.
      topic.article =
        dto.articleId === null ? null : ({ id: dto.articleId } as Article);
    }

    await this.topicsRepository.save(topic);
    return this.findOwnedTopic(userId, planId, topicId);
  }

  async removeTopic(
    userId: number,
    planId: number,
    topicId: number,
  ): Promise<void> {
    await this.findOwnedTopic(userId, planId, topicId);
    await this.topicsRepository.delete(topicId);
  }

  /** Reordena a tabela (ex.: arrastar e soltar). Exige todos os IDs do plano. */
  async reorderTopics(
    userId: number,
    planId: number,
    dto: ReorderStudyTopicsDto,
  ) {
    await this.findOwnedPlan(userId, planId);
    const existing = await this.topicsRepository.find({
      where: { planId },
      select: { id: true },
    });

    const existingIds = new Set(existing.map((topic) => topic.id));
    const sameSet =
      existingIds.size === dto.topicIds.length &&
      dto.topicIds.every((id) => existingIds.has(id));
    if (!sameSet) {
      throw new BadRequestException(
        'topicIds deve conter exatamente todos os tópicos do plano.',
      );
    }

    await this.topicsRepository.manager.transaction(async (manager) => {
      for (const [position, id] of dto.topicIds.entries()) {
        await manager.update(StudyTopic, { id, planId }, { position });
      }
    });
    return this.findOne(userId, planId);
  }

  // --------------------------------------------------------------------- IA

  /** O plano da IA mais antigo que ainda não tem roteiro. */
  async findPendingRoadmap(userId: number) {
    const plan = await this.plansRepository
      .createQueryBuilder('plan')
      .leftJoin('plan.topics', 'topic')
      .where('plan.userId = :userId AND plan.aiEnabled = true', { userId })
      .andWhere('topic.id IS NULL')
      .orderBy('plan.createdAt', 'ASC')
      .addOrderBy('plan.id', 'ASC')
      .getOne();
    return plan
      ? { id: plan.id, title: plan.title, description: plan.description }
      : null;
  }

  /** Grava o roteiro gerado. Não mexe num plano que já tem tópicos. */
  async fillRoadmap(
    userId: number,
    planId: number,
    topics: CreateStudyTopicDto[],
  ) {
    await this.findOwnedPlan(userId, planId);
    await this.topicsRepository.manager.transaction(async (manager) => {
      // Trava o plano: com o aviso e o agendamento, duas entregas podem chegar juntas.
      await manager.findOne(StudyPlan, {
        where: { id: planId },
        lock: { mode: 'pessimistic_write' },
      });
      if (await manager.existsBy(StudyTopic, { planId })) {
        throw new ConflictException('Este plano já tem roteiro.');
      }
      await this.insertTopics(manager, planId, topics, 0);
    });
    return this.findOne(userId, planId);
  }

  /** Próximo tópico sem aula, na ordem dos planos e da tabela. */
  async findNextLessonTopic(userId: number) {
    const topic = await this.topicsRepository
      .createQueryBuilder('topic')
      .innerJoinAndSelect(
        'topic.plan',
        'plan',
        'plan.userId = :userId AND plan.aiEnabled = true',
        { userId },
      )
      .where('topic.articleId IS NULL')
      .andWhere(`topic.status <> 'done'`)
      .orderBy('plan.createdAt', 'ASC')
      .addOrderBy('plan.id', 'ASC')
      .addOrderBy('topic.position', 'ASC')
      .addOrderBy('topic.id', 'ASC')
      .getOne();
    if (!topic) {
      return { topic: null };
    }
    const siblings = await this.topicsRepository.find({
      where: { planId: topic.planId },
      order: { position: 'ASC', id: 'ASC' },
      select: { id: true, title: true },
    });
    const index = siblings.findIndex((sibling) => sibling.id === topic.id);
    const { plan } = topic;
    return {
      plan: { id: plan.id, title: plan.title, description: plan.description },
      topic: {
        id: topic.id,
        title: topic.title,
        module: topic.module,
        notes: topic.notes,
        position: index + 1,
      },
      /** O que já veio antes, para a IA não repetir conteúdo. */
      previous: siblings.slice(0, index).map((sibling) => sibling.title),
    };
  }

  /** Liga a aula ao tópico (a posse do tópico já foi conferida). */
  async linkLesson(topicId: number, articleId: number): Promise<void> {
    await this.topicsRepository.update(topicId, { articleId });
  }

  // ------------------------------------------------------------- auxiliares

  private async findOwnedPlan(userId: number, id: number): Promise<StudyPlan> {
    const plan = await this.plansRepository.findOneBy({ id, userId });
    if (!plan) {
      throw new NotFoundException(`Plano de estudos ${id} não encontrado.`);
    }
    return plan;
  }

  private async findOwnedTopic(
    userId: number,
    planId: number,
    topicId: number,
  ): Promise<StudyTopic> {
    const topic = await this.topicsRepository
      .createQueryBuilder('topic')
      .innerJoin('topic.plan', 'plan', 'plan.userId = :userId', { userId })
      .leftJoin('topic.article', 'article')
      .addSelect([
        'article.id',
        'article.title',
        'article.slug',
        'article.status',
      ])
      .where('topic.id = :topicId AND topic.planId = :planId', {
        topicId,
        planId,
      })
      .getOne();
    if (!topic) {
      throw new NotFoundException(`Tópico ${topicId} não encontrado.`);
    }
    return topic;
  }

  private async insertTopics(
    manager: EntityManager,
    planId: number,
    topics: CreateStudyTopicDto[],
    startPosition: number,
  ): Promise<void> {
    if (topics.length === 0) {
      return;
    }
    const entities = topics.map((dto, index) => {
      const topic = manager.create(StudyTopic, {
        planId,
        title: dto.title,
        module: dto.module ?? null,
        priority: dto.priority ?? 'medium',
        estimatedMinutes: dto.estimatedMinutes ?? null,
        notes: dto.notes ?? null,
        articleId: dto.articleId ?? null,
        position: startPosition + index,
        status: 'todo',
        completedAt: null,
      });
      applyTopicStatus(topic, dto.status ?? 'todo');
      return topic;
    });
    await manager.save(entities);
  }

  /** Impede vincular a um tópico a aula de outro usuário. */
  private async assertArticlesOwned(
    userId: number,
    topics: Pick<CreateStudyTopicDto, 'articleId'>[],
  ): Promise<void> {
    const ids = new Set(
      topics
        .map((topic) => topic.articleId)
        .filter((id): id is number => id !== undefined),
    );
    for (const id of ids) {
      await this.articlesService.assertOwned(userId, id);
    }
  }
}
