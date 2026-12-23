import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, ReadStream } from 'fs';
import { mkdir, rm, writeFile } from 'fs/promises';
import { dirname, resolve, sep } from 'path';

/** Onde os arquivos ficam. Hoje é o disco; trocar por S3/R2 é implementar esta classe. */
export abstract class FileStorage {
  abstract save(key: string, data: Buffer): Promise<void>;
  abstract read(key: string): ReadStream;
  abstract remove(key: string): Promise<void>;
}

@Injectable()
export class DiskFileStorage extends FileStorage {
  private readonly root: string;

  constructor(config: ConfigService) {
    super();
    this.root = resolve(config.get<string>('UPLOADS_DIR', './uploads'));
  }

  async save(key: string, data: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data, { flag: 'wx' });
  }

  read(key: string): ReadStream {
    return createReadStream(this.pathFor(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  /** As chaves são geradas pelo servidor, mas confere mesmo assim que o caminho não sai da pasta. */
  private pathFor(key: string): string {
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root + sep)) {
      throw new Error('Caminho de arquivo inválido.');
    }
    return path;
  }
}
