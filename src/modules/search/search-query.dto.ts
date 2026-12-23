import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, Max, Min, MinLength } from 'class-validator';

export class SearchQueryDto {
  @ApiPropertyOptional({
    description:
      'Texto da busca. Aceita sintaxe web: "frase exata", -excluir, OR',
  })
  @IsString()
  @MinLength(2)
  q: string;

  @ApiPropertyOptional({ default: 10, description: 'Máximo por grupo' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;
}
