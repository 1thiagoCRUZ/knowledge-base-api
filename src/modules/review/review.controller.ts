import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { NoteDoneDto, NotePlanDto } from './review.dto';
import { ReviewService } from './review.service';

@ApiTags('review')
@ApiBearerAuth()
@Controller('review')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  /** "Revisar hoje": cartões vencidos + notas que voltam à rotação. */
  @Get('today')
  today(@CurrentUser() user: AuthenticatedUser) {
    return this.reviewService.overview(user.id);
  }

  /** Coloca a nota na rotação de revisão periódica (ou a tira dela). */
  @Put('notes/:id')
  setPlan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: NotePlanDto,
  ) {
    return this.reviewService.setPlan(user.id, id, dto.enabled);
  }

  /** Marca a nota como revisada (`again`, `good` ou `easy`) e agenda a próxima. */
  @Post('notes/:id/done')
  @HttpCode(HttpStatus.OK)
  done(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: NoteDoneDto,
  ) {
    return this.reviewService.markReviewed(user.id, id, dto.rating);
  }
}
