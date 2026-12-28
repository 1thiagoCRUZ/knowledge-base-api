import { Module } from '@nestjs/common';
import { Transcriber } from './transcriber';
import { TranscriptionController } from './transcription.controller';

@Module({
  controllers: [TranscriptionController],
  providers: [Transcriber],
})
export class TranscriptionModule {}
