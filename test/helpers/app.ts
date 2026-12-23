import { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { User } from '../../src/modules/users/user.entity';

export async function createApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app, app.get(ConfigService));
  await app.init();
  return app;
}

export interface TestUser {
  id: number;
  email: string;
  password: string;
  token: string;
}

/** Cria um usuário com e-mail único e devolve um access token (sem passar pelo login, que tem rate limit). */
export async function createUser(
  app: NestExpressApplication,
  label = 'user',
): Promise<TestUser> {
  const email = `${label}-${randomBytes(6).toString('hex')}@e2e.test`;
  const password = 'senha-e2e-123';
  const repo = app.get(DataSource).getRepository(User);
  const user = await repo.save(
    repo.create({
      name: label,
      email,
      password: await bcrypt.hash(password, 4),
    }),
  );
  return { id: user.id, email, password, token: tokenFor(app, user) };
}

export function tokenFor(
  app: NestExpressApplication,
  user: { id: number; email: string; name?: string },
): string {
  return app
    .get(JwtService)
    .sign({ sub: user.id, email: user.email, name: user.name ?? 'e2e' });
}

/** O dono da base é o usuário de menor id; é nele que o webhook do n8n grava. */
export async function ownerOf(app: NestExpressApplication): Promise<TestUser> {
  const repo = app.get(DataSource).getRepository(User);
  const owner = await repo.findOneOrFail({ where: {}, order: { id: 'ASC' } });
  return {
    id: owner.id,
    email: owner.email,
    password: '',
    token: tokenFor(app, owner),
  };
}

export const auth = (user: TestUser) => ({
  Authorization: `Bearer ${user.token}`,
});
