import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/user.entity';

/**
 * Refresh token opaco. Só o hash SHA-256 fica no banco, então um vazamento da
 * tabela não revela tokens utilizáveis. Cada login abre uma "família"; a cada
 * renovação o token é trocado por outro da mesma família.
 */
@Entity('refresh_token')
@Index('IDX_refresh_token_userId', ['userId'])
@Index('IDX_refresh_token_familyId', ['familyId'])
export class RefreshToken {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_refresh_token' })
  id: number;

  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_refresh_token_userId',
  })
  user: User;

  @Column({ type: 'uuid' })
  familyId: string;

  @Column({ type: 'varchar', length: 64, unique: true })
  tokenHash: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  /** Preenchido quando o token foi trocado por outro, ou a sessão encerrada. */
  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  userAgent: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
