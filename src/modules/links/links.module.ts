import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Article } from '../articles/article.entity';
import { GraphController } from './graph.controller';
import { LinksService } from './links.service';
import { NoteLink } from './note-link.entity';

@Module({
  imports: [TypeOrmModule.forFeature([NoteLink, Article])],
  controllers: [GraphController],
  providers: [LinksService],
  exports: [LinksService],
})
export class LinksModule {}
