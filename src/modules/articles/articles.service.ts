import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { Paginated, paginate } from '../../common/dto/pagination.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { slugify } from '../../common/utils/slugify';
import { escapeLike } from '../../common/utils/tag-slug';
import { CategoriesService } from '../categories/categories.service';
import { LinksService } from '../links/links.service';
import { TagsService } from '../tags/tags.service';
import { Category } from '../categories/category.entity';
import { Tag } from '../tags/tag.entity';
import {
  Article,
  ARTICLE_SEARCH_VECTOR,
  ArticleSource,
  ArticleStatus,
} from './article.entity';
import { ArticleVersionsService } from './article-versions.service';
import { CaptureArticleDto } from './dto/capture-article.dto';
import { CreateArticleDto } from './dto/create-article.dto';
import { UpdateArticleDto } from './dto/update-article.dto';
import { ListArticlesQueryDto } from './dto/list-articles-query.dto';
import { cleanAliases, noteKeys } from './note-keys';
import { deriveTitle } from './note-title';

const SEARCH_QUERY = `public.kb_search_query(:search)`;

/**
 * Delimitadores do trecho destacado. Não são HTML de propósito: o conteúdo é
 * Markdown cru, e quem exibe decide como escapar e destacar.
 */
export const SNIPPET_START = '⟪';
export const SNIPPET_END = '⟫';
const SNIPPET_OPTIONS = `StartSel=${SNIPPET_START}, StopSel=${SNIPPET_END}, MaxFragments=2, MaxWords=30, MinWords=12, FragmentDelimiter=…`;

/** Nota numa listagem; `snippet` só vem quando há busca. */
export type ArticleListItem = Article & { snippet?: string };

export interface ImportedArticleInput {
  title: string;
  content: string;
  aliases: string[];
  categoryId: number | null;
  tags: Tag[];
  externalId: string;
  status: ArticleStatus;
  createdAt: Date | null;
}

/** Aula vinda de uma integração, já com categoria, tags e autor resolvidos. */
export interface ExternalArticleInput {
  source: Exclude<ArticleSource, 'manual' | 'daily'>;
  externalId: string;
  title: string;
  content: string;
  category: Category;
  tags: Tag[];
  userId: number;
  series?: string | null;
  seriesPosition?: number | null;
  metadata?: Record<string, unknown> | null;
}

@Injectable()
/** Todas as operações são restritas às notas do próprio usuário (404 para as de outros). */
export class ArticlesService {
  constructor(
    @InjectRepository(Article)
    private readonly articlesRepository: Repository<Article>,
    private readonly categoriesService: CategoriesService,
    private readonly tagsService: TagsService,
    private readonly linksService: LinksService,
    private readonly versionsService: ArticleVersionsService,
  ) {}

  async create(userId: number, dto: CreateArticleDto): Promise<Article> {
    if (dto.categoryId != null) {
      await this.categoriesService.findOne(userId, dto.categoryId);
    }
    const tags = await this.tagsService.findByIds(userId, dto.tagIds ?? []);

    const article = this.articlesRepository.create({
      title: dto.title,
      content: dto.content,
      categoryId: dto.categoryId ?? null,
      userId,
      tags,
      slug: dto.slug ?? (await this.generateUniqueSlug(userId, dto.title)),
      series: dto.series ?? null,
      seriesPosition: dto.seriesPosition ?? null,
      source: 'manual',
      status: dto.status ?? 'active',
      isPinned: dto.isPinned ?? false,
      isFavorite: dto.isFavorite ?? false,
      aliases: cleanAliases(dto.aliases ?? []),
    });
    Object.assign(article, noteKeys(article.title, article.aliases));

    const saved = await this.articlesRepository.save(article);
    await this.linksService.sync(userId, saved.id, saved.content);
    return this.findOne(userId, saved.id);
  }

