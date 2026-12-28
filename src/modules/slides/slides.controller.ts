import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SlidesService } from './slides.service';

@ApiTags('articles')
@ApiBearerAuth()
@Controller('articles')
export class SlidesController {
  constructor(private readonly slides: SlidesService) {}

  /** Começa a gerar, com o Gemini, uma apresentação a partir da aula. */
  @Post(':id/slides')
  @HttpCode(202)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  start(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.slides.start(user.id, id);
  }

  /** Andamento da geração. */
  @Get(':id/slides')
  status(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.slides.status(user.id, id);
  }
}
