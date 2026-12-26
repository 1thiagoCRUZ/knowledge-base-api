import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class N8nRoadmapTopicDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  module?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  estimatedMinutes?: number;

  /** O que a aula deste tópico precisa cobrir. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class N8nRoadmapDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => N8nRoadmapTopicDto)
  topics: N8nRoadmapTopicDto[];
}
