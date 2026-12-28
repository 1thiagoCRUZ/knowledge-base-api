import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ArticlesService } from '../articles/articles.service';
import { SLIDES_PROMPT } from './slides-prompt';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const DECK = /^\s*<!--\s*tema:/;
const RETRY_AFTER_MS = [3_000, 8_000];
const TIMEOUT_MS = 300_000;

function refusal(status: number) {
  if (status === 429)
    return 'Limite de uso do Gemini atingido. Tente mais tarde.';
  if (status >= 500)
    return 'O Gemini está sobrecarregado agora. Tente de novo em alguns minutos.';
  return `O Gemini recusou o pedido (${status}). Confira a chave e o modelo.`;
}

interface GeminiResponse {
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
}

/** Em que pé está a geração. A tela consulta até sair de `running`. */
export type SlidesJob =
  | { status: 'idle' }
  | {
      status: 'running';
      step: 'reading' | 'busy' | 'writing' | 'saving';
      /** Slide que a IA está escrevendo agora (0 antes de começar). */
      slide: number;
      startedAt: string;
    }
  | { status: 'done'; noteId: number }
  | { status: 'error'; message: string };

type Progress = (step: 'reading' | 'busy' | 'writing', slide?: number) => void;

/** Lê o streaming (SSE) do Gemini, avisando a cada slide novo. */
async function readStream(response: Response, progress: Progress) {
  let pending = '';
  let text = '';
  let finishReason: string | undefined;
  const decoder = new TextDecoder();
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const candidate = (JSON.parse(line.slice(5)) as GeminiResponse)
        .candidates?.[0];
      finishReason = candidate?.finishReason ?? finishReason;
      for (const part of candidate?.content?.parts ?? []) {
        if (!part.thought) text += part.text ?? '';
      }
      if (text) {
        progress('writing', (text.match(/^---\s*$/gm)?.length ?? 0) + 1);
      }
    }
  }
  return { text, finishReason };
}

/** Tira a cerca ``` que o modelo às vezes põe em volta de tudo. */
export function toDeck(answer: string): string {
  const text = answer
    .trim()
    .replace(/^```(?:markdown|md)?[ \t]*\n([\s\S]*)\n```$/, '$1')
    .trim();
  return DECK.test(text) ? text : `<!-- tema: ondas -->\n${text}`;
}

@Injectable()
export class SlidesService {
  private readonly logger = new Logger(SlidesService.name);
  /** Só em memória: reiniciar a API esquece o andamento, não as notas. */
  private readonly jobs = new Map<string, SlidesJob>();

  constructor(
    private readonly config: ConfigService,
    private readonly articles: ArticlesService,
  ) {}

  status(userId: number, articleId: number): SlidesJob {
    return this.jobs.get(`${userId}:${articleId}`) ?? { status: 'idle' };
  }

  /** Confere o pedido e deixa a geração rodando; a aula não muda. */
  async start(userId: number, articleId: number): Promise<SlidesJob> {
    const key = this.config.get<string>('GEMINI_API_KEY');
    if (!key) {
      throw new ServiceUnavailableException(
        'Geração de slides desativada: defina GEMINI_API_KEY no .env da API.',
      );
    }
    const lesson = await this.articles.findOne(userId, articleId);
    if (!lesson.content.trim()) {
      throw new BadRequestException('A nota está vazia.');
    }
    if (DECK.test(lesson.content)) {
      throw new BadRequestException('Esta nota já é uma apresentação.');
    }

    const id = `${userId}:${articleId}`;
    const current = this.status(userId, articleId);
    // Clicar de novo não gasta outra chamada nem cria nota repetida.
    if (current.status === 'running') return current;

    const startedAt = new Date().toISOString();
    const job: SlidesJob = {
      status: 'running',
      step: 'reading',
      slide: 0,
      startedAt,
    };
    this.jobs.set(id, job);
    void this.run(id, key, userId, lesson);
    return job;
  }

  private async run(
    id: string,
    key: string,
    userId: number,
    lesson: { title: string; content: string; categoryId: number | null },
  ) {
    const running = this.jobs.get(id) as Extract<
      SlidesJob,
      { status: 'running' }
    >;
    try {
      const answer = await this.ask(
        key,
        `# ${lesson.title}\n\n${lesson.content}`,
        (step, slide = 0) => this.jobs.set(id, { ...running, step, slide }),
      );
      this.jobs.set(id, { ...running, step: 'saving' });
      const note = await this.articles.capture(userId, {
        title: `Slides: ${lesson.title}`.slice(0, 200),
        content: toDeck(answer),
        categoryId: lesson.categoryId ?? undefined,
      });
      this.jobs.set(id, { status: 'done', noteId: note.id });
    } catch (error) {
      const expected = error instanceof HttpException;
      if (!expected) this.logger.error(`Falha nos slides: ${String(error)}`);
      this.jobs.set(id, {
        status: 'error',
        message: expected ? error.message : 'Não consegui gerar os slides.',
      });
    }
  }

  private async ask(
    key: string,
    lesson: string,
    progress: Progress,
  ): Promise<string> {
    const model =
      this.config.get<string>('GEMINI_MODEL') || 'gemini-flash-latest';
    const send = () =>
      fetch(`${API}/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        // A chave vai no header, nunca na URL: URL aparece em log.
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SLIDES_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: lesson }] }],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

    let result: Awaited<ReturnType<typeof readStream>>;
    try {
      let response = await send();
      // 503 é pico de demanda do modelo e costuma passar em segundos.
      for (const wait of RETRY_AFTER_MS) {
        if (response.status !== 503) break;
        progress('busy');
        await new Promise((resolve) => setTimeout(resolve, wait));
        progress('reading');
        response = await send();
      }
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 500);
        this.logger.warn(`Gemini respondeu ${response.status}: ${detail}`);
        throw new BadGatewayException(refusal(response.status));
      }
      result = await readStream(response, progress);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(`Gemini sem resposta: ${String(error)}`);
      throw new BadGatewayException('O Gemini não respondeu. Tente de novo.');
    }

    // Resposta cortada no meio viraria uma apresentação pela metade.
    if (result.finishReason !== 'STOP' || !result.text.trim()) {
      this.logger.warn(`Gemini sem texto: ${result.finishReason}`);
      throw new BadGatewayException(
        'O Gemini não terminou os slides. Tente de novo.',
      );
    }
    return result.text;
  }
}
