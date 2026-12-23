import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp, setupSwagger } from './app.setup';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const isProduction = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Em produção, uma linha de JSON por log, para o agregador (Loki, Datadog...) indexar.
    logger: new ConsoleLogger({ json: isProduction, colors: !isProduction }),
  });
  const config = app.get(ConfigService);

  configureApp(app, config);
  if (config.get('SWAGGER_ENABLED', 'true') !== 'false') {
    setupSwagger(app);
  }
  // Ao receber SIGTERM (deploy, docker stop), termina as requisições em andamento e fecha o banco.
  app.enableShutdownHooks();

  const port = config.get<number>('PORT') ?? 3000;
  await app.listen(port);
  logger.log(`Application is running on port ${port}`);
}
void bootstrap();
