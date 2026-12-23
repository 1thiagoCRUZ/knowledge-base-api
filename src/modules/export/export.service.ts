import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { instanceToPlain } from 'class-transformer';
import { strToU8, zipSync } from 'fflate';
import { EntityManager } from 'typeorm';
import { Article } from '../articles/article.entity';
import { AttachmentsService } from '../attachments/attachments.service';
import { Category } from '../categories/category.entity';
import { Flashcard } from '../flashcards/flashcard.entity';
import { PomodoroSession } from '../pomodoro/pomodoro-session.entity';
import { StudyPlan } from '../study-plans/study-plan.entity';
import { Tag } from '../tags/tag.entity';
import {
  fileNameFor,
  notePath,
  renderNote,
  rewriteAttachmentLinks,
} from './export-format';

export interface ExportOptions {
  /** Inclui os arquivos anexados no zip (pode ficar grande). */
  includeAttachments?: boolean;
}

const json = (value: unknown) => strToU8(JSON.stringify(value, null, 2));

/** Exporta tudo do usuário num zip: notas em Markdown (abre no Obsidian) e os demais dados em JSON. */
@Injectable()
export class ExportService {
  constructor(
    @InjectEntityManager() private readonly manager: EntityManager,
    private readonly attachmentsService: AttachmentsService,
  ) {}

  async buildZip(
    userId: number,
    { includeAttachments = false }: ExportOptions = {},
  ): Promise<Buffer> {
    const [notes, tags, categories, flashcards, plans, sessions] =
      await Promise.all([
        this.manager.find(Article, {
          where: { userId },
          relations: { category: true, tags: true },
          order: { id: 'ASC' },
        }),
        this.manager.find(Tag, { where: { userId }, order: { id: 'ASC' } }),
        this.manager.find(Category, {
          where: { userId },
          order: { id: 'ASC' },
        }),
        this.manager.find(Flashcard, {
          where: { userId },
          order: { id: 'ASC' },
        }),
        this.manager.find(StudyPlan, {
          where: { userId },
          relations: { topics: true },
          order: { id: 'ASC' },
        }),
        this.manager.find(PomodoroSession, {
          where: { userId },
          order: { startedAt: 'ASC' },
        }),
      ]);

    const files: Record<string, Uint8Array> = {};

    const attachmentPaths = new Map<number, string>();
    if (includeAttachments) {
      for (const { attachment, data } of await this.attachmentsService.readAll(
        userId,
      )) {
        const path = `_attachments/${attachment.id}-${fileNameFor(attachment.originalName)}`;
        attachmentPaths.set(attachment.id, path);
        files[path] = new Uint8Array(data);
      }
    }

    const used = new Set<string>();
    for (const note of notes) {
      const path = notePath(note, used);
      const body = rewriteAttachmentLinks(note.content, path, attachmentPaths);
      files[path] = strToU8(renderNote(note, body));
    }

    files['_data/tags.json'] = json(instanceToPlain(tags));
    files['_data/categories.json'] = json(instanceToPlain(categories));
    files['_data/flashcards.json'] = json(instanceToPlain(flashcards));
    files['_data/study-plans.json'] = json(instanceToPlain(plans));
    files['_data/pomodoro-sessions.json'] = json(instanceToPlain(sessions));
    files['_data/manifest.json'] = json({
      exportedAt: new Date().toISOString(),
      format: 1,
      counts: {
        notes: notes.length,
        tags: tags.length,
        categories: categories.length,
        flashcards: flashcards.length,
        studyPlans: plans.length,
        pomodoroSessions: sessions.length,
        attachments: attachmentPaths.size,
      },
      note:
        'As notas ficam em .md com frontmatter (title, tags, aliases, created). ' +
        'Importe a pasta inteira (como .zip) de volta em POST /articles/import ou abra-a no Obsidian.',
    });

    return Buffer.from(zipSync(files, { level: 6 }));
  }
}
