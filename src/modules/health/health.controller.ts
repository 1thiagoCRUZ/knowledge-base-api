import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  /** Liveness: o processo está de pé. Não toca no banco (use para o healthcheck do container). */
  @Public()
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /**
   * Readiness: o banco responde. `migrationsPending` avisa se falta rodar
   * `npm run migration:run` (status `degraded`). Responde 503 se o banco cair.
   */
  @Public()
  @Get()
  async check() {
    const startedAt = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        db: { ok: false },
      });
    }
    const latencyMs = Date.now() - startedAt;
    const migrationsPending = await this.dataSource.showMigrations();
    return {
      status: migrationsPending ? 'degraded' : 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      db: { ok: true, latencyMs },
      migrationsPending,
    };
  }
}
