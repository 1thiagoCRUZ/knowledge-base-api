import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ToBoolean } from '../../../common/transformers/to-boolean';
import {
  ARTICLE_SOURCES,
  ARTICLE_STATUSES,
  type ArticleSource,
  type ArticleStatus,
} from '../article.entity';

export class ListArticlesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description:
      'Busca full-text em título e conteúdo. Aceita sintaxe web: "frase exata", -excluir, OR',
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  categoryId?: number;

  @ApiPropertyOptional({ description: 'Slug da tag' })
  @IsOptional()
  @IsString()
  tag?: string;

  @ApiPropertyOptional({ enum: ARTICLE_SOURCES })
  @IsOptional()
  @IsIn(ARTICLE_SOURCES)
  source?: ArticleSource;

  @ApiPropertyOptional({
    description: 'Filtra por série; ordena pela posição da aula',
  })
  @IsOptional()
  @IsString()
  series?: string;

  @ApiPropertyOptional({
    enum: ARTICLE_STATUSES,
    description: 'Sem este filtro, as arquivadas ficam de fora',
  })
  @IsOptional()
  @IsIn(ARTICLE_STATUSES)
  status?: ArticleStatus;

  @ApiPropertyOptional({ description: 'Só as fixadas (ou só as não fixadas)' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  pinned?: boolean;

  @ApiPropertyOptional({ description: 'Só as favoritas (ou só as demais)' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  favorite?: boolean;
}
