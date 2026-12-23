import { Module } from '@nestjs/common';
import { PomodoroModule } from '../pomodoro/pomodoro.module';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';

@Module({
  imports: [PomodoroModule],
  controllers: [StatsController],
  providers: [StatsService],
})
export class StatsModule {}
