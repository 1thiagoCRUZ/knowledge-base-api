import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import { StudyTopic } from './study-topic.entity';

/** Uma "Tabela de Estudos": um assunto dividido em tópicos. */
@Entity('study_plan')
export class StudyPlan {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_study_plan' })
  id: number;

  @Exclude({ toPlainOnly: true })
  @Index('IDX_study_plan_userId')
  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_study_plan_userId',
  })
  user: User;

  @Column()
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** A IA (via n8n) monta o roteiro e gera as aulas deste plano. */
  @Column({ default: false })
  aiEnabled: boolean;

  @OneToMany(() => StudyTopic, (topic) => topic.plan)
  topics: StudyTopic[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
