import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { AttachmentsService } from './attachments.service';
import { fileHeaders } from './attachments.controller';
import { SignedFileQueryDto } from './dto/signed-file-query.dto';

/** Download por link assinado: a assinatura no link faz o papel do token. */
@ApiTags('attachments')
@Public()
@Controller('files')
export class FilesController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Get(':id')
  async file(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: SignedFileQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { attachment, stream } = await this.attachmentsService.openSigned(
      id,
      query.exp,
      query.sig,
    );
    fileHeaders(res, attachment);
    return new StreamableFile(stream);
  }
}
