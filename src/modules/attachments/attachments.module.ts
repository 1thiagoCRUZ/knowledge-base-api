import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArticlesModule } from '../articles/articles.module';
import { Attachment } from './attachment.entity';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { DiskFileStorage, FileStorage } from './file-storage';
import { FilesController } from './files.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Attachment]), ArticlesModule],
  controllers: [AttachmentsController, FilesController],
  providers: [
    AttachmentsService,
    { provide: FileStorage, useClass: DiskFileStorage },
  ],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}
