/* eslint-disable @typescript-eslint/no-unsafe-assignment -- matchers aninhados do Jest retornam any */
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { RefreshToken } from './refresh-token.entity';
import {
  hashToken,
  REUSE_GRACE_MS,
  RefreshTokensService,
} from './refresh-tokens.service';

describe('RefreshTokensService', () => {
  let service: RefreshTokensService;
  let repo: {
    insert: jest.Mock;
    findOneBy: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };

  const stored = (over: Partial<RefreshToken> = {}): RefreshToken =>
    ({
      id: 1,
      userId: 7,
      familyId: 'fam-1',
      tokenHash: 'h',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      ...over,
    }) as RefreshToken;

  beforeEach(() => {
    repo = {
      insert: jest.fn(),
      findOneBy: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      delete: jest.fn(),
    };
    service = new RefreshTokensService(
      repo as unknown as Repository<RefreshToken>,
      {
        get: (_key: string, fallback: number) => fallback,
      } as unknown as ConfigService,
    );
  });

  it('guarda só o hash do token, nunca o token', async () => {
    const issued = await service.issue(7, 'jest');
    const row = (repo.insert.mock.calls as unknown[][])[0][0] as {
      tokenHash: string;
      familyId: string;
    };
    expect(row.tokenHash).toBe(hashToken(issued.token));
    expect(JSON.stringify(row)).not.toContain(issued.token);
    expect(issued.token.length).toBeGreaterThan(40);
    expect(row.familyId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rotate revoga o antigo e emite outro na mesma família', async () => {
    repo.findOneBy.mockResolvedValue(stored());
    const next = await service.rotate('qualquer', null);
    expect(repo.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1 }),
      expect.objectContaining({ revokedAt: expect.any(Date) }),
    );
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 7, familyId: 'fam-1' }),
    );
    expect(next.userId).toBe(7);
  });

  it('token desconhecido ou expirado é recusado', async () => {
    repo.findOneBy.mockResolvedValue(null);
    await expect(service.rotate('x', null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    repo.findOneBy.mockResolvedValue(
      stored({ expiresAt: new Date(Date.now() - 1) }),
    );
    await expect(service.rotate('x', null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it('reutilizar token já trocado encerra a sessão inteira', async () => {
    repo.findOneBy.mockResolvedValue(
      stored({ revokedAt: new Date(Date.now() - REUSE_GRACE_MS - 1000) }),
    );
    await expect(service.rotate('x', null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(repo.update).toHaveBeenCalledWith(
      expect.objectContaining({ familyId: 'fam-1' }),
      expect.objectContaining({ revokedAt: expect.any(Date) }),
    );
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it('reuso logo após a troca (duas abas) só recusa, sem derrubar a sessão', async () => {
    repo.findOneBy.mockResolvedValue(
      stored({ revokedAt: new Date(Date.now() - 1000) }),
    );
    await expect(service.rotate('x', null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('perder a disputa pelo mesmo token não emite outro', async () => {
    repo.findOneBy.mockResolvedValue(stored());
    repo.update.mockResolvedValue({ affected: 0 });
    await expect(service.rotate('x', null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it('logout com token desconhecido não falha', async () => {
    repo.findOneBy.mockResolvedValue(null);
    await expect(service.revokeByToken('x')).resolves.toBeUndefined();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('logout geral revoga só os ativos do usuário', async () => {
    await service.revokeAllForUser(7);
    expect(repo.update).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 7 }),
      expect.objectContaining({ revokedAt: expect.any(Date) }),
    );
  });
});
