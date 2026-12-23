import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import { mkdir, readdir, rm, writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import { EntityManager } from 'typeorm';
import { User } from '../users/user.entity';
import { ExportService } from './export.service';

const FILE_PATTERN = /^knowledge-base-\d{4}-\d{2}-\d{2}\.zip$/;

/**
 * Backup agendado: um zip por usuário, por dia, em BACKUP_DIR. Mantém os
 * BACKUP_KEEP mais recentes. Os anexos já ficam em UPLOADS_DIR e não entram
 * no zip: faça backup (ou monte volume) dessa pasta também.
 */
@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  private readonly dir: string | null;
  private readonly keep: number;

  constructor(
    config: ConfigService,
    private readonly exportService: ExportService,
    @InjectEntityManager() private readonly manager: EntityManager,
  ) {
    const dir = config.get<string>('BACKUP_DIR');
    this.dir = dir ? resolve(dir) : null;
    this.keep = Number(config.get('BACKUP_KEEP', 14));
  }

  get enabled(): boolean {
    return this.dir !== null;
  }

  @Cron('0 4 * * *')
  async runScheduled(): Promise<void> {
    if (!this.dir) return;
    const users = await this.manager.find(User, { select: { id: true } });
    for (const user of users) {
      try {
        await this.backupUser(user.id);
      } catch (error) {
        this.logger.error(
          `Backup do usuário ${user.id} falhou: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  /** Gera (ou sobrescreve, no mesmo dia) o backup do usuário e apaga os mais antigos. */
  async backupUser(
    userId: number,
    now: Date = new Date(),
  ): Promise<{ file: string; bytes: number; kept: number }> {
    if (!this.dir) {
      throw new ServiceUnavailableException(
        'Backup desativado. Defina BACKUP_DIR.',
      );
    }
    const userDir = join(this.dir, `user-${userId}`);
    await mkdir(userDir, { recursive: true });

    const zip = await this.exportService.buildZip(userId);
    const file = `knowledge-base-${now.toISOString().slice(0, 10)}.zip`;
    await writeFile(join(userDir, file), zip);

    const all = (await readdir(userDir))
      .filter((f) => FILE_PATTERN.test(f))
      .sort();
    const stale = all.slice(0, Math.max(0, all.length - this.keep));
    await Promise.all(stale.map((f) => rm(join(userDir, f), { force: true })));
    return { file, bytes: zip.length, kept: all.length - stale.length };
  }
}
