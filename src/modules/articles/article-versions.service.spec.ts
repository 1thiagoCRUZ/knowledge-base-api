import { Repository } from 'typeorm';
import { Article } from './article.entity';
import { ArticleVersion } from './article-version.entity';
import {
  ArticleVersionsService,
  MAX_VERSIONS_PER_ARTICLE,
  MIN_VERSION_INTERVAL_MS,
} from './article-versions.service';

describe('ArticleVersionsService', () => {
  let service: ArticleVersionsService;
  let repo: {
    findOne: jest.Mock;
    find: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
  };
  const now = new Date('2026-12-22T12:00:00Z');
  const state = { title: 'T', content: 'c' };

  beforeEach(() => {
    repo = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(),
      create: jest.fn((v: unknown) => v),
      delete: jest.fn(),
    };
    service = new ArticleVersionsService(
      repo as unknown as Repository<ArticleVersion>,
      {} as Repository<Article>,
    );
  });

  it('guarda a primeira versão', async () => {
    await service.snapshot(7, 1, state, { now });
    expect(repo.save).toHaveBeenCalledWith({
      userId: 7,
      articleId: 1,
      ...state,
    });
  });

  it('ignora edição logo depois da última versão (autosave)', async () => {
    repo.findOne.mockResolvedValue({
      createdAt: new Date(now.getTime() - MIN_VERSION_INTERVAL_MS + 1000),
    });
    await service.snapshot(7, 1, state, { now });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('guarda de novo depois do intervalo, ou sempre com force', async () => {
    repo.findOne.mockResolvedValue({
      createdAt: new Date(now.getTime() - MIN_VERSION_INTERVAL_MS - 1000),
    });
    await service.snapshot(7, 1, state, { now });
    expect(repo.save).toHaveBeenCalledTimes(1);

    repo.findOne.mockResolvedValue({ createdAt: now });
    await service.snapshot(7, 1, state, { now, force: true });
    expect(repo.save).toHaveBeenCalledTimes(2);
  });

  it('descarta as versões além do limite, das mais antigas', async () => {
    repo.find.mockResolvedValue([{ id: 3 }, { id: 2 }]);
    await service.snapshot(7, 1, state, { now });
    expect(repo.find).toHaveBeenCalledWith(
      expect.objectContaining({ skip: MAX_VERSIONS_PER_ARTICLE }),
    );
    expect(repo.delete).toHaveBeenCalledTimes(1);
  });
});
