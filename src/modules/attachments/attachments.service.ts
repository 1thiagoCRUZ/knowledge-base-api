import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { Paginated, paginate } from '../../common/dto/pagination.dto';
import { ArticlesService } from '../articles/articles.service';
import { Attachment } from './attachment.entity';
import { ListAttachmentsQueryDto } from './dto/attachment.dto';
import { detectFile, safeFileName } from './file-type';
import { FileStorage } from './file-storage';
import { signAttachmentUrl, verifyAttachmentUrl } from './signed-url';

export interface UploadedFileInput {
  originalname: string;
  buffer: Buffer;
}

/** Anexo com o trecho Markdown pronto para colar na nota. */
export type AttachmentView = Attachment & { markdown: string };

/** Todas as operações são restritas aos arquivos do próprio usuário (404 para os de outros). */
@Injectable()
export class AttachmentsService {
  private readonly secret: string;

  constructor(
    @InjectRepository(Attachment)
    private readonly attachmentsRepository: Repository<Attachment>,
    private readonly storage: FileStorage,
    private readonly articlesService: ArticlesService,
    config: ConfigService,
  ) {
    this.secret = config.getOrThrow<string>('JWT_SECRET');
  }

  async upload(
    userId: number,
    file: UploadedFileInput | undefined,
    articleId?: number,
  ): Promise<AttachmentView> {
    if (!file) {
      throw new BadRequestException('Envie o arquivo no campo "file".');
    }
    if (articleId !== undefined) {
      await this.articlesService.assertOwned(userId, articleId);
    }
    const detected = detectFile(file.buffer, file.originalname);
    if (!detected) {
      throw new UnsupportedMediaTypeException(
        'Tipo de arquivo não permitido. Aceitos: PNG, JPEG, GIF, WebP, PDF, TXT, MD e CSV.',
      );
    }

    const storageKey = `${userId}/${randomUUID()}${detected.ext}`;
    await this.storage.save(storageKey, file.buffer);
    try {
      const saved = await this.attachmentsRepository.save(
        this.attachmentsRepository.create({
          userId,
          articleId: articleId ?? null,
          originalName: safeFileName(file.originalname),
          mimeType: detected.mime,
          sizeBytes: file.buffer.length,
          sha256: createHash('sha256').update(file.buffer).digest('hex'),
          storageKey,
        }),
      );
      return this.view(saved);
    } catch (error) {
      // Sem registro no banco o arquivo ficaria órfão no disco.
      await this.storage.remove(storageKey);
      throw error;
    }
  }

  async findAll(
    userId: number,
    query: ListAttachmentsQueryDto,
  ): Promise<Paginated<AttachmentView>> {
    const [data, total] = await this.attachmentsRepository.findAndCount({
      where: {
        userId,
        ...(query.articleId !== undefined && { articleId: query.articleId }),
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return paginate(
      data.map((row) => this.view(row)),
      total,
      query,
    );
  }

  async findOne(userId: number, id: number): Promise<AttachmentView> {
    return this.view(await this.findOwned(userId, id));
  }

  /** Abre o arquivo de um anexo do usuário. */
  async open(userId: number, id: number) {
    const attachment = await this.findOwned(userId, id);
    return { attachment, stream: this.storage.read(attachment.storageKey) };
  }

  /** Link temporário que funciona em `<img src>` e `<a href>`, onde não dá para mandar o cabeçalho Authorization. */
  async createUrl(userId: number, id: number, ttlSeconds: number) {
    await this.findOwned(userId, id);
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
    const signature = signAttachmentUrl(this.secret, id, expires);
    return {
      url: `/files/${id}?exp=${expires}&sig=${signature}`,
      expiresAt: new Date(expires * 1000).toISOString(),
    };
  }

  /** Abre o arquivo a partir de um link assinado (a assinatura é a prova de autorização). */
  async openSigned(id: number, expires: number, signature: string) {
    if (!verifyAttachmentUrl(this.secret, id, expires, signature)) {
      throw new UnauthorizedException('Link inválido ou expirado.');
    }
    const attachment = await this.attachmentsRepository.findOneBy({ id });
    if (!attachment) {
      throw new NotFoundException('Arquivo não encontrado.');
    }
    return { attachment, stream: this.storage.read(attachment.storageKey) };
  }

  async remove(userId: number, id: number): Promise<void> {
    const attachment = await this.findOwned(userId, id);
    await this.attachmentsRepository.delete({ id, userId });
    await this.storage.remove(attachment.storageKey);
  }

  /** Conteúdo de um arquivo do usuário em memória (usado pelo export). */
  async readAll(
    userId: number,
  ): Promise<{ attachment: Attachment; data: Buffer }[]> {
    const rows = await this.attachmentsRepository.find({
      where: { userId },
      order: { id: 'ASC' },
    });
    const result: { attachment: Attachment; data: Buffer }[] = [];
    for (const attachment of rows) {
      const chunks: Buffer[] = [];
      try {
        for await (const chunk of this.storage.read(attachment.storageKey)) {
          chunks.push(chunk as Buffer);
        }
        result.push({ attachment, data: Buffer.concat(chunks) });
      } catch {
        // Arquivo sumiu do disco: o export segue sem ele.
      }
    }
    return result;
  }

  private async findOwned(userId: number, id: number): Promise<Attachment> {
    const attachment = await this.attachmentsRepository.findOneBy({
      id,
      userId,
    });
    if (!attachment) {
      throw new NotFoundException(`Anexo ${id} não encontrado.`);
    }
    return attachment;
  }

  private view(attachment: Attachment): AttachmentView {
    const isImage = attachment.mimeType.startsWith('image/');
    const label = attachment.originalName.replace(/[[\]]/g, '');
    return Object.assign(attachment, {
      markdown: `${isImage ? '!' : ''}[${label}](attachment:${attachment.id})`,
    });
  }
}
