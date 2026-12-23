import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';
const VALID_REQUEST_ID = /^[\w.:-]{8,64}$/;

/**
 * Dá um ID a cada requisição (devolvido no cabeçalho X-Request-Id), para
 * ligar o erro que o usuário viu à linha do log. Aceita o ID que já vem de um
 * proxy, se tiver formato seguro; senão gera um.
 */
export function requestId(req: Request, res: Response, next: NextFunction) {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id =
    typeof incoming === 'string' && VALID_REQUEST_ID.test(incoming)
      ? incoming
      : randomUUID();
  (req as Request & { id: string }).id = id;
  res.setHeader('X-Request-Id', id);
  next();
}

/**
 * Uma linha por requisição ao terminar: método, rota, status, duração e
 * usuário. Não registra query string, corpo nem cabeçalhos (senhas, tokens,
 * assinaturas de links).
 */
export function accessLog(json: boolean) {
  const logger = new Logger('HTTP');
  return (req: Request, res: Response, next: NextFunction) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      if (req.path.startsWith('/health')) return;
      const durationMs =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const entry = {
        requestId: (req as Request & { id?: string }).id,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(durationMs),
        userId: (req as Request & { user?: { id?: number } }).user?.id,
      };
      if (json) {
        logger.log({ message: 'request', ...entry });
      } else {
        logger.log(
          `${entry.method} ${entry.path} ${entry.status} ${entry.durationMs}ms [${entry.requestId?.slice(0, 8)}]`,
        );
      }
    });
    next();
  };
}
