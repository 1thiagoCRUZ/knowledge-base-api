import type { NextFunction, Request, Response } from 'express';
import { requestId } from './request-context';

describe('requestId', () => {
  const run = (header?: string) => {
    const req = {
      headers: header ? { 'x-request-id': header } : {},
    } as unknown as Request;
    const setHeader = jest.fn();
    const res = { setHeader } as unknown as Response;
    const next = jest.fn() as NextFunction;
    requestId(req, res, next);
    return { req: req as Request & { id: string }, setHeader, next };
  };

  it('gera um ID e o devolve no cabeçalho', () => {
    const { req, setHeader, next } = run();
    expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', req.id);
    expect(next).toHaveBeenCalled();
  });

  it('aproveita o ID de um proxy quando tem formato seguro', () => {
    expect(run('abc-12345678').req.id).toBe('abc-12345678');
  });

  it('descarta ID com formato estranho (log injection)', () => {
    const { req } = run('x\nFAKE LOG LINE');
    expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
