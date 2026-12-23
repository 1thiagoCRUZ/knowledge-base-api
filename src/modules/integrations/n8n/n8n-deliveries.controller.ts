import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ListDeliveriesQueryDto } from './dto/list-deliveries-query.dto';
import { N8nService } from './n8n.service';
import { WebhookDeliveriesService } from './webhook-deliveries.service';

/** Histórico do webhook do n8n (usa o login normal, não a chave do n8n). */
@ApiTags('integrations')
@ApiBearerAuth()
@Controller('integrations/n8n/deliveries')
export class N8nDeliveriesController {
  constructor(
    private readonly deliveries: WebhookDeliveriesService,
    private readonly n8nService: N8nService,
  ) {}

  /** Entregas recentes, com o resultado de cada uma (`created`, `updated`, `conflict`, `error`). */
  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDeliveriesQueryDto,
  ) {
    return this.deliveries.findAll(user.id, query);
  }

  /** Uma entrega com o corpo recebido. */
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.deliveries.findOne(user.id, id);
  }

  /** Reprocessa o corpo guardado, como se o n8n tivesse enviado de novo. */
  @Post(':id/replay')
  @HttpCode(HttpStatus.OK)
  replay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.n8nService.replay(user.id, id);
  }
}