  /** Captura rápida: só o texto é obrigatório e a nota cai na inbox. */
  async capture(
    userId: number,
    dto: CaptureArticleDto,
    source: 'manual' | 'n8n' = 'manual',
  ): Promise<Article> {
    if (dto.categoryId !== undefined) {
      await this.categoriesService.findOne(userId, dto.categoryId);
    }
    const tags = await this.tagsService.findByIds(userId, dto.tagIds ?? []);
    const title = dto.title ?? deriveTitle(dto.content);

    const saved = await this.articlesRepository.save(
      this.articlesRepository.create({
        title,
        content: dto.content,
        categoryId: dto.categoryId ?? null,
        userId,
        tags,
        slug: await this.generateUniqueSlug(userId, title),
        source,
        status: 'inbox',
        aliases: [],
        ...noteKeys(title, []),
      }),
    );
    await this.linksService.sync(userId, saved.id, saved.content);
    return this.findOne(userId, saved.id);
  }

  /** Nota vinda de um arquivo importado; guarda o caminho em `externalId`. */
  async createImported(
    userId: number,
    input: ImportedArticleInput,
  ): Promise<Article> {
    const aliases = cleanAliases(input.aliases);
    const saved = await this.articlesRepository.save(
      this.articlesRepository.create({
        userId,
        title: input.title,
        content: input.content,
        categoryId: input.categoryId,
        tags: input.tags,
        slug: await this.generateUniqueSlug(userId, input.title),
        source: 'import',
        externalId: input.externalId,
        status: input.status,
        aliases,
        ...noteKeys(input.title, aliases),
        ...(input.createdAt && { createdAt: input.createdAt }),
      }),
    );
    await this.linksService.sync(userId, saved.id, saved.content);
    return saved;
  }

  /** Já existe nota importada deste arquivo? Evita duplicar ao reimportar. */
  hasImported(userId: number, externalId: string): Promise<boolean> {
    return this.articlesRepository.existsBy({
      userId,
      source: 'import',
      externalId,
    });
  }

  /** Nota diária de uma data: devolve a existente ou cria uma com o modelo do dia. */
  async openDaily(
    userId: number,
    date: string,
  ): Promise<{ note: Article; created: boolean }> {
    const existing = await this.findDailyOrNull(userId, date);
    if (existing) {
      return { note: existing, created: false };
    }

    const tags = await this.tagsService.findOrCreateByNames(userId, ['diário']);
    try {
      await this.articlesRepository.save(
        this.articlesRepository.create({
          userId,
          title: date,
          content: `# ${date}\n\n`,
          slug: await this.uniqueSlug(userId, date),
          source: 'daily',
          externalId: date,
          status: 'active',
          tags,
          aliases: [],
          ...noteKeys(date, []),
        }),
      );
    } catch (error) {
      // Duas requisições abrindo o mesmo dia: a segunda só lê o que a primeira criou.
      const raced = await this.findDailyOrNull(userId, date);
      if (!raced) throw error;
      return { note: raced, created: false };
    }
    return { note: await this.findDaily(userId, date), created: true };
  }

  async findDaily(userId: number, date: string): Promise<Article> {
    const note = await this.findDailyOrNull(userId, date);
    if (!note) {
      throw new NotFoundException(`Não há nota diária em ${date}.`);
    }
    return note;
  }

  /** Dias de um mês (YYYY-MM) que têm nota diária, para montar um calendário. */
  async listDaily(userId: number, month: string) {
    const rows = await this.articlesRepository
      .createQueryBuilder('article')
      .select(['article.id', 'article.title', 'article.externalId'])
      .where('article.userId = :userId AND article.source = :source', {
        userId,
        source: 'daily',
      })
      .andWhere('article.externalId LIKE :prefix', { prefix: `${month}-%` })
      .orderBy('article.externalId', 'ASC')
      .getMany();
    return rows.map((row) => ({
      date: row.externalId as string,
      id: row.id,
      title: row.title,
    }));
  }

  private findDailyOrNull(userId: number, date: string) {
    return this.articlesRepository.findOne({
      where: { userId, source: 'daily', externalId: date },
      relations: { category: true, tags: true },
    });
  }

