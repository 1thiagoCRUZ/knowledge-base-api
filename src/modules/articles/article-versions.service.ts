import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Article } from './article.entity';
import { ArticleVersion } from './article-version.entity';

/** Quantas versões ficam guardadas por nota; as mais antigas saem primeiro. */
export const MAX_VERSIONS_PER_ARTICLE = 50;
/** Edições seguidas dentro deste intervalo (ex.: autosave) geram uma versão só. */
export const MIN_VERSION_INTERVAL_MS = 5 * 60 * 1000;

@Injectable()
export class ArticleVersionsService {
  constructor(
    @InjectRepository(ArticleVersion)
    private readonly versionsRepository: Repository<ArticleVersion>,
    @InjectRepository(Article)
    private readonly articlesRepository: Repository<Article>,
  ) {}

  /**
   * Guarda o estado anterior de uma nota. Sem `force`, ignora se a última
   * versão é recente, para que o autosave não encha o histórico.
   */
  async snapshot(
    userId: number,
    articleId: number,
    state: { title: string; content: string },
    { force = false, now = new Date() } = {},
  ): Promise<void> {
    if (!force) {
      const last = await this.versionsRepository.findOne({
        where: { articleId, userId },
        order: { createdAt: 'DESC', id: 'DESC' },
        select: { id: true, createdAt: true },
      });
      if (
        last &&
        now.getTime() - last.createdAt.getTime() < MIN_VERSION_INTERVAL_MS
      ) {
        return;
      }
    }

    await this.versionsRepository.save(
      this.versionsRepository.create({
        userId,
        articleId,
        title: state.title,
        content: state.content,
      }),
    );

    const stale = await this.versionsRepository.find({
      where: { articleId, userId },
      order: { createdAt: 'DESC', id: 'DESC' },
      select: { id: true },
      skip: MAX_VERSIONS_PER_ARTICLE,
    });
    if (stale.length > 0) {
      await this.versionsRepository.delete({
        id: In(stale.map((version) => version.id)),
      });
    }
  }

  async list(userId: number, articleId: number) {
    await this.assertArticleOwned(userId, articleId);
    return this.versionsRepository.find({
      where: { articleId, userId },
      order: { createdAt: 'DESC', id: 'DESC' },
      select: { id: true, title: true, createdAt: true },
    });
  }

  async findOne(
    userId: number,
    articleId: number,
    versionId: number,
  ): Promise<ArticleVersion> {
    await this.assertArticleOwned(userId, articleId);
    const version = await this.versionsRepository.findOneBy({
      id: versionId,
      articleId,
      userId,
    });
    if (!version) {
      throw new NotFoundException(`Versão ${versionId} não encontrada.`);
    }
    return version;
  }

  private async assertArticleOwned(userId: number, id: number): Promise<void> {
    if (!(await this.articlesRepository.existsBy({ id, userId }))) {
      throw new NotFoundException(`Artigo ${id} não encontrado.`);
    }
  }
}
