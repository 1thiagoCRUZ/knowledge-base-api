import { Module } from '@nestjs/common';
import { ArticlesModule } from '../articles/articles.module';
import { SlidesController } from './slides.controller';
import { SlidesService } from './slides.service';

@Module({
  imports: [ArticlesModule],
  controllers: [SlidesController],
  providers: [SlidesService],
})
export class SlidesModule {}
