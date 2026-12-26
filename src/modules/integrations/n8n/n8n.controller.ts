import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../../common/decorators/public.decorator';
import { N8N_API_KEY_HEADER, N8nApiKeyGuard } from './n8n-api-key.guard';
import { N8nService } from './n8n.service';
import { N8nLessonDto } from './dto/n8n-lesson.dto';
import { N8nRoadmapDto } from './dto/n8n-roadmap.dto';

/**
 * Webhook chamado pelo n8n quando termina de gerar uma aula.
 * Usa chave de API em vez do JWT do usuário (que expira).
 */
@ApiTags('integrations')
@ApiHeader({ name: N8N_API_KEY_HEADER, required: true })
@Public()
@UseGuards(N8nApiKeyGuard)
@Controller('integrations/n8n')
export class N8nController {
  constructor(private readonly n8nService: N8nService) {}

  /** Plano marcado para a IA que ainda não tem roteiro (ou `plan: null`). */
  @Get('roadmaps/pending')
  pendingRoadmap() {
    return this.n8nService.pendingRoadmap();
  }

  @Post('roadmaps/:planId')
  receiveRoadmap(
    @Param('planId', ParseIntPipe) planId: number,
    @Body() dto: N8nRoadmapDto,
  ) {
    return this.n8nService.receiveRoadmap(planId, dto);
  }

  /** Próximo tópico que precisa de aula (ou `topic: null`). */
  @Get('lessons/next')
  nextLesson() {
    return this.n8nService.nextLesson();
  }

  @Post('lessons')
  @ApiResponse({ status: 201, description: 'Aula criada como rascunho' })
  @ApiResponse({ status: 200, description: 'Aula da inbox atualizada' })
  @ApiResponse({
    status: 409,
    description: 'Aula já revisada (fora da inbox); não sobrescrita',
  })
  async receiveLesson(
    @Body() dto: N8nLessonDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.n8nService.receiveLesson(dto);
    res.status(
      result.status === 'created' ? HttpStatus.CREATED : HttpStatus.OK,
    );
    return result;
  }
}
