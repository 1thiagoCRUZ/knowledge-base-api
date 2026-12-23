/* eslint-disable @typescript-eslint/no-unsafe-assignment -- matchers aninhados do Jest retornam any */
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ArticlesService } from '../../articles/articles.service';
import { CategoriesService } from '../../categories/categories.service';
import { TagsService } from '../../tags/tags.service';
import { UsersService } from '../../users/users.service';
import { N8nLessonDto } from './dto/n8n-lesson.dto';
import { N8nService } from './n8n.service';
import { WebhookDeliveriesService } from './webhook-deliveries.service';

describe('N8nService (histórico de entregas)', () => {
  let service: N8nService;
  let articles: { upsertExternal: jest.Mock };
  let deliveries: { record: jest.Mock; findOne: jest.Mock };
  const lesson = Object.assign(new N8nLessonDto(), {
    externalId: 'aula-1',
    title: 'JOINs',
    content: '# JOINs',
    category: 'SQL',
    tags: ['sql'],
  });

  beforeEach(() => {
    articles = {
      upsertExternal: jest.fn().mockResolvedValue({
        article: { id: 9, slug: 'joins', status: 'inbox' },
        created: true,
      }),
    };
    deliveries = { record: jest.fn(), findOne: jest.fn() };
    service = new N8nService(
      articles as unknown as ArticlesService,
      {
        findOrCreateByName: jest.fn().mockResolvedValue({ id: 5 }),
      } as unknown as CategoriesService,
      {
        findOrCreateByNames: jest.fn().mockResolvedValue([]),
      } as unknown as TagsService,
      {
        findOwner: jest.fn().mockResolvedValue({ id: 1 }),
      } as unknown as UsersService,
      deliveries as unknown as WebhookDeliveriesService,
    );
  });

  it('registra a entrega criada, com o corpo recebido', async () => {
    const result = await service.receiveLesson(lesson);
    expect(result).toEqual({
      status: 'created',
      id: 9,
      slug: 'joins',
      noteStatus: 'inbox',
    });
    expect(deliveries.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        outcome: 'created',
        httpStatus: 201,
        articleId: 9,
        externalId: 'aula-1',
        replayOf: null,
        payload: expect.objectContaining({ title: 'JOINs' }),
      }),
    );
  });

  it('registra o conflito (aula já revisada) e repassa o erro ao n8n', async () => {
    articles.upsertExternal.mockRejectedValue(
      new ConflictException('já revisada'),
    );
    await expect(service.receiveLesson(lesson)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(deliveries.record).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'conflict',
        httpStatus: 409,
        error: 'já revisada',
      }),
    );
  });

  it('erro inesperado vira outcome "error" com 500', async () => {
    articles.upsertExternal.mockRejectedValue(new Error('banco caiu'));
    await expect(service.receiveLesson(lesson)).rejects.toThrow('banco caiu');
    expect(deliveries.record).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'error',
        httpStatus: 500,
        articleId: null,
      }),
    );
  });

  it('replay reprocessa o corpo guardado e liga ao registro original', async () => {
    deliveries.findOne.mockResolvedValue({ id: 4, payload: { ...lesson } });
    await service.replay(1, 4);
    expect(deliveries.findOne).toHaveBeenCalledWith(1, 4);
    expect(deliveries.record).toHaveBeenCalledWith(
      expect.objectContaining({ replayOf: 4, outcome: 'created' }),
    );
  });

  it('replay de entrega de outro usuário é 404 e não processa nada', async () => {
    deliveries.findOne.mockRejectedValue(new NotFoundException());
    await expect(service.replay(2, 4)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(articles.upsertExternal).not.toHaveBeenCalled();
  });
});
