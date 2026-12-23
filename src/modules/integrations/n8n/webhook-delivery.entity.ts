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
import { Article } from '../../articles/article.entity';
import { User } from '../../users/user.entity';

export const DELIVERY_OUTCOMES = [
  'created',
  'updated',
  'conflict',
  'error',
] as const;
export type DeliveryOutcome = (typeof DELIVERY_OUTCOMES)[number];

/** Uma chamada do webhook do n8n e o que aconteceu com ela. */
@Entity('webhook_delivery')
@Index('IDX_webhook_delivery_userId_createdAt', ['userId', 'createdAt'])
export class WebhookDelivery {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_webhook_delivery' })
  id: number;

  @Exclude({ toPlainOnly: true })
  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_webhook_delivery_userId',
  })
  user: User;

  @Column({ type: 'varchar', length: 20, default: 'n8n' })
  source: string;

  @Column({ type: 'varchar', nullable: true })
  externalId: string | null;

  @Column({ type: 'varchar', nullable: true })
  title: string | null;

  @Column({ type: 'varchar', length: 20 })
  outcome: DeliveryOutcome;

  /** Status HTTP devolvido ao n8n. */
  @Column({ type: 'integer' })
  httpStatus: number;

  @Column({ type: 'integer', nullable: true })
  articleId: number | null;

  @ManyToOne(() => Article, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'articleId',
    foreignKeyConstraintName: 'FK_webhook_delivery_articleId',
  })
  article: Article | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  /** Corpo recebido (sem o cabeçalho com a chave), para poder reenviar. */
  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  /** Se esta entrega foi um reenvio, o ID da original. */
  @Column({ type: 'integer', nullable: true })
  replayOf: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
