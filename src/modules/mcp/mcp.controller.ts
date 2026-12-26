import { All, Controller, Req, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { McpApiKeyGuard } from './mcp-api-key.guard';
import { McpService } from './mcp.service';

/** Ponto de entrada do MCP (Streamable HTTP, sem sessão). Fora do Swagger: não é REST. */
@ApiExcludeController()
@Public()
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@UseGuards(ThrottlerGuard, McpApiKeyGuard)
@Controller('mcp')
export class McpController {
  constructor(private readonly mcpService: McpService) {}

  @All()
  async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    // Sem sessão não há fluxo para abrir (GET) nem sessão para encerrar (DELETE).
    if (req.method !== 'POST') {
      res.status(405).set('Allow', 'POST').end();
      return;
    }
    const server = this.mcpService.createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => void server.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }
}
