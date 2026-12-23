import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Raw, Repository } from 'typeorm';
import { Article, ArticleStatus } from '../articles/article.entity';
import { GraphQueryDto } from './dto/graph-query.dto';
import { NoteLink } from './note-link.entity';
import { extractWikiLinks } from './wiki-links';

export interface NoteRef {
  id: number;
  title: string;
  slug: string;
  status: ArticleStatus;
}

export interface GraphNode {
  id: number | string;
  title: string;
  slug: string | null;
  status: ArticleStatus | null;
  isPinned: boolean;
  categoryId: number | null;
  tags: string[];
  /** Quantidade de ligações (entrada + saída). 0 = nota órfã. */
  linkCount: number;
  /** Nó fantasma: o link existe, mas a nota ainda não. */
  unresolved: boolean;
}

export interface GraphEdge {
  source: number | string;
  target: number | string;
}

/** Quem entra e sai das notas via `[[wikilinks]]`; alimenta backlinks e o grafo. */
@Injectable()
export class LinksService {
  constructor(
    @InjectRepository(NoteLink)
    private readonly linksRepository: Repository<NoteLink>,
    @InjectRepository(Article)
    private readonly articlesRepository: Repository<Article>,
  ) {}

  /** Reconstrói os links de saída de uma nota a partir do conteúdo. */
  async sync(userId: number, sourceId: number, content: string): Promise<void> {
    const parsed = extractWikiLinks(content);
    await this.linksRepository.delete({ sourceId, userId });

    if (parsed.length > 0) {
      const resolver = await this.buildResolver(
        userId,
        parsed.map((link) => link.key),
      );
      await this.linksRepository.insert(
        parsed
          .map((link) => ({
            userId,
            sourceId,
            targetId: resolver(link.key),
            targetTitle: link.target,
            targetKey: link.key,
            context: link.context,
          }))
          // Uma nota linkando para si mesma não ajuda em nada no grafo.
          .filter((link) => link.targetId !== sourceId),
      );
    }
    // A nota pode ser exatamente o alvo que outros links esperavam.
    await this.relinkUnresolved(userId);
  }

  /** Liga links pendentes às notas que passaram a existir (ou que foram renomeadas). */
  async relinkUnresolved(userId: number): Promise<void> {
    const pending = await this.linksRepository.find({
      where: { userId, targetId: IsNull() },
      select: { id: true, sourceId: true, targetKey: true },
    });
    if (pending.length === 0) return;

    const resolver = await this.buildResolver(userId, [
      ...new Set(pending.map((link) => link.targetKey)),
    ]);
    for (const link of pending) {
      const targetId = resolver(link.targetKey);
      if (targetId !== null && targetId !== link.sourceId) {
        await this.linksRepository.update({ id: link.id }, { targetId });
      }
    }
  }

  async backlinks(userId: number, articleId: number) {
    await this.assertOwned(userId, articleId);
    const rows = await this.linksRepository
      .createQueryBuilder('link')
      .innerJoin('link.source', 'source')
      .select([
        'link.id',
        'link.context',
        'source.id',
        'source.title',
        'source.slug',
        'source.status',
      ])
      .where('link.userId = :userId AND link.targetId = :articleId', {
        userId,
        articleId,
      })
      .orderBy('source.title', 'ASC')
      .getMany();
    return rows.map((link) => ({
      note: toRef(link.source),
      context: link.context,
    }));
  }

  async outgoing(userId: number, articleId: number) {
    await this.assertOwned(userId, articleId);
    const rows = await this.linksRepository
      .createQueryBuilder('link')
      .leftJoin('link.target', 'target')
      .select([
        'link.id',
        'link.targetTitle',
        'link.context',
        'target.id',
        'target.title',
        'target.slug',
        'target.status',
      ])
      .where('link.userId = :userId AND link.sourceId = :articleId', {
        userId,
        articleId,
      })
      .orderBy('link.id', 'ASC')
      .getMany();
    return rows.map((link) => ({
      title: link.targetTitle,
      context: link.context,
      resolved: link.target !== null,
      note: link.target ? toRef(link.target) : null,
    }));
  }

  async graph(userId: number, query: GraphQueryDto) {
    const articles = await this.articlesRepository.find({
      where: { userId },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        isPinned: true,
        categoryId: true,
        tags: { slug: true },
      },
      relations: { tags: true },
    });
    const allIds = new Set(articles.map((a) => a.id));

    if (query.center !== undefined && !allIds.has(query.center)) {
      throw new NotFoundException(`Artigo ${query.center} não encontrado.`);
    }

    // No grafo local a nota central aparece mesmo se estiver arquivada.
    const showArchived = query.includeArchived || query.center !== undefined;
    const visible = articles.filter(
      (a) => showArchived || a.status !== 'archived',
    );
    const visibleIds = new Set(visible.map((a) => a.id));

