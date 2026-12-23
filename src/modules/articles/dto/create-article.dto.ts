import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { ARTICLE_STATUSES, type ArticleStatus } from '../article.entity';

export class CreateArticleDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional({
    description:
      'Gerado a partir do título se omitido (com sufixo se já existir)',
  })
  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug deve conter apenas letras minúsculas, números e hífens',
  })
  slug?: string;

  @ApiPropertyOptional({
    description: 'Conteúdo em Markdown. Use [[Título]] para ligar a outra nota',
  })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Opcional. No PATCH, `null` remove a categoria',
  })
  @IsOptional()
  @IsInt()
  categoryId?: number | null;

  @ApiPropertyOptional({ enum: ARTICLE_STATUSES, default: 'active' })
  @IsOptional()
  @IsIn(ARTICLE_STATUSES)
  status?: ArticleStatus;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean;

  @ApiPropertyOptional({
    description: 'Nome da série/curso a que a aula pertence',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  series?: string;

  @ApiPropertyOptional({ description: 'Ordem da aula na série' })
  @IsOptional()
  @IsInt()
  @Min(1)
  seriesPosition?: number;

  @ApiPropertyOptional({
    type: [String],
    description: 'Outros nomes da nota: [[apelido]] também leva até ela',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  aliases?: string[];

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  tagIds?: number[];
}
