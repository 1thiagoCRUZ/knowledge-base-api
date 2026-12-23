import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  BulkCreateFlashcardsDto,
  CreateFlashcardDto,
  FlashcardStatsQueryDto,
  ListFlashcardsQueryDto,
  QueueQueryDto,
  ReviewFlashcardDto,
  UpdateFlashcardDto,
} from './dto/flashcard.dto';
import { FlashcardsService } from './flashcards.service';

@ApiTags('flashcards')
@ApiBearerAuth()
@Controller('flashcards')
export class FlashcardsController {
  constructor(private readonly flashcardsService: FlashcardsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateFlashcardDto,
  ) {
    return this.flashcardsService.create(user.id, dto);
  }

  /** Vários cartões de uma vez (útil para gerar por IA ou importar). */
  @Post('bulk')
  createBulk(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BulkCreateFlashcardsDto,
  ) {
    return this.flashcardsService.createBulk(user.id, dto);
  }

  /** Cria cartões das linhas `Pergunta :: Resposta` de uma nota. */
  @Post('from-note/:articleId')
  createFromNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('articleId', ParseIntPipe) articleId: number,
  ) {
    return this.flashcardsService.createFromNote(user.id, articleId);
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListFlashcardsQueryDto,
  ) {
    return this.flashcardsService.findAll(user.id, query);
  }

  /** Fila de revisão de hoje, com os intervalos de cada botão. */
  @Get('queue')
  queue(@CurrentUser() user: AuthenticatedUser, @Query() query: QueueQueryDto) {
    return this.flashcardsService.queue(user.id, query);
  }

  @Get('stats')
  stats(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: FlashcardStatsQueryDto,
  ) {
    return this.flashcardsService.stats(user.id, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.flashcardsService.findOne(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFlashcardDto,
  ) {
    return this.flashcardsService.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.flashcardsService.remove(user.id, id);
  }

  /** Responde um cartão: `again`, `hard`, `good` ou `easy`. Devolve o cartão reagendado. */
  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReviewFlashcardDto,
  ) {
    return this.flashcardsService.review(user.id, id, dto.grade);
  }
}
