import {
  BadGatewayException,
  BadRequestException,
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
    content?: { parts?: { text?: string }[] };
  }[];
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

  constructor(
    private readonly config: ConfigService,
    private readonly articles: ArticlesService,
  ) {}

  /** Cria uma nota nova, na inbox, com os slides da aula. A aula não muda. */
  async generate(userId: number, articleId: number) {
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

    const answer = await this.ask(
      key,
      `# ${lesson.title}\n\n${lesson.content}`,
    );
    const note = await this.articles.capture(userId, {
      title: `Slides: ${lesson.title}`.slice(0, 200),
      content: toDeck(answer),
      categoryId: lesson.categoryId ?? undefined,
    });
    return { id: note.id, title: note.title };
  }

  private async ask(key: string, lesson: string): Promise<string> {
    const model =
      this.config.get<string>('GEMINI_MODEL') || 'gemini-flash-latest';
    const send = () =>
      fetch(`${API}/${model}:generateContent`, {
        method: 'POST',
        // A chave vai no header, nunca na URL: URL aparece em log.
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SLIDES_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: lesson }] }],
        }),
        signal: AbortSignal.timeout(120_000),
      });
    let response: Response;
    try {
      response = await send();
      // 503 é pico de demanda do modelo e costuma passar em segundos.
      for (const wait of RETRY_AFTER_MS) {
        if (response.status !== 503) break;
        await new Promise((resolve) => setTimeout(resolve, wait));
        response = await send();
      }
    } catch (error) {
      this.logger.warn(`Gemini sem resposta: ${String(error)}`);
      throw new BadGatewayException('O Gemini não respondeu. Tente de novo.');
    }

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      this.logger.warn(`Gemini respondeu ${response.status}: ${detail}`);
      throw new BadGatewayException(refusal(response.status));
    }

    const candidate = ((await response.json()) as GeminiResponse)
      .candidates?.[0];
    const text = candidate?.content?.parts?.map((p) => p.text ?? '').join('');
    // Resposta cortada no meio viraria uma apresentação pela metade.
    if (candidate?.finishReason !== 'STOP' || !text?.trim()) {
      this.logger.warn(`Gemini sem texto: ${candidate?.finishReason}`);
      throw new BadGatewayException(
        'O Gemini não terminou os slides. Tente de novo.',
      );
    }
    return text;
  }
}