  /**
   * Cria ou atualiza uma aula vinda de integração, identificada por
   * (source, externalId). Sempre cai na inbox para revisão.
   * Uma aula que você já revisou (saiu da inbox) não é sobrescrita.
   */
  async upsertExternal(
    input: ExternalArticleInput,
  ): Promise<{ article: Article; created: boolean }> {
    const existing = await this.articlesRepository.findOne({
      where: {
        userId: input.userId,
        source: input.source,
        externalId: input.externalId,
      },
      relations: { category: true, tags: true },
    });

    if (existing && existing.status !== 'inbox') {
      throw new ConflictException(
        `A aula "${existing.slug}" já foi revisada e não será sobrescrita.`,
      );
    }

    const article =
      existing ??
      this.articlesRepository.create({
        source: input.source,
        externalId: input.externalId,
        userId: input.userId,
        slug: await this.generateUniqueSlug(input.userId, input.title),
        status: 'inbox',
      });
    const before = existing && {
      title: existing.title,
      content: existing.content,
    };

    article.title = input.title;
    Object.assign(article, noteKeys(input.title, article.aliases ?? []));
    article.aliases ??= [];
    article.content = input.content;
    article.categoryId = input.category.id;
    article.category = input.category;
    article.tags = input.tags;
    article.series = input.series ?? null;
    article.seriesPosition = input.seriesPosition ?? null;
    article.metadata = input.metadata ?? null;

    const saved = await this.articlesRepository.save(article);
    if (before && before.content !== saved.content) {
      await this.versionsService.snapshot(input.userId, saved.id, before);
    }
    await this.linksService.sync(input.userId, saved.id, saved.content);
    return {
      article: await this.findOne(input.userId, saved.id),
      created: !existing,
    };
  }

  async findAll(
    userId: number,
    query: ListArticlesQueryDto,
  ): Promise<Paginated<ArticleListItem>> {
    const qb = this.articlesRepository
      .createQueryBuilder('article')
      .where('article.userId = :userId', { userId });

    if (query.categoryId !== undefined) {
      qb.andWhere('article.categoryId = :categoryId', {
        categoryId: query.categoryId,
      });
    }
    if (query.tag) {
      qb.andWhere(
        `EXISTS (
          SELECT 1 FROM article_tags at
          JOIN tag t ON t.id = at."tagId"
          WHERE at."articleId" = article.id
            AND (t.slug = :tag OR t.slug LIKE :tagChildren ESCAPE '\\')
        )`,
        { tag: query.tag, tagChildren: `${escapeLike(query.tag)}/%` },
      );
    }
    if (query.source) {
      qb.andWhere('article.source = :source', { source: query.source });
    }
    if (query.series) {
      qb.andWhere('article.series = :series', { series: query.series });
      qb.orderBy('article.seriesPosition', 'ASC', 'NULLS LAST');
    }
    if (query.status) {
      qb.andWhere('article.status = :status', { status: query.status });
    } else {
      qb.andWhere(`article.status <> 'archived'`);
    }
    if (query.pinned !== undefined) {
      qb.andWhere('article.isPinned = :pinned', { pinned: query.pinned });
    }
    if (query.favorite !== undefined) {
      qb.andWhere('article.isFavorite = :favorite', {
        favorite: query.favorite,
      });
    }
    if (query.search) {
      qb.andWhere(`${ARTICLE_SEARCH_VECTOR} @@ ${SEARCH_QUERY}`, {
        search: query.search,
      });
      qb.addOrderBy(
        `ts_rank(${ARTICLE_SEARCH_VECTOR}, ${SEARCH_QUERY})`,
        'DESC',
      );
    } else if (!query.series) {
      // Sem busca nem série, as fixadas ficam no topo.
      qb.addOrderBy('article.isPinned', 'DESC');
    }
    qb.addOrderBy('article.updatedAt', 'DESC').addOrderBy('article.id', 'DESC');

    // Pagina só pelos IDs e depois carrega as relações; evita os problemas do
    // TypeORM ao combinar skip/take, joins e ORDER BY por expressão.
    const total = await qb.getCount();
    const rows = await qb
      .select('article.id', 'id')
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
      .getRawMany<{ id: number }>();
    const ids = rows.map((row) => row.id);

    const articles = ids.length
      ? await this.articlesRepository.find({
          where: { id: In(ids), userId },
          relations: { category: true, tags: true },
        })
      : [];
    const byId = new Map(articles.map((article) => [article.id, article]));
    const snippets =
      query.search && ids.length > 0
        ? await this.highlights(ids, query.search)
        : new Map<number, string>();
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((article): article is Article => article !== undefined)
      .map((article): ArticleListItem => {
        const snippet = snippets.get(article.id);
        return snippet === undefined
          ? article
          : Object.assign(article, { snippet });
      });

    return paginate(ordered, total, query);
  }

