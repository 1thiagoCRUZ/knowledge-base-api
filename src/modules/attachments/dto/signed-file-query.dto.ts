import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SignedFileQueryDto {
  @Type(() => Number)
  @IsInt()
  exp: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sig: string;
}
