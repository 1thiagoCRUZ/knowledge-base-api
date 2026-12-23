import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Attachment } from './attachment.entity';
import { AttachmentsService } from './attachments.service';
import {
  CreateAttachmentUrlDto,
  ListAttachmentsQueryDto,
  UploadAttachmentDto,
} from './dto/attachment.dto';

export const MAX_UPLOAD_BYTES =
  (Number(process.env.MAX_UPLOAD_MB) || 10) * 1024 * 1024;

/** Cabeçalhos de uma resposta com arquivo: tipo fixo, sem sniffing e sem scripts. */
export function fileHeaders(res: Response, attachment: Attachment): void {
  const inline = /^(image\/|application\/pdf)/.test(attachment.mimeType);
  res.set({
    'Content-Type': attachment.mimeType,
    'Content-Length': String(attachment.sizeBytes),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, max-age=300',
  });
}

@ApiTags('attachments')
@ApiBearerAuth()
@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  /**
   * Envia um arquivo (campo multipart `file`). Aceita PNG, JPEG, GIF, WebP,
   * PDF, TXT, MD e CSV, conferidos pelo conteúdo. A resposta traz `markdown`
   * para colar na nota (`![nome](attachment:ID)`).
   */
  @Post()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UploadAttachmentDto,
  ) {
    return this.attachmentsService.upload(user.id, file, dto.articleId);
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAttachmentsQueryDto,
  ) {
    return this.attachmentsService.findAll(user.id, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.attachmentsService.findOne(user.id, id);
  }

  /** Baixa o arquivo (exige o token no cabeçalho). Para `<img>`, use `POST :id/url`. */
  @Get(':id/file')
  async file(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { attachment, stream } = await this.attachmentsService.open(
      user.id,
      id,
    );
    fileHeaders(res, attachment);
    return new StreamableFile(stream);
  }

  /** Gera um link temporário (`/files/:id?exp=&sig=`) que abre sem cabeçalho de autorização. */
  @Post(':id/url')
  @HttpCode(HttpStatus.OK)
  createUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateAttachmentUrlDto,
  ) {
    return this.attachmentsService.createUrl(user.id, id, dto.ttlSeconds);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.attachmentsService.remove(user.id, id);
  }
}