    const links = await this.linksRepository.find({
      where: { userId },
      select: {
        sourceId: true,
        targetId: true,
        targetTitle: true,
        targetKey: true,
      },
    });

    const edges: GraphEdge[] = [];
    const ghosts = new Map<string, GraphNode>();
    for (const link of links) {
      if (!visibleIds.has(link.sourceId)) continue;
      if (link.targetId !== null && allIds.has(link.targetId)) {
        if (visibleIds.has(link.targetId)) {
          edges.push({ source: link.sourceId, target: link.targetId });
        }
      } else if (query.includeUnresolved) {
        const ghostId = `unresolved:${link.targetKey}`;
        if (!ghosts.has(ghostId)) {
          ghosts.set(ghostId, {
            id: ghostId,
            title: link.targetTitle,
            slug: null,
            status: null,
            isPinned: false,
            categoryId: null,
            tags: [],
            linkCount: 0,
            unresolved: true,
          });
        }
        edges.push({ source: link.sourceId, target: ghostId });
      }
    }

    let nodes: GraphNode[] = [
      ...visible.map(
        (a): GraphNode => ({
          id: a.id,
          title: a.title,
          slug: a.slug,
          status: a.status,
          isPinned: a.isPinned,
          categoryId: a.categoryId,
          tags: a.tags.map((tag) => tag.slug),
          linkCount: 0,
          unresolved: false,
        }),
      ),
      ...ghosts.values(),
    ];
    let keptEdges = edges;

    if (query.center !== undefined) {
      const reachable = neighborhood(edges, query.center, query.depth);
      nodes = nodes.filter((n) => reachable.has(n.id));
      keptEdges = edges.filter(
        (e) => reachable.has(e.source) && reachable.has(e.target),
      );
    }

    const degree = new Map<number | string, number>();
    for (const edge of keptEdges) {
      degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
    }
    for (const node of nodes) {
      node.linkCount = degree.get(node.id) ?? 0;
    }

    return { nodes, edges: keptEdges };
  }

  /**
   * Casa as chaves de links com notas: primeiro pelo slug, depois pelo título
   * e por fim pelos apelidos. Em empate vale a nota mais antiga.
   * Busca só as notas candidatas, usando os índices de titleKey e aliasKeys.
   */
  private async buildResolver(userId: number, keys: string[]) {
    const candidates = keys.length
      ? await this.articlesRepository.find({
          where: [
            { userId, slug: In(keys) },
            { userId, titleKey: In(keys) },
            {
              userId,
              aliasKeys: Raw((column) => `${column} && :keys::varchar[]`, {
                keys,
              }),
            },
          ],
          select: { id: true, slug: true, titleKey: true, aliasKeys: true },
          order: { id: 'ASC' },
        })
      : [];

    const bySlug = new Map<string, number>();
    const byTitle = new Map<string, number>();
    const byAlias = new Map<string, number>();
    for (const note of candidates) {
      if (!bySlug.has(note.slug)) bySlug.set(note.slug, note.id);
      if (note.titleKey && !byTitle.has(note.titleKey)) {
        byTitle.set(note.titleKey, note.id);
      }
      for (const alias of note.aliasKeys ?? []) {
        if (!byAlias.has(alias)) byAlias.set(alias, note.id);
      }
    }
    return (key: string): number | null =>
      bySlug.get(key) ?? byTitle.get(key) ?? byAlias.get(key) ?? null;
  }

  private async assertOwned(userId: number, id: number): Promise<void> {
    if (!(await this.articlesRepository.existsBy({ id, userId }))) {
      throw new NotFoundException(`Artigo ${id} não encontrado.`);
    }
  }
}

function toRef(article: Article): NoteRef {
  return {
    id: article.id,
    title: article.title,
    slug: article.slug,
    status: article.status,
  };
}

/** Nós a até `depth` saltos de `start`, ignorando a direção das arestas. */
function neighborhood(
  edges: GraphEdge[],
  start: number,
  depth: number,
): Set<number | string> {
  const adjacent = new Map<number | string, (number | string)[]>();
  for (const { source, target } of edges) {
    adjacent.set(source, [...(adjacent.get(source) ?? []), target]);
    adjacent.set(target, [...(adjacent.get(target) ?? []), source]);
  }
  const seen = new Set<number | string>([start]);
  let frontier: (number | string)[] = [start];
  for (let step = 0; step < depth && frontier.length > 0; step++) {
    const next: (number | string)[] = [];
    for (const node of frontier) {
      for (const neighbor of adjacent.get(node) ?? []) {
        if (!seen.has(neighbor)) {
          seen.add(neighbor);
          next.push(neighbor);
        }
      }
    }
    frontier = next;
  }
  return seen;
}
