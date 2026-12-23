import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { parseDurationSeconds } from '../../common/utils/duration';
import { RefreshTokensService } from '../sessions/refresh-tokens.service';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './jwt.strategy';

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  /** Validade do access token, em segundos. */
  expires_in: number;
}

/** Hash de uma senha qualquer, para gastar o mesmo tempo quando o e-mail não existe. */
const DUMMY_HASH = bcrypt.hash('senha-que-ninguem-usa', 12);

@Injectable()
export class AuthService {
  private readonly expiresInSeconds: number;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly refreshTokens: RefreshTokensService,
    config: ConfigService,
  ) {
    this.expiresInSeconds = parseDurationSeconds(
      config.get<string>('JWT_EXPIRES_IN', '15m'),
    );
  }

  async login(
    { email, password }: LoginDto,
    userAgent: string | null = null,
  ): Promise<TokenPair> {
    const user = await this.usersService.findByEmailWithPassword(email);
    // Compara mesmo sem usuário, para o tempo de resposta não revelar se o e-mail existe.
    const isValid = await bcrypt.compare(
      password,
      user?.password ?? (await DUMMY_HASH),
    );
    if (!user || !isValid) {
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    const refresh = await this.refreshTokens.issue(user.id, userAgent);
    return this.pair(user, refresh.token);
  }

  /** Renova o par de tokens. O refresh token antigo deixa de valer. */
  async refresh(
    refreshToken: string,
    userAgent: string | null = null,
  ): Promise<TokenPair> {
    const next = await this.refreshTokens.rotate(refreshToken, userAgent);
    const user = await this.usersService.findById(next.userId);
    return this.pair(user, next.token);
  }

  /** Encerra a sessão do refresh token informado. */
  logout(refreshToken: string): Promise<void> {
    return this.refreshTokens.revokeByToken(refreshToken);
  }

  /** Encerra todas as sessões do usuário. */
  logoutAll(userId: number): Promise<void> {
    return this.refreshTokens.revokeAllForUser(userId);
  }

  private async pair(user: User, refreshToken: string): Promise<TokenPair> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: this.expiresInSeconds,
    };
  }
}
