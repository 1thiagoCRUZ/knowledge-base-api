import { Module } from '@nestjs/common';
import { ArticlesModule } from '../articles/articles.module';
import { PomodoroModule } from '../pomodoro/pomodoro.module';
import { DailyController } from './daily.controller';

@Module({
  imports: [ArticlesModule, PomodoroModule],
  controllers: [DailyController],
})
export class DailyModule {}
