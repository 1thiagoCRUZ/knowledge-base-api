import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArticlesModule } from '../articles/articles.module';
import { PomodoroModule } from '../pomodoro/pomodoro.module';
import { FlashcardReview } from './flashcard-review.entity';
import { Flashcard } from './flashcard.entity';
import { FlashcardsController } from './flashcards.controller';
import { FlashcardsService } from './flashcards.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Flashcard, FlashcardReview]),
    ArticlesModule,
    PomodoroModule,
  ],
  controllers: [FlashcardsController],
  providers: [FlashcardsService],
  exports: [FlashcardsService],
})
export class FlashcardsModule {}
