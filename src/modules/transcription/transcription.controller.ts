import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Transcriber } from './transcriber';
import { decodeWav } from './wav';

/** Cerca de 13 minutos de WAV mono a 16 kHz. */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

@ApiTags('transcriptions')
@ApiBearerAuth()
@Controller('transcriptions')
export class TranscriptionController {
  constructor(private readonly transcriber: Transcriber) {}

  /** Transcreve um áudio (campo multipart `audio`). Não guarda o arquivo. */
  @Post()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
    }),
  )
  async transcribe(@UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Envie o áudio no campo "audio".');
    return {
      text: await this.transcriber.transcribe(decodeWav(file.buffer)),
    };
  }
}
