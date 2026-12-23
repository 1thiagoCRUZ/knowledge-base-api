import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RefreshDto {
  @ApiProperty({
    description: 'Valor recebido no login ou na renovação anterior',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  refresh_token: string;
}
