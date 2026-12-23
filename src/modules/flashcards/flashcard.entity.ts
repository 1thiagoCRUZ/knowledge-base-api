import { Exclude, Expose } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Article } from '../articles/article.entity';
import { User } from '../users/user.entity';

export const FLASHCARD_STATES = ['new', 'learning', 'review'] as const;
export type FlashcardState = (typeof FLASHCARD_STATES)[number];

/** Cartão de revisão espaçada. O estado do agendamento (SM-2) fica no próprio cartão. */
@Entity('flashcard')
@Index('IDX_flashcard_userId_dueOn', ['userId', 'dueOn'])
export class Flashcard {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_flashcard' })
  id: number;

  @Exclude({ toPlainOnly: true })
  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_flashcard_userId',
  })
  user: User;

  /** Nota de origem (opcional). Se a nota for apagada de vez, o cartão fica. */
  @Index('IDX_flashcard_articleId')
  @Column({ type: 'integer', nullable: true })
  articleId: number | null;

  @ManyToOne(() => Article, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'articleId',
    foreignKeyConstraintName: 'FK_flashcard_articleId',
  })
  article: Article | null;

  @Column({ type: 'text' })
  front: string;

  @Column({ type: 'text' })
  back: string;

  @Column({ type: 'double precision', default: 2.5 })
  easeFactor: number;

  /** Intervalo atual, em dias. 0 = acabou de errar (volta hoje). */
  @Column({ type: 'integer', default: 0 })
  intervalDays: number;

  /** Acertos seguidos desde o último erro. */
  @Column({ type: 'integer', default: 0 })
  repetitions: number;

  @Column({ type: 'integer', default: 0 })
  lapses: number;

  /** Dia (YYYY-MM-DD, no fuso do usuário) em que o cartão volta. */
  @Column({ type: 'date', default: () => 'CURRENT_DATE' })
  dueOn: string;

  @Column({ type: 'timestamptz', nullable: true })
  lastReviewedAt: Date | null;

  /** Cartão pausado: não entra na fila. */
  @Column({ type: 'boolean', default: false })
  suspended: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  /** new: nunca revisado · learning: errou e está recomeçando · review: na escada de intervalos. */
  @Expose()
  get state(): FlashcardState {
    if (this.lastReviewedAt === null) return 'new';
    return this.repetitions === 0 ? 'learning' : 'review';
  }
}
