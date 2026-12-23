import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { ARTICLE_STATUSES, type ArticleStatus } from '../article.entity';

export class ImportOptionsDto {
  @ApiPropertyOptional({
    enum: ARTICLE_STATUSES,
    default: 'active',
    description: 'Status das notas importadas',
  })
  @IsOptional()
  @IsIn(ARTICLE_STATUSES)
  status?: ArticleStatus;
}
