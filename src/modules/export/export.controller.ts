import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BackupService } from './backup.service';
import { ExportQueryDto } from './export-query.dto';
import { ExportService } from './export.service';

@ApiTags('export')
@ApiBearerAuth()
@Controller('export')
export class ExportController {
  constructor(
    private readonly exportService: ExportService,
    private readonly backupService: BackupService,
  ) {}

  /**
   * Baixa tudo num zip: notas em `.md` com frontmatter (abre no Obsidian) e
   * `_data/*.json` com flashcards, planos de estudo, Pomodoro, tags e categorias.
   */
  @Get()
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const zip = await this.exportService.buildZip(user.id, {
      includeAttachments: query.attachments,
    });
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="knowledge-base-${new Date().toISOString().slice(0, 10)}.zip"`,
      'Content-Length': String(zip.length),
      'Cache-Control': 'no-store',
    });
    return new StreamableFile(zip);
  }

  /** Gera agora o backup em BACKUP_DIR (o agendado roda todo dia às 4h). 503 se BACKUP_DIR não está definido. */
  @Post('backup')
  @HttpCode(HttpStatus.OK)
  backup(@CurrentUser() user: AuthenticatedUser) {
    return this.backupService.backupUser(user.id);
  }
}