  /** Trechos do conteúdo com os termos da busca entre ⟪ e ⟫. */
  private async highlights(
    ids: number[],
    search: string,
  ): Promise<Map<number, string>> {
    const rows = await this.articlesRepository
      .createQueryBuilder('article')
      .select('article.id', 'id')
      .addSelect(
        // O destaque usa um dicionário por vez: se o português não marcar nada, tenta o inglês.
        `CASE WHEN strpos(ts_headline('portuguese', article.content, ${SEARCH_QUERY}, :options), '${SNIPPET_START}') > 0
          THEN ts_headline('portuguese', article.content, ${SEARCH_QUERY}, :options)
          ELSE ts_headline('english', article.content, ${SEARCH_QUERY}, :options) END`,
        'snippet',
      )
      .where('article.id IN (:...ids)', { ids })
      .setParameters({ search, options: SNIPPET_OPTIONS })
      .getRawMany<{ id: number; snippet: string }>();
    return new Map(rows.map((row) => [row.id, row.snippet]));
  }

  async findOne(userId: number, id: number): Promise<Article> {
    const article = await this.articlesRepository.findOne({
      where: { id, userId },
      relations: { category: true, tags: true },
    });
    if (!article) {
      throw new NotFoundException(`Artigo ${id} não encontrado.`);
    }
    return article;
  }

  /**
   * Garante que a aula existe e é do usuário, sem carregar o conteúdo.
   * Use ao receber um `articleId` dentro do corpo de outra requisição.
   */
  async assertOwned(userId: number, id: number): Promise<void> {
    const exists = await this.articlesRepository.existsBy({ id, userId });
    if (!exists) {
      throw new NotFoundException(`Artigo ${id} não encontrado.`);
    }
  }

  async findBySlug(userId: number, slug: string): Promise<Article> {
    const article = await this.articlesRepository.findOne({
      where: { slug, userId },
      relations: { category: true, tags: true },
    });
    if (!article) {
      throw new NotFoundException(`Artigo "${slug}" não encontrado.`);
    }
    return article;
  }

  async update(
    userId: number,
    id: number,
    dto: UpdateArticleDto,
  ): Promise<Article> {
    const article = await this.findOne(userId, id);
    const before = { title: article.title, content: article.content };

    if (dto.categoryId !== undefined && dto.categoryId !== article.categoryId) {
      if (dto.categoryId === null) {
        article.categoryId = null;
        article.category = null;
      } else {
        await this.categoriesService.findOne(userId, dto.categoryId);
        article.categoryId = dto.categoryId;
        // Sem isso o TypeORM usaria a relação carregada e ignoraria o novo categoryId.
        article.category = { id: dto.categoryId } as Category;
      }
    }
    if (dto.tagIds !== undefined) {
      article.tags = await this.tagsService.findByIds(userId, dto.tagIds);
    }
    if (dto.title !== undefined) {
      article.title = dto.title;
    }
    if (dto.content !== undefined) {
      article.content = dto.content;
    }
    // O slug não muda junto com o título, para não quebrar links existentes.
    if (dto.slug !== undefined) {
      article.slug = dto.slug;
    }
    if (dto.series !== undefined) {
      article.series = dto.series;
    }
    if (dto.seriesPosition !== undefined) {
      article.seriesPosition = dto.seriesPosition;
    }
    if (dto.status !== undefined) {
      article.status = dto.status;
    }
    if (dto.isPinned !== undefined) {
      article.isPinned = dto.isPinned;
    }
    if (dto.isFavorite !== undefined) {
      article.isFavorite = dto.isFavorite;
    }
    if (dto.aliases !== undefined) {
      article.aliases = cleanAliases(dto.aliases);
    }
    Object.assign(article, noteKeys(article.title, article.aliases));

    await this.articlesRepository.save(article);

    const titleChanged = article.title !== before.title;
    const contentChanged = article.content !== before.content;
    if (titleChanged || contentChanged) {
      await this.versionsService.snapshot(userId, id, before);
    }
    if (contentChanged) {
      await this.linksService.sync(userId, id, article.content);
    } else if (
      titleChanged ||
      dto.slug !== undefined ||
      dto.aliases !== undefined
    ) {
      // Outras notas podem estar esperando por este título ou slug.
      await this.linksService.relinkUnresolved(userId);
    }
    return this.findOne(userId, id);
  }

