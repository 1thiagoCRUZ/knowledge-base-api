import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { StudyStatsQueryDto } from './stats.dto';
import { StatsService } from './stats.service';

@ApiTags('stats')
@ApiBearerAuth()
@Controller('stats')
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  /**
   * Visão geral do estudo nos últimos `days` dias: foco, revisões de
   * flashcards, tópicos concluídos, sequência de dias e tempo por plano e tag.
   */
  @Get('study')
  study(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: StudyStatsQueryDto,
  ) {
    return this.statsService.study(user.id, query.days);
  }
}
