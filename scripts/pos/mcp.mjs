import { timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createPosClient, PosError } from './client.mjs';
import { availableCommands, safeMessage } from './commands.mjs';

function createServer(env) {
  const server = new McpServer({ name: 'lingdian-pos', version: '1.0.0' });
  for (const { name, description, inputSchema, write } of availableCommands(env)) {
    server.registerTool('lingdian_pos_' + name, {
      description,
      inputSchema,
      annotations: { readOnlyHint: !write, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async input => {
      try {
        const data = await createPosClient(env)[name](input);
        const text = JSON.stringify(data);
        // Avoid duplicating long results within the SW gateway's response budget.
        const content = [{ type: 'text', text }];
        return Buffer.byteLength(text) < 24 * 1024 ? { content, structuredContent: data } : { content };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: safeMessage(error) }] };
      }
    });
  }
  return server;
}

export async function serve(http, env) {
  if (!http) return createServer(env).connect(new StdioServerTransport());

  createPosClient(env); // Fail before listening when the merchant configuration is missing.
  const token = env.LINGDIAN_MCP_TOKEN?.trim();
  if (!token || !/^[A-Za-z0-9._~+/-]{32,}={0,2}$/.test(token) || token === env.LINGDIAN_MERCHANT_TOKEN.trim()) {
    throw new PosError('HTTP 模式需要独立的短期 LINGDIAN_MCP_TOKEN，至少 32 个字符。');
  }
  const expected = Buffer.from('Bearer ' + token);
  const port = Number(env.LINGDIAN_MCP_PORT ?? 9101);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new PosError('LINGDIAN_MCP_PORT 无效。');

  const { createMcpExpressApp } = await import('@modelcontextprotocol/sdk/server/express.js');
  const { StreamableHTTPServerTransport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
  const app = createMcpExpressApp();
  app.disable('x-powered-by');
  app.all('/mcp', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.headers.origin || req.originalUrl !== '/mcp') return res.sendStatus(403);
    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return res.set('WWW-Authenticate', 'Bearer').sendStatus(401);
    }
    if (req.method !== 'POST') return res.set('Allow', 'POST').sendStatus(405);

    // SW opens a fresh MCP client for discovery and for each call.
    const server = createServer(env);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once('close', () => void server.close().catch(() => {}));
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.use((error, _req, res, _next) => {
    if (res.headersSent) return res.end();
    res.sendStatus(error.status === 413 ? 413 : error.status === 400 ? 400 : 500);
  });
  const listener = app.listen(port, '127.0.0.1');
  await once(listener, 'listening');
  console.error('LingDian MCP http://127.0.0.1:' + listener.address().port + '/mcp');
}