  /** Volta o título e o conteúdo de uma versão antiga; o estado atual vira uma nova versão. */
  async restoreVersion(
    userId: number,
    id: number,
    versionId: number,
  ): Promise<Article> {
    const [article, version] = await Promise.all([
      this.findOne(userId, id),
      this.versionsService.findOne(userId, id, versionId),
    ]);
    await this.versionsService.snapshot(
      userId,
      id,
      { title: article.title, content: article.content },
      { force: true },
    );
    return this.update(userId, id, {
      title: version.title,
      content: version.content,
    });
  }

  /** Manda a nota para a lixeira; dá para restaurá-la por 30 dias. */
  async remove(userId: number, id: number): Promise<void> {
    await this.assertOwned(userId, id);
    await this.articlesRepository.softDelete({ id, userId });
  }

  async findTrash(
    userId: number,
    query: PaginationQueryDto,
  ): Promise<Paginated<Article>> {
    const [data, total] = await this.articlesRepository.findAndCount({
      where: { userId, deletedAt: Not(IsNull()) },
      withDeleted: true,
      order: { deletedAt: 'DESC', id: 'DESC' },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        categoryId: true,
        deletedAt: true,
        updatedAt: true,
      },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return paginate(data, total, query);
  }

  async restore(userId: number, id: number): Promise<Article> {
    const trashed = await this.findTrashed(userId, id);

    // Enquanto estava na lixeira, outra nota pode ter ficado com o mesmo slug.
    const slugTaken = await this.articlesRepository.existsBy({
      userId,
      slug: trashed.slug,
    });
    const externalTaken =
      trashed.externalId !== null &&
      (await this.articlesRepository.existsBy({
        userId,
        source: trashed.source,
        externalId: trashed.externalId,
      }));

    await this.articlesRepository.restore({ id, userId });
    if (slugTaken || externalTaken) {
      await this.articlesRepository.update(
        { id, userId },
        {
          ...(slugTaken && {
            slug: await this.uniqueSlug(userId, trashed.slug, true),
          }),
          // A nota nova do n8n continua dona do ID externo.
          ...(externalTaken && { externalId: null }),
        },
      );
    }
    await this.linksService.relinkUnresolved(userId);
    return this.findOne(userId, id);
  }

  /** Exclui de vez uma nota que já está na lixeira. */
  async removePermanently(userId: number, id: number): Promise<void> {
    await this.findTrashed(userId, id);
    await this.articlesRepository.delete({ id, userId });
  }

  /** Esvazia a lixeira e devolve quantas notas foram apagadas. */
  async emptyTrash(userId: number): Promise<number> {
    const result = await this.articlesRepository.delete({
      userId,
      deletedAt: Not(IsNull()),
    });
    return result.affected ?? 0;
  }

  private async findTrashed(userId: number, id: number): Promise<Article> {
    const article = await this.articlesRepository.findOne({
      where: { id, userId, deletedAt: Not(IsNull()) },
      withDeleted: true,
    });
    if (!article) {
      throw new NotFoundException(`Artigo ${id} não encontrado na lixeira.`);
    }
    return article;
  }

  private async generateUniqueSlug(
    userId: number,
    title: string,
  ): Promise<string> {
    const base = slugify(title);
    if (!base) {
      throw new BadRequestException(
        'Não foi possível gerar um slug a partir do título. Informe o campo "slug".',
      );
    }
    return this.uniqueSlug(userId, base);
  }

  /** Primeiro slug livre a partir de `base`; com `skipBase`, já começa pelo sufixo -2. */
  private async uniqueSlug(
    userId: number,
    base: string,
    skipBase = false,
  ): Promise<string> {
    for (let suffix = skipBase ? 2 : 1; ; suffix++) {
      const candidate = suffix === 1 ? base : `${base}-${suffix}`;
      const exists = await this.articlesRepository.existsBy({
        userId,
        slug: candidate,
      });
      if (!exists) {
        return candidate;
      }
    }
  }
}
