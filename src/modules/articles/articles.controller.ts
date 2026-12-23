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
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { LinksService } from '../links/links.service';
import { ArticleVersionsService } from './article-versions.service';
import { ArticlesService } from './articles.service';
import { ImportOptionsDto } from './dto/import-options.dto';
import { ImportService, MAX_IMPORT_FILES } from './import/import.service';
import { CaptureArticleDto } from './dto/capture-article.dto';
import { CreateArticleDto } from './dto/create-article.dto';
import { UpdateArticleDto } from './dto/update-article.dto';
import { ListArticlesQueryDto } from './dto/list-articles-query.dto';

@ApiTags('articles')
@ApiBearerAuth()
@Controller('articles')
export class ArticlesController {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly versionsService: ArticleVersionsService,
    private readonly linksService: LinksService,
    private readonly importService: ImportService,
  ) {}

  @Post()
  create(
    @Body() dto: CreateArticleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.articlesService.create(user.id, dto);
  }

  /** Captura rápida: só `content` é obrigatório; a nota nasce na inbox. */
  @Post('capture')
  capture(
    @Body() dto: CaptureArticleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.articlesService.capture(user.id, dto);
  }

  /**
   * Importa arquivos `.md`/`.txt` ou um `.zip` (vault do Obsidian). Campo
   * multipart `files`. Lê frontmatter (title, tags, aliases, created) e #tags;
   * a pasta de primeiro nível vira categoria.
   */
  @Post('import')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FilesInterceptor('files', MAX_IMPORT_FILES, {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  import(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFiles() files: Express.Multer.File[],
    @Body() options: ImportOptionsDto,
  ) {
    return this.importService.importFiles(user.id, files, options.status);
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListArticlesQueryDto,
  ) {
    return this.articlesService.findAll(user.id, query);
  }

  // As rotas fixas da lixeira vêm antes de `:id`.
  @Get('trash')
  findTrash(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.articlesService.findTrash(user.id, query);
  }

  @Delete('trash')
  async emptyTrash(@CurrentUser() user: AuthenticatedUser) {
    return { deleted: await this.articlesService.emptyTrash(user.id) };
  }

  @Get('slug/:slug')
  findBySlug(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ) {
    return this.articlesService.findBySlug(user.id, slug);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.articlesService.findOne(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateArticleDto,
  ) {
    return this.articlesService.update(user.id, id, dto);
  }

  /** Move para a lixeira. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.articlesService.remove(user.id, id);
  }

  @Post(':id/restore')
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.articlesService.restore(user.id, id);
  }

  /** Exclui de vez. Só funciona para notas que já estão na lixeira. */
  @Delete(':id/permanent')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePermanently(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.articlesService.removePermanently(user.id, id);
  }

  /** Notas que citam esta com `[[wikilink]]`, com a linha do trecho. */
  @Get(':id/backlinks')
  backlinks(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.linksService.backlinks(user.id, id);
  }

  /** Links que saem desta nota; os sem alvo (`resolved: false`) são notas a criar. */
  @Get(':id/links')
  links(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.linksService.outgoing(user.id, id);
  }

  @Get(':id/versions')
  versions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.versionsService.list(user.id, id);
  }

  @Get(':id/versions/:versionId')
  version(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('versionId', ParseIntPipe) versionId: number,
  ) {
    return this.versionsService.findOne(user.id, id, versionId);
  }

  @Post(':id/versions/:versionId/restore')
  restoreVersion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('versionId', ParseIntPipe) versionId: number,
  ) {
    return this.articlesService.restoreVersion(user.id, id, versionId);
  }
}
