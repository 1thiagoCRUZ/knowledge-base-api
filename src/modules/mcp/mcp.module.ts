import { Module } from '@nestjs/common';
import { ArticlesModule } from '../articles/articles.module';
import { UsersModule } from '../users/users.module';
import { McpApiKeyGuard } from './mcp-api-key.guard';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';

@Module({
  imports: [ArticlesModule, UsersModule],
  controllers: [McpController],
  providers: [McpService, McpApiKeyGuard],
})
export class McpModule {}
