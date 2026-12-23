import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { tagSlug } from '../../common/utils/tag-slug';
import { buildTagTree, TagRow } from './tag-tree';
import { Tag } from './tag.entity';
import { CreateTagDto } from './dto/create-tag.dto';
import { UpdateTagDto } from './dto/update-tag.dto';

/** Todas as operações são restritas às tags do próprio usuário. */
@Injectable()
export class TagsService {
  constructor(
    @InjectRepository(Tag) private readonly tagsRepository: Repository<Tag>,
  ) {}

  create(userId: number, dto: CreateTagDto): Promise<Tag> {
    const tag = this.tagsRepository.create({
      ...dto,
      userId,
      slug: this.resolveSlug(dto.slug, dto.name),
    });
    return this.tagsRepository.save(tag);
  }

  findAll(userId: number): Promise<Tag[]> {
    return this.tagsRepository.find({
      where: { userId },
      order: { name: 'ASC' },
    });
  }

  /** Árvore de tags (`estudo/sql` fica dentro de `estudo`) com a contagem de notas. */
  async tree(userId: number) {
    const rows = await this.tagsRepository.query<TagRow[]>(
      `SELECT t.id, t.name, t.slug,
              COALESCE(array_agg(a.id) FILTER (WHERE a.id IS NOT NULL), '{}') AS "articleIds"
         FROM tag t
         LEFT JOIN article_tags at ON at."tagId" = t.id
         LEFT JOIN article a ON a.id = at."articleId" AND a."deletedAt" IS NULL
        WHERE t."userId" = $1
        GROUP BY t.id`,
      [userId],
    );
    return buildTagTree(rows);
  }

  /**
   * Retorna as tags pelo nome, criando as que não existem (casadas pelo slug).
   * O INSERT ... ON CONFLICT DO NOTHING evita erro se duas requisições
   * criarem a mesma tag ao mesmo tempo.
   */
  async findOrCreateByNames(userId: number, names: string[]): Promise<Tag[]> {
    const bySlug = new Map<string, string>();
    for (const name of names) {
      const slug = tagSlug(name);
      if (slug && !bySlug.has(slug)) {
        bySlug.set(slug, name.trim());
      }
    }
    if (bySlug.size === 0) {
      return [];
    }

    await this.tagsRepository
      .createQueryBuilder()
      .insert()
      .values([...bySlug].map(([slug, name]) => ({ userId, slug, name })))
      .orIgnore()
      .execute();

    return this.tagsRepository.findBy({
      userId,
      slug: In([...bySlug.keys()]),
    });
  }

  async findOne(userId: number, id: number): Promise<Tag> {
    const tag = await this.tagsRepository.findOneBy({ id, userId });
    if (!tag) {
      throw new NotFoundException(`Tag ${id} não encontrada.`);
    }
    return tag;
  }

  /** Busca várias tags do usuário e falha se alguma não existir (ou for de outro). */
  async findByIds(userId: number, ids: number[]): Promise<Tag[]> {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) {
      return [];
    }
    const tags = await this.tagsRepository.findBy({
      id: In(uniqueIds),
      userId,
    });
    if (tags.length !== uniqueIds.length) {
      const found = new Set(tags.map((tag) => tag.id));
      const missing = uniqueIds.filter((id) => !found.has(id));
      throw new NotFoundException(
        `Tags não encontradas: ${missing.join(', ')}`,
      );
    }
    return tags;
  }

  async update(userId: number, id: number, dto: UpdateTagDto): Promise<Tag> {
    const tag = await this.findOne(userId, id);
    Object.assign(tag, dto);
    if (dto.slug !== undefined) {
      tag.slug = this.resolveSlug(dto.slug, tag.name);
    }
    return this.tagsRepository.save(tag);
  }

  async remove(userId: number, id: number): Promise<void> {
    await this.findOne(userId, id);
    // As ligações em article_tags são removidas em cascata.
    await this.tagsRepository.delete({ id, userId });
  }

  private resolveSlug(slug: string | undefined, name: string): string {
    const resolved = slug ?? tagSlug(name);
    if (!resolved) {
      throw new BadRequestException('Não foi possível gerar um slug válido.');
    }
    return resolved;
  }
}
