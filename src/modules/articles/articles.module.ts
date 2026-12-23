import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoriesModule } from '../categories/categories.module';
import { LinksModule } from '../links/links.module';
import { TagsModule } from '../tags/tags.module';
import { Article } from './article.entity';
import { ArticleVersion } from './article-version.entity';
import { ArticleVersionsService } from './article-versions.service';
import { ArticlesService } from './articles.service';
import { ArticlesController } from './articles.controller';
import { ImportService } from './import/import.service';
import { TrashPurgeService } from './trash-purge.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Article, ArticleVersion]),
    CategoriesModule,
    TagsModule,
    LinksModule,
  ],
  controllers: [ArticlesController],
  providers: [
    ArticlesService,
    ArticleVersionsService,
    ImportService,
    TrashPurgeService,
  ],
  exports: [ArticlesService],
})
export class ArticlesModule {}
