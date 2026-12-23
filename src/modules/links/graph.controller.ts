import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GraphQueryDto } from './dto/graph-query.dto';
import { LinksService } from './links.service';

@ApiTags('graph')
@ApiBearerAuth()
@Controller('graph')
export class GraphController {
  constructor(private readonly linksService: LinksService) {}

  /** Nós e arestas das notas ligadas por `[[wikilinks]]`, prontos para desenhar. */
  @Get()
  graph(@CurrentUser() user: AuthenticatedUser, @Query() query: GraphQueryDto) {
    return this.linksService.graph(user.id, query);
  }
}
