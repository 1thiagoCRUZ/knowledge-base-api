import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ToBoolean } from '../../../common/transformers/to-boolean';

export class GraphQueryDto {
  @ApiPropertyOptional({
    description: 'ID de uma nota: devolve só a vizinhança dela (grafo local)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  center?: number;

  @ApiPropertyOptional({
    default: 2,
    minimum: 1,
    maximum: 5,
    description: 'Quantos saltos a partir de `center`',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  depth: number = 2;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Inclui nós "fantasma" para links cujo alvo ainda não existe',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  includeUnresolved?: boolean;
}
