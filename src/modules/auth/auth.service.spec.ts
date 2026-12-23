import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { RefreshTokensService } from '../sessions/refresh-tokens.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let users: { findByEmailWithPassword: jest.Mock; findById: jest.Mock };
  let jwt: { signAsync: jest.Mock };
  let tokens: {
    issue: jest.Mock;
    rotate: jest.Mock;
    revokeByToken: jest.Mock;
    revokeAllForUser: jest.Mock;
  };
  let hash: string;

  beforeAll(async () => {
    hash = await bcrypt.hash('segredo123', 4);
  });

  beforeEach(() => {
    users = {
      findByEmailWithPassword: jest.fn(),
      findById: jest
        .fn()
        .mockResolvedValue({ id: 7, email: 'a@a.com', name: 'A' }),
    };
    jwt = { signAsync: jest.fn().mockResolvedValue('jwt-token') };
    tokens = {
      issue: jest.fn().mockResolvedValue({ token: 'refresh-1' }),
      rotate: jest.fn().mockResolvedValue({ token: 'refresh-2', userId: 7 }),
      revokeByToken: jest.fn(),
      revokeAllForUser: jest.fn(),
    };
    service = new AuthService(
      users as unknown as UsersService,
      jwt as unknown as JwtService,
      tokens as unknown as RefreshTokensService,
      {
        get: (_k: string, fallback: string) => fallback,
      } as unknown as ConfigService,
    );
  });

  it('login devolve access e refresh token, e a validade em segundos', async () => {
    users.findByEmailWithPassword.mockResolvedValue({
      id: 7,
      email: 'a@a.com',
      name: 'A',
      password: hash,
    });
    await expect(
      service.login({ email: 'a@a.com', password: 'segredo123' }, 'jest'),
    ).resolves.toEqual({
      access_token: 'jwt-token',
      refresh_token: 'refresh-1',
      token_type: 'Bearer',
      expires_in: 900,
    });
    expect(tokens.issue).toHaveBeenCalledWith(7, 'jest');
  });

  it('senha errada e e-mail inexistente dão a mesma resposta', async () => {
    users.findByEmailWithPassword.mockResolvedValue({ id: 7, password: hash });
    const wrongPassword = service.login({
      email: 'a@a.com',
      password: 'errada',
    });
    users.findByEmailWithPassword.mockResolvedValue(null);
    const noUser = service.login({ email: 'x@x.com', password: 'qualquer' });

    await expect(wrongPassword).rejects.toThrow('E-mail ou senha inválidos.');
    await expect(noUser).rejects.toThrow('E-mail ou senha inválidos.');
    await expect(noUser).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('refresh troca o token e assina um access token novo', async () => {
    const pair = await service.refresh('refresh-1', 'jest');
    expect(tokens.rotate).toHaveBeenCalledWith('refresh-1', 'jest');
    expect(pair.refresh_token).toBe('refresh-2');
    expect(pair.access_token).toBe('jwt-token');
  });

  it('logout e logout geral delegam à revogação', async () => {
    await service.logout('refresh-1');
    await service.logoutAll(7);
    expect(tokens.revokeByToken).toHaveBeenCalledWith('refresh-1');
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith(7);
  });
});
