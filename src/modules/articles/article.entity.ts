import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import { Category } from '../categories/category.entity';
import { Tag } from '../tags/tag.entity';

/**
 * Índice GIN de busca full-text, criado na migration com
 * to_tsvector('portuguese', title || ' ' || content).
 * `synchronize: false` impede o TypeORM de tentar recriá-lo.
 */
export const ARTICLE_SEARCH_VECTOR = `to_tsvector('portuguese', article.title || ' ' || article.content)`;

export const ARTICLE_SOURCES = ['manual', 'n8n', 'daily', 'import'] as const;
export type ArticleSource = (typeof ARTICLE_SOURCES)[number];

/** inbox: ainda não revisada · active: nota em uso · archived: guardada fora do caminho. */
export const ARTICLE_STATUSES = ['inbox', 'active', 'archived'] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

/**
 * Slug e (source, externalId) são únicos por usuário entre as notas fora da
 * lixeira: uma nota excluída não segura o slug.
 */
@Entity()
@Index('UQ_article_userId_slug', ['userId', 'slug'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
@Index(
  'UQ_article_userId_source_externalId',
  ['userId', 'source', 'externalId'],
  {
    unique: true,
    where: '"deletedAt" IS NULL',
  },
)
@Index('IDX_article_search', { synchronize: false })
@Index('IDX_article_aliasKeys', { synchronize: false })
@Index('IDX_article_userId_nextReviewOn', { synchronize: false })
@Index('IDX_article_userId_titleKey', ['userId', 'titleKey'])
export class Article {
  @PrimaryGeneratedColumn()
  id: number;

  @Exclude({ toPlainOnly: true })
  @Index('IDX_article_userId')
  @Column()
  userId: number;

  @ManyToOne(() => User, (user) => user.articles)
  @JoinColumn({ name: 'userId' })
  user: User;

  @Index('IDX_article_categoryId')
  @Column({ type: 'integer', nullable: true })
  categoryId: number | null;

  @ManyToOne(() => Category, (category) => category.articles, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'categoryId' })
  category: Category | null;

  @Column()
  title: string;

  @Column()
  slug: string;

  /** Conteúdo em Markdown. */
  @Column({ type: 'text' })
  content: string;

  /** Outros nomes da nota; `[[apelido]]` leva até ela. */
  @Column({ type: 'varchar', array: true, default: () => `'{}'` })
  aliases: string[];

  /** Slug do título, para casar com `[[links]]` sem varrer as notas. */
  @Exclude({ toPlainOnly: true })
  @Column({ type: 'varchar', default: '' })
  titleKey: string;

  /** Slug de cada apelido. */
  @Exclude({ toPlainOnly: true })
  @Column({ type: 'varchar', array: true, default: () => `'{}'` })
  aliasKeys: string[];

  @Column({ type: 'varchar', length: 20, default: 'inbox' })
  status: ArticleStatus;

  @Column({ default: false })
  isPinned: boolean;

  /** Quantas vezes a nota foi revisada (sobe a escada de intervalos da revisão periódica). */
  @Column({ type: 'integer', default: 0 })
  reviewCount: number;

  /** Próxima revisão (YYYY-MM-DD). Nulo = a nota está fora da rotação de revisão. */
  @Column({ type: 'date', nullable: true })
  nextReviewOn: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastReviewedAt: Date | null;

  @Column({ default: false })
  isFavorite: boolean;

  /** De onde o artigo veio: escrito à mão ou gerado por uma integração. */
  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source: ArticleSource;

  /** ID na origem (ex.: n8n). Garante que reenviar a mesma aula não a duplica. */
  @Column({ type: 'varchar', nullable: true })
  externalId: string | null;

  /** Agrupa aulas de uma mesma série/curso (opcional). */
  @Index('IDX_article_series')
  @Column({ type: 'varchar', nullable: true })
  series: string | null;

  /** Ordem da aula dentro da série. */
  @Column({ type: 'integer', nullable: true })
  seriesPosition: number | null;

  /** Dados livres da origem (workflow, modelo, prompt...). */
  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @ManyToMany(() => Tag, (tag) => tag.articles)
  @JoinTable({
    name: 'article_tags',
    joinColumn: {
      name: 'articleId',
      referencedColumnName: 'id',
      foreignKeyConstraintName: 'FK_article_tags_articleId',
    },
    inverseJoinColumn: {
      name: 'tagId',
      referencedColumnName: 'id',
      foreignKeyConstraintName: 'FK_article_tags_tagId',
    },
  })
  tags: Tag[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  /** Preenchido quando a nota vai para a lixeira. */
  @DeleteDateColumn({ type: 'timestamptz' })
  deletedAt: Date | null;
}
