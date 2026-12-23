import { Injectable } from '@nestjs/common';
import { ArticlesService } from '../articles/articles.service';
import { ListArticlesQueryDto } from '../articles/dto/list-articles-query.dto';
import { StudyPlansService } from '../study-plans/study-plans.service';
import { SearchQueryDto } from './search-query.dto';

@Injectable()
export class SearchService {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly studyPlansService: StudyPlansService,
  ) {}

  async search(userId: number, { q, limit }: SearchQueryDto) {
    const listQuery = Object.assign(new ListArticlesQueryDto(), {
      search: q,
      page: 1,
      limit,
    });
    const [articles, topics] = await Promise.all([
      this.articlesService.findAll(userId, listQuery),
      this.studyPlansService.searchTopics(userId, q, limit),
    ]);

    return {
      notes: {
        total: articles.meta.total,
        // Sem o conteúdo inteiro: o trecho já mostra onde o termo aparece.
        data: articles.data.map((note) => ({
          id: note.id,
          title: note.title,
          slug: note.slug,
          status: note.status,
          snippet: note.snippet ?? null,
          updatedAt: note.updatedAt,
        })),
      },
      topics,
    };
  }
}
