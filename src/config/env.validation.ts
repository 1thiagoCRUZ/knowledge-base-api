import { plainToInstance } from 'class-transformer';
import {
  IsBooleanString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

class EnvironmentVariables {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT?: number;

  @IsString()
  @IsNotEmpty()
  DB_HOST: string;

  @IsInt()
  DB_PORT: number;

  @IsString()
  @IsNotEmpty()
  DB_USER: string;

  @IsString()
  DB_PASSWORD: string;

  @IsString()
  @IsNotEmpty()
  DB_NAME: string;

  @IsOptional()
  @IsBooleanString()
  DB_SSL?: string;

  @IsOptional()
  @IsBooleanString()
  DB_SSL_REJECT_UNAUTHORIZED?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  DB_POOL_MAX?: number;

  /** Número de proxies na frente da API (ou "true"). Necessário para o rate limit ver o IP real. */
  @IsOptional()
  @Matches(/^(\d+|true)$/, {
    message: 'TRUST_PROXY deve ser um número (de proxies) ou "true"',
  })
  TRUST_PROXY?: string;

  /** "false" esconde a documentação em /api. */
  @IsOptional()
  @IsBooleanString()
  SWAGGER_ENABLED?: string;

  @IsString()
  @MinLength(32, { message: 'JWT_SECRET deve ter pelo menos 32 caracteres' })
  JWT_SECRET: string;

  @IsOptional()
  @Matches(/^\d+(s|m|h|d|w|y)$/, {
    message: 'JWT_EXPIRES_IN deve ter unidade, ex.: 15m, 12h ou 7d',
  })
  JWT_EXPIRES_IN?: string;

  /** Validade do refresh token, em dias. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  REFRESH_TOKEN_TTL_DAYS?: number;

  @IsOptional()
  @IsString()
  CORS_ORIGIN?: string;

  /** Pasta dos anexos enviados. Em produção, use um volume persistente. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  UPLOADS_DIR?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  MAX_UPLOAD_MB?: number;

  /** Pasta dos backups diários. Vazio = backup agendado desativado. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  BACKUP_DIR?: string;

  /** Quantos backups manter por usuário. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  BACKUP_KEEP?: number;

  /** Chave que o n8n envia no header X-API-Key. Sem ela, o webhook fica desativado. */
  @IsOptional()
  @MinLength(32, { message: 'N8N_API_KEY deve ter pelo menos 32 caracteres' })
  N8N_API_KEY?: string;

  /** Webhook do n8n avisado quando um assunto novo espera roteiro. Vazio = sem aviso. */
  @IsOptional()
  @IsUrl(
    {
      require_tld: false,
      require_protocol: true,
      protocols: ['http', 'https'],
    },
    { message: 'N8N_WEBHOOK_URL deve ser um endereço http(s)' },
  )
  N8N_WEBHOOK_URL?: string;

  /** Chave do cliente MCP (header X-API-Key). Sem ela, o /mcp fica desativado. */
  @IsOptional()
  @MinLength(32, { message: 'MCP_API_KEY deve ter pelo menos 32 caracteres' })
  MCP_API_KEY?: string;

  /** Chave do Gemini, para gerar slides. Sem ela, a geração fica desativada. */
  @IsOptional()
  @IsString()
  GEMINI_API_KEY?: string;

  @IsOptional()
  @IsString()
  GEMINI_MODEL?: string;

  /** Modelo do Whisper para transcrever áudio e pasta onde ele é guardado. */
  @IsOptional()
  @IsString()
  WHISPER_MODEL?: string;

  @IsOptional()
  @IsString()
  MODELS_DIR?: string;
}

export function validateEnv(config: Record<string, unknown>) {
  // `VARIAVEL=` no .env (como no .env.example) conta como não definida.
  const defined = Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== ''),
  );
  const validated = plainToInstance(EnvironmentVariables, defined, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    const messages = errors
      .flatMap((error) => Object.values(error.constraints ?? {}))
      .join('\n  - ');
    throw new Error(`Variáveis de ambiente inválidas:\n  - ${messages}`);
  }
  return validated;
}
