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
import { Flashcard } from './flashcard.entity';
import type { Grade } from './sm2';

/** Registro de cada revisão: base das estatísticas (retenção, sequência, previsão). */
@Entity('flashcard_review')
@Index('IDX_flashcard_review_userId_reviewedOn', ['userId', 'reviewedOn'])
export class FlashcardReview {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_flashcard_review' })
  id: number;

  @Exclude({ toPlainOnly: true })
  @Column()
  userId: number;

  @Column()
  flashcardId: number;

  @ManyToOne(() => Flashcard, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'flashcardId',
    foreignKeyConstraintName: 'FK_flashcard_review_flashcardId',
  })
  flashcard: Flashcard;

  @Column({ type: 'varchar', length: 5 })
  grade: Grade;

  /** Era a primeira vez que o cartão aparecia? Serve para o limite diário de novos. */
  @Column({ type: 'boolean' })
  wasNew: boolean;

  @Column({ type: 'integer' })
  intervalBefore: number;

  @Column({ type: 'integer' })
  intervalAfter: number;

  @Column({ type: 'double precision' })
  easeAfter: number;

  /** Dia local (no fuso do usuário) da revisão. */
  @Column({ type: 'date' })
  reviewedOn: string;

  @CreateDateColumn({ type: 'timestamptz' })
  reviewedAt: Date;
}
