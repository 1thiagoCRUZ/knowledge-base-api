import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ArticlesService } from '../articles/articles.service';
import { StudyPlansService } from '../study-plans/study-plans.service';
import { PomodoroSession } from './pomodoro-session.entity';
import { PomodoroSettingsService } from './pomodoro-settings.service';
import { PomodoroSessionsService } from './pomodoro-sessions.service';

describe('PomodoroSessionsService.create com tópico', () => {
  let service: PomodoroSessionsService;
  let repo: { create: jest.Mock; save: jest.Mock };
  let studyPlans: { assertTopicOwned: jest.Mock };
  const dto = {
    type: 'focus' as const,
    startedAt: '2026-12-22T12:00:00Z',
    endedAt: '2026-12-22T12:25:00Z',
    plannedSeconds: 1500,
    completed: true,
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-22T13:00:00Z'));
    repo = {
      create: jest.fn((data: object) => data),
      save: jest.fn((data: unknown) => Promise.resolve(data)),
    };
    studyPlans = { assertTopicOwned: jest.fn().mockResolvedValue(undefined) };
    service = new PomodoroSessionsService(
      repo as unknown as Repository<PomodoroSession>,
      {} as PomodoroSettingsService,
      { assertOwned: jest.fn() } as unknown as ArticlesService,
      studyPlans as unknown as StudyPlansService,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('grava o tópico depois de validar que é do usuário', async () => {
    await service.create(7, { ...dto, topicId: 4 });
    expect(studyPlans.assertTopicOwned).toHaveBeenCalledWith(7, 4);
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ topicId: 4, durationSeconds: 1500 }),
    );
  });

  it('tópico de outro usuário impede o registro', async () => {
    studyPlans.assertTopicOwned.mockRejectedValue(new NotFoundException());
    await expect(
      service.create(7, { ...dto, topicId: 99 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('sem tópico, não consulta nada e grava null', async () => {
    await service.create(7, dto);
    expect(studyPlans.assertTopicOwned).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ topicId: null }),
    );
  });
});
