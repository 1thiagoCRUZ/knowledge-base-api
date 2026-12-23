import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Article } from './article.entity';

/** Foto do título e do conteúdo de uma nota antes de uma edição. */
@Entity('article_version')
@Index('IDX_article_version_articleId_createdAt', ['articleId', 'createdAt'])
export class ArticleVersion {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_article_version' })
  id: number;

  @Exclude({ toPlainOnly: true })
  @Column()
  userId: number;

  @Column()
  articleId: number;

  @ManyToOne(() => Article, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'articleId',
    foreignKeyConstraintName: 'FK_article_version_articleId',
  })
  article: Article;

  @Column()
  title: string;

  @Column({ type: 'text' })
  content: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
