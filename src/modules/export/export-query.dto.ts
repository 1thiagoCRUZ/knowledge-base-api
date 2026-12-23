import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { ToBoolean } from '../../common/transformers/to-boolean';

export class ExportQueryDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Inclui os arquivos anexados (o zip pode ficar grande)',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  attachments?: boolean;
}
