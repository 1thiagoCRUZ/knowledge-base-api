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
import { Article } from '../articles/article.entity';
import { User } from '../users/user.entity';

/** Arquivo anexado (imagem, PDF, texto). O conteúdo fica no storage; aqui só os metadados. */
@Entity('attachment')
@Index('IDX_attachment_userId', ['userId'])
export class Attachment {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_attachment' })
  id: number;

  @Exclude({ toPlainOnly: true })
  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_attachment_userId',
  })
  user: User;

  /** Nota em que o arquivo foi usado (opcional). Se a nota for apagada de vez, o arquivo fica. */
  @Index('IDX_attachment_articleId')
  @Column({ type: 'integer', nullable: true })
  articleId: number | null;

  @ManyToOne(() => Article, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'articleId',
    foreignKeyConstraintName: 'FK_attachment_articleId',
  })
  article: Article | null;

  @Column()
  originalName: string;

  /** Tipo detectado pelo conteúdo do arquivo, não pelo que o cliente declarou. */
  @Column({ type: 'varchar', length: 100 })
  mimeType: string;

  @Column({ type: 'integer' })
  sizeBytes: number;

  @Column({ type: 'varchar', length: 64 })
  sha256: string;

  /** Caminho no storage; gerado pelo servidor, nunca vem do cliente. */
  @Exclude({ toPlainOnly: true })
  @Column({ type: 'varchar', unique: true })
  storageKey: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
