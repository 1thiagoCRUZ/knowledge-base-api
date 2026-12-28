import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { join } from 'node:path';

type Recognize = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{ text: string }>;

/**
 * Whisper rodando dentro da própria API: o áudio não sai da máquina. O modelo é
 * baixado do Hugging Face no primeiro uso e fica em MODELS_DIR.
 */
@Injectable()
export class Transcriber {
  private readonly logger = new Logger(Transcriber.name);
  private model?: Promise<Recognize>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly config: ConfigService) {}

  /** Uma transcrição por vez: duas em paralelo só disputariam o processador. */
  transcribe(audio: Float32Array): Promise<string> {
    const next = this.queue.then(() => this.run(audio));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async run(audio: Float32Array): Promise<string> {
    const recognize = await this.load();
    const { text } = await recognize(audio, {
      language: 'portuguese',
      task: 'transcribe',
      // O Whisper lê 30 s por vez; o resto é costurado com sobreposição.
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    return text.trim();
  }

  private load(): Promise<Recognize> {
    this.model ??= this.create().catch((error: unknown) => {
      // Sem isto, uma falha de rede no download valeria até reiniciar.
      this.model = undefined;
      this.logger.error(`Falha ao carregar o Whisper: ${String(error)}`);
      throw new ServiceUnavailableException(
        'Não consegui carregar o modelo de transcrição. Veja o log da API.',
      );
    });
    return this.model;
  }

  private async create(): Promise<Recognize> {
    // Importado só no primeiro uso: a biblioteca é pesada.
    const { env, pipeline } = await import('@huggingface/transformers');
    env.cacheDir =
      this.config.get<string>('MODELS_DIR') || join(process.cwd(), 'models');
    const name =
      this.config.get<string>('WHISPER_MODEL') || 'Xenova/whisper-small';
    this.logger.log(`Carregando ${name} (na primeira vez, baixa o modelo)`);
    const recognize = await pipeline('automatic-speech-recognition', name, {
      dtype: 'q8',
    });
    return recognize as unknown as Recognize;
  }
}
