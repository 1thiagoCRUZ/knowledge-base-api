import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { IsNull, LessThan, Repository } from 'typeorm';
import { RefreshToken } from './refresh-token.entity';

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Duas abas renovando ao mesmo tempo apresentam o mesmo token quase junto.
 * Dentro desta janela, o segundo pedido só é recusado; depois dela, é tratado
 * como roubo e toda a sessão é encerrada.
 */
export const REUSE_GRACE_MS = 10_000;
/** Registros expirados ou revogados são apagados depois deste prazo. */
const KEEP_AFTER_END_MS = 30 * DAY_MS;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class RefreshTokensService {
  private readonly logger = new Logger(RefreshTokensService.name);
  private readonly ttlMs: number;

  constructor(
    @InjectRepository(RefreshToken)
    private readonly tokensRepository: Repository<RefreshToken>,
    config: ConfigService,
  ) {
    this.ttlMs = Number(config.get('REFRESH_TOKEN_TTL_DAYS', 30)) * DAY_MS;
  }

  /** Abre uma sessão nova (família nova) ou continua uma existente. */
  async issue(
    userId: number,
    userAgent: string | null,
    familyId: string = randomUUID(),
  ): Promise<IssuedRefreshToken> {
    const token = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + this.ttlMs);
    await this.tokensRepository.insert({
      userId,
      familyId,
      tokenHash: hashToken(token),
      expiresAt,
      userAgent: userAgent?.slice(0, 255) ?? null,
    });
    return { token, expiresAt };
  }

  /**
   * Troca um refresh token por outro da mesma sessão. O token antigo deixa de
   * valer; reapresentá-lo depois encerra a sessão inteira.
   */
  async rotate(
    token: string,
    userAgent: string | null,
  ): Promise<IssuedRefreshToken & { userId: number }> {
    const current = await this.tokensRepository.findOneBy({
      tokenHash: hashToken(token),
    });
    if (!current) {
      throw new UnauthorizedException('Refresh token inválido.');
    }

    if (current.revokedAt) {
      if (Date.now() - current.revokedAt.getTime() > REUSE_GRACE_MS) {
        await this.revokeFamily(current.familyId);
        this.logger.warn(
          `Refresh token reutilizado: sessão do usuário ${current.userId} encerrada.`,
        );
      }
      throw new UnauthorizedException('Refresh token inválido.');
    }
    if (current.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token expirado.');
    }

    // UPDATE condicional: se duas requisições disputarem o mesmo token, só uma vence.
    const claimed = await this.tokensRepository.update(
      { id: current.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    if (!claimed.affected) {
      throw new UnauthorizedException('Refresh token inválido.');
    }

    const next = await this.issue(current.userId, userAgent, current.familyId);
    return { ...next, userId: current.userId };
  }

  /** Encerra a sessão a que o token pertence. Não falha se o token for desconhecido. */
  async revokeByToken(token: string): Promise<void> {
    const current = await this.tokensRepository.findOneBy({
      tokenHash: hashToken(token),
    });
    if (current) {
      await this.revokeFamily(current.familyId);
    }
  }

  /** Encerra todas as sessões do usuário (logout geral, troca de senha). */
  async revokeAllForUser(userId: number): Promise<void> {
    await this.tokensRepository.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.tokensRepository.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purge(now: Date = new Date()): Promise<void> {
    const cutoff = new Date(now.getTime() - KEEP_AFTER_END_MS);
    await this.tokensRepository.delete({ expiresAt: LessThan(cutoff) });
    await this.tokensRepository.delete({ revokedAt: LessThan(cutoff) });
  }
}
