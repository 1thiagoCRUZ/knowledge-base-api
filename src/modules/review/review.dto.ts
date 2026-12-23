import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import { NOTE_RATINGS, type NoteRating } from './note-review';

export class NotePlanDto {
  @ApiProperty({
    description: 'true entra na rotação de revisão; false sai dela',
  })
  @IsBoolean()
  enabled: boolean;
}

export class NoteDoneDto {
  @ApiProperty({
    enum: NOTE_RATINGS,
    description: 'again = esqueci · good = lembrei · easy = muito fácil',
  })
  @IsIn(NOTE_RATINGS)
  rating: NoteRating;
}
