import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { accessLog, requestId } from './common/middleware/request-context';

/**
 * Configuração comum a `main.ts` e aos testes e2e, para os testes exercitarem
 * exatamente o que roda em produção (validação, limites, CORS, cabeçalhos).
 */
export function configureApp(
  app: NestExpressApplication,
  config: ConfigService,
): void {
  // Atrás de um proxy (nginx, Render, Fly...) o IP real vem de X-Forwarded-For;
  // sem isto o rate limit enxergaria só o IP do proxy.
  const trustProxy = config.get<string>('TRUST_PROXY');
  if (trustProxy) {
    app.set(
      'trust proxy',
      /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy === 'true',
    );
  }

  app.use(requestId);
  app.use(accessLog(process.env.NODE_ENV === 'production'));
  app.use(helmet());
  // Aulas em Markdown podem passar do limite padrão de 100kb.
  app.useBodyParser('json', { limit: '2mb' });

  const corsOrigin = config.get<string>('CORS_ORIGIN');
  app.enableCors({
    origin: corsOrigin ? corsOrigin.split(',').map((o) => o.trim()) : false,
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}

export function setupSwagger(app: INestApplication): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Base de Conhecimento API')
    .setDescription('API da minha base de conhecimento')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    'api',
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
  );
}
