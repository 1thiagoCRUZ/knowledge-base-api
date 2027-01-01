import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const TIMEOUT_MS = 5000;

/**
 * Avisa o n8n de que há um assunto esperando roteiro, para ele não esperar o
 * próximo horário agendado. É só um atalho: se o aviso falhar, o agendamento
 * do n8n pega o plano depois.
 */
@Injectable()
export class RoadmapNotifier {
  private readonly logger = new Logger(RoadmapNotifier.name);

  constructor(private readonly config: ConfigService) {}

  /** Não espera a resposta: criar o plano não pode depender do n8n. */
  roadmapPending(planId: number): void {
    const url = this.config.get<string>('N8N_WEBHOOK_URL');
    if (url) {
      void this.send(url, planId);
    }
  }

  private async send(url: string, planId: number): Promise<void> {
    const key = this.config.get<string>('N8N_API_KEY');
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // A mesma credencial que o n8n já usa para chamar a API.
          ...(key ? { 'X-API-Key': key } : {}),
        },
        body: JSON.stringify({ event: 'roadmap.pending', planId }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        this.logger.warn(`O n8n respondeu ${response.status} ao aviso.`);
      }
    } catch (error) {
      this.logger.warn(
        `Não consegui avisar o n8n: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
