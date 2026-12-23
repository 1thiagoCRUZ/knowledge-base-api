import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { BackupService } from './backup.service';
import { ExportController } from './export.controller';
import { ExportService } from './export.service';

@Module({
  imports: [AttachmentsModule],
  controllers: [ExportController],
  providers: [ExportService, BackupService],
})
export class ExportModule {}
