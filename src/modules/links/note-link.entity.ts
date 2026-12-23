import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Article } from '../articles/article.entity';

/**
 * Um `[[wikilink]]` dentro de uma nota. Se o alvo ainda não existe, `targetId`
 * fica nulo (link não resolvido) e é preenchido quando a nota for criada.
 */
@Entity('note_link')
@Unique('UQ_note_link_source_key', ['sourceId', 'targetKey'])
export class NoteLink {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_note_link' })
  id: number;

  @Exclude({ toPlainOnly: true })
  @Index('IDX_note_link_userId')
  @Column()
  userId: number;

  @Column()
  sourceId: number;

  @ManyToOne(() => Article, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'sourceId',
    foreignKeyConstraintName: 'FK_note_link_sourceId',
  })
  source: Article;

  @Index('IDX_note_link_targetId')
  @Column({ type: 'integer', nullable: true })
  targetId: number | null;

  @ManyToOne(() => Article, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'targetId',
    foreignKeyConstraintName: 'FK_note_link_targetId',
  })
  target: Article | null;

  /** Título do alvo como foi escrito no link. */
  @Column()
  targetTitle: string;

  /** Slug do título, usado para casar com a nota. */
  @Column()
  targetKey: string;

  /** Linha onde o link aparece. */
  @Column({ type: 'text', default: '' })
  context: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
