import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { isValidIsoDate, todayIn } from '../../common/utils/date';
import { ArticlesService } from '../articles/articles.service';
import { PomodoroSettingsService } from '../pomodoro/pomodoro-settings.service';

function assertDate(date: string): string {
  if (!isValidIsoDate(date)) {
    throw new BadRequestException(
      'Data inválida. Use o formato YYYY-MM-DD, ex.: 2026-12-22.',
    );
  }
  return date;
}

/** Notas diárias (uma por dia, como no Obsidian). */
@ApiTags('daily')
@ApiBearerAuth()
@Controller('daily')
export class DailyController {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly settingsService: PomodoroSettingsService,
  ) {}

  /** Dias de um mês que têm nota (`?month=2026-12`), para montar o calendário. */
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query('month') month?: string) {
    if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new BadRequestException('Informe month no formato YYYY-MM.');
    }
    return this.articlesService.listDaily(user.id, month);
  }

  /** Abre a nota de hoje (no fuso das configurações), criando se preciso. */
  @Post('today')
  @HttpCode(HttpStatus.OK)
  async today(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { timezone } = await this.settingsService.get(user.id);
    return this.open(user.id, todayIn(timezone), res);
  }

  @Get(':date')
  find(@CurrentUser() user: AuthenticatedUser, @Param('date') date: string) {
    return this.articlesService.findDaily(user.id, assertDate(date));
  }

  /** Abre a nota do dia, criando com o modelo se ainda não existir (201 / 200). */
  @Post(':date')
  @HttpCode(HttpStatus.OK)
  openDate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('date') date: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.open(user.id, assertDate(date), res);
  }

  private async open(userId: number, date: string, res: Response) {
    const { note, created } = await this.articlesService.openDaily(
      userId,
      date,
    );
    if (created) {
      res.status(HttpStatus.CREATED);
    }
    return note;
  }
}
