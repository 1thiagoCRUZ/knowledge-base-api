import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArticlesModule } from '../../articles/articles.module';
import { CategoriesModule } from '../../categories/categories.module';
import { StudyPlansModule } from '../../study-plans/study-plans.module';
import { TagsModule } from '../../tags/tags.module';
import { UsersModule } from '../../users/users.module';
import { N8nDeliveriesController } from './n8n-deliveries.controller';
import { N8nController } from './n8n.controller';
import { N8nService } from './n8n.service';
import { N8nApiKeyGuard } from './n8n-api-key.guard';
import { WebhookDelivery } from './webhook-delivery.entity';
import { WebhookDeliveriesService } from './webhook-deliveries.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([WebhookDelivery]),
    ArticlesModule,
    CategoriesModule,
    TagsModule,
    UsersModule,
    StudyPlansModule,
  ],
  controllers: [N8nController, N8nDeliveriesController],
  providers: [N8nService, N8nApiKeyGuard, WebhookDeliveriesService],
})
export class N8nModule {}
