import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ToBoolean } from '../../../common/transformers/to-boolean';
import { FLASHCARD_STATES, type FlashcardState } from '../flashcard.entity';
import { GRADES, type Grade } from '../sm2';

const CARD_TEXT_MAX = 5000;

export class CardTextDto {
  @ApiProperty({ description: 'Pergunta (aceita Markdown)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(CARD_TEXT_MAX)
  front: string;

  @ApiProperty({ description: 'Resposta (aceita Markdown)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(CARD_TEXT_MAX)
  back: string;
}

export class CreateFlashcardDto extends CardTextDto {
  @ApiPropertyOptional({ description: 'Nota de onde o cartão veio' })
  @IsOptional()
  @IsInt()
  articleId?: number;
}

export class BulkCreateFlashcardsDto {
  @ApiPropertyOptional({ description: 'Nota de origem de todos os cartões' })
  @IsOptional()
  @IsInt()
  articleId?: number;

  @ApiProperty({ type: [CardTextDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CardTextDto)
  cards: CardTextDto[];
}

export class UpdateFlashcardDto extends PartialType(CardTextDto) {
  @ApiPropertyOptional({
    nullable: true,
    description: '`null` desvincula da nota',
  })
  @IsOptional()
  @IsInt()
  articleId?: number | null;

  @ApiPropertyOptional({ description: 'Pausa o cartão: ele sai da fila' })
  @IsOptional()
  @IsBoolean()
  suspended?: boolean;
}

export class ListFlashcardsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  articleId?: number;

  @ApiPropertyOptional({ enum: FLASHCARD_STATES })
  @IsOptional()
  @IsIn(FLASHCARD_STATES)
  state?: FlashcardState;

  @ApiPropertyOptional()
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  suspended?: boolean;

  @ApiPropertyOptional({
    description: 'Só os que já venceram (voltam hoje ou antes)',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  due?: boolean;

  @ApiPropertyOptional({ description: 'Procura na pergunta e na resposta' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  search?: string;
}

export class QueueQueryDto {
  @ApiPropertyOptional({
    default: 50,
    description: 'Máximo de cartões na fila',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;

  @ApiPropertyOptional({
    default: 10,
    description: 'Quantos cartões novos por dia (os já vistos hoje descontam)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(200)
  newLimit: number = 10;
}

export class ReviewFlashcardDto {
  @ApiProperty({
    enum: GRADES,
    description: 'again = errei · hard · good · easy',
  })
  @IsIn(GRADES)
  grade: Grade;
}

export class FlashcardStatsQueryDto {
  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 365 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days: number = 30;
}
