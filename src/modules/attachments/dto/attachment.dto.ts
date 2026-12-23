import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class UploadAttachmentDto {
  @ApiPropertyOptional({ description: 'Nota em que o arquivo será usado' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  articleId?: number;
}

export class ListAttachmentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  articleId?: number;
}

export const MAX_URL_TTL_SECONDS = 3600;

export class CreateAttachmentUrlDto {
  @ApiPropertyOptional({
    default: 300,
    minimum: 10,
    maximum: MAX_URL_TTL_SECONDS,
    description: 'Quanto tempo o link funciona, em segundos',
  })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(MAX_URL_TTL_SECONDS)
  ttlSeconds: number = 300;
}
