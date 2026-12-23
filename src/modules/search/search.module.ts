import { Module } from '@nestjs/common';
import { ArticlesModule } from '../articles/articles.module';
import { StudyPlansModule } from '../study-plans/study-plans.module';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [ArticlesModule, StudyPlansModule],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
