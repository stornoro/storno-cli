/**
 * Streamable HTTP transport for the Storno MCP server.
 *
 * Implements the MCP Streamable HTTP spec using raw node:http (no new deps).
 * Each session gets its own StreamableHTTPServerTransport + McpServer pair.
 *
 * Supports two modes:
 * - Self-hosted: global token from STORNO_TOKEN, no per-session auth needed
 * - SaaS: each client sends its own Bearer token, stored per-session
 */

import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { createMcpServer } from './server.js';
import { getConfig } from './config.js';
import { getLandingHtml } from './landing.js';
import { LOGO_PNG_BASE64 } from './logo-asset.js';
import { setHosted } from './hosted.js';
import { handleUploadRequest } from './upload-endpoint.js';

interface Session {
  transport: StreamableHTTPServerTransport;
  token?: string;
  lastSeen: number;
}

const sessions = new Map<string, Session>();

/** Drop sessions nobody has touched in this long (ms). */
const SESSION_IDLE_TTL = 6 * 60 * 60 * 1000;

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, mcp-session-id, Authorization');
  res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id');
}

function jsonError(res: ServerResponse, status: number, code: number, message: string, headers?: Record<string, string>): void {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }));
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString()));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/** Extract Bearer token from Authorization header. */
function extractBearerToken(req: IncomingMessage): string | undefined {
  const auth = req.headers['authorization'];
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7);
  }
  return undefined;
}

/**
 * True when the token is a JWT whose `exp` has passed.
 * API keys and anything unparseable are treated as still valid — only the
 * backend can judge those.
 */
function isExpiredJwt(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as { exp?: number };
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

/** Set req.auth so the MCP SDK passes it as extra.authInfo to tool callbacks. */
function setReqAuth(req: IncomingMessage, token: string): void {
  (req as unknown as { auth: { token: string; clientId: string; scopes: string[] } }).auth = {
    token,
    clientId: 'mcp',
    scopes: [],
  };
}

/** Build the public base URL for this MCP server (used in OAuth metadata). */
function getPublicBaseUrl(req: IncomingMessage): string {
  // Trust X-Forwarded headers from nginx/Cloudflare
  const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers['host'] || 'localhost';
  return `${proto}://${host}`;
}

/** Build WWW-Authenticate header value for 401 responses. */
function wwwAuthenticateHeader(req: IncomingMessage): string {
  const baseUrl = getPublicBaseUrl(req);
  return `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`;
}

async function handlePost(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = getConfig();
  let body: unknown;
  try {
    body = await readBody(req);
  } catch {
    jsonError(res, 400, -32700, 'Parse error');
    return;
  }

  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  const bearerToken = extractBearerToken(req);

  if (sessionId && sessions.has(sessionId)) {
    // Existing session — the client refreshes its OAuth2 token on its own
    // schedule, so the Authorization header of *this* request wins over the
    // token captured at initialize. Without this the session keeps replaying a
    // token that died an hour ago and every tool call answers 401.
    const session = sessions.get(sessionId)!;
    if (bearerToken) {
      session.token = bearerToken;
    }
    session.lastSeen = Date.now();

    if (session.token) {
      // Tell the client to refresh instead of letting the API answer 401 inside
      // a 200 JSON-RPC envelope, which no MCP client knows how to recover from.
      if (isExpiredJwt(session.token)) {
        jsonError(res, 401, -32001, 'Access token expired', {
          'WWW-Authenticate': wwwAuthenticateHeader(req),
        });
        return;
      }
      setReqAuth(req, session.token);
    }
    await session.transport.handleRequest(req, res, body);
    return;
  }

  if (!sessionId && isInitializeRequest(body)) {
    // Require auth if no global token is configured (SaaS mode)
    if (!config.token && !bearerToken) {
      jsonError(res, 401, -32001, 'Authentication required', {
        'WWW-Authenticate': wwwAuthenticateHeader(req),
      });
      return;
    }

    // New session
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sid) => {
        sessions.set(sid, { transport, token: bearerToken, lastSeen: Date.now() });
      },
    });

    transport.onclose = () => {
      const sid = transport.sessionId;
      if (sid) sessions.delete(sid);
    };

    if (bearerToken) {
      setReqAuth(req, bearerToken);
    }

    const server = createMcpServer();
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
    return;
  }

  // Invalid — no session or not an init request
  jsonError(res, 400, -32000, 'Bad Request: No valid session ID provided');
}

async function handleGet(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    jsonError(res, 400, -32000, 'Invalid or missing session ID');
    return;
  }
  const session = sessions.get(sessionId)!;
  const bearerToken = extractBearerToken(req);
  if (bearerToken) {
    session.token = bearerToken;
  }
  session.lastSeen = Date.now();
  if (session.token) {
    setReqAuth(req, session.token);
  }
  await session.transport.handleRequest(req, res);
}

async function handleDelete(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    jsonError(res, 400, -32000, 'Invalid or missing session ID');
    return;
  }
  const session = sessions.get(sessionId)!;
  session.lastSeen = Date.now();
  await session.transport.handleRequest(req, res);
}

/** RFC 9728 — Protected Resource Metadata. */
function handleProtectedResourceMetadata(req: IncomingMessage, res: ServerResponse): void {
  const config = getConfig();
  if (!config.oauthBaseUrl) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const baseUrl = getPublicBaseUrl(req);
  const metadata = {
    resource: baseUrl,
    authorization_servers: [baseUrl],
    bearer_methods_supported: ['header'],
    scopes_supported: [],
  };

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(metadata));
}

/** RFC 8414 — Authorization Server Metadata. */
function handleAuthorizationServerMetadata(req: IncomingMessage, res: ServerResponse): void {
  const config = getConfig();
  if (!config.oauthBaseUrl || !config.oauthClientId) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const baseUrl = getPublicBaseUrl(req);
  const metadata = {
    issuer: baseUrl,
    authorization_endpoint: `${config.oauthBaseUrl}/oauth/authorize`,
    token_endpoint: `${config.baseUrl}/api/v1/oauth2/token`,
    registration_endpoint: `${baseUrl}/oauth/register`,
    revocation_endpoint: `${config.baseUrl}/api/v1/oauth2/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [
      'company.view', 'company.create', 'company.edit', 'company.delete',
      'client.view', 'client.create', 'client.edit', 'client.delete',
      'product.view', 'product.create', 'product.edit', 'product.delete',
      'invoice.view', 'invoice.create', 'invoice.edit', 'invoice.delete',
      'invoice.issue', 'invoice.send', 'invoice.cancel', 'invoice.refund',
      'recurring_invoice.view', 'recurring_invoice.manage',
      'series.view', 'series.manage',
      'payment.view', 'payment.create', 'payment.delete',
      'efactura.view', 'efactura.submit',
      'settings.view', 'settings.manage',
      'org.manage_members', 'org.manage_billing', 'org.view_audit',
      'import.manage', 'export.data',
      'webhook.view', 'webhook.manage',
      'api_key.view', 'api_key.manage',
      'oauth2_app.view', 'oauth2_app.manage',
      'backup.manage',
      'email_template.view', 'email_template.manage',
      'report.view',
      'borderou.view', 'borderou.manage',
      'declaration.view', 'declaration.submit',
    ],
  };

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(metadata));
}

/**
 * RFC 7591 — Dynamic Client Registration (simplified).
 * Always returns the pre-created public OAuth2 client.
 * MCP clients like mcp-remote require this endpoint to exist.
 */
async function handleOAuthRegister(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = getConfig();
  if (!config.oauthClientId) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  // Read and ignore the body (required by the spec)
  let body: Record<string, unknown> = {};
  try {
    body = (await readBody(req)) as Record<string, unknown>;
  } catch {
    // ignore parse errors
  }

  const response = {
    client_id: config.oauthClientId,
    client_name: 'Storno MCP',
    redirect_uris: body.redirect_uris || [],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(response));
}

export function startHttpServer(port: number, host: string): void {
  // Path arguments would name files on this machine, not on the user's (hosted.ts)
  setHosted(true);

  const server = createServer(async (req, res) => {
    setCorsHeaders(res);

    // Scanner requests such as "//.env" are not valid relative URLs; answer 400
    // instead of letting the exception kill the process (and every MCP session).
    let url: URL;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid request URL' }));
      return;
    }

    // OAuth2 well-known metadata endpoints (SaaS mode)
    if (url.pathname === '/.well-known/oauth-protected-resource' || url.pathname === '/.well-known/oauth-authorization-server') {
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method === 'GET') {
        if (url.pathname === '/.well-known/oauth-protected-resource') {
          handleProtectedResourceMetadata(req, res);
        } else {
          handleAuthorizationServerMetadata(req, res);
        }
        return;
      }
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    // Dynamic client registration endpoint
    if (url.pathname === '/oauth/register') {
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method === 'POST') {
        await handleOAuthRegister(req, res);
        return;
      }
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    // Landing page
    if (url.pathname === '/' && req.method === 'GET') {
      const baseUrl = getPublicBaseUrl(req);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(getLandingHtml(baseUrl));
      return;
    }

    // Status API
    if (url.pathname === '/api/status' && req.method === 'GET') {
      const status = {
        server: 'storno-mcp',
        version: '1.0.64',
        activeSessions: sessions.size,
        uptime: process.uptime(),
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(status));
      return;
    }

    // Favicon (avoid 404 noise)
    if (url.pathname === '/logo.png' && req.method === 'GET') {
      const png = Buffer.from(LOGO_PNG_BASE64, 'base64');
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': png.length, 'Cache-Control': 'public, max-age=86400' });
      res.end(png);
      return;
    }

    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    // Upload links issued by the upload tools (upload-tickets.ts)
    if (url.pathname.startsWith('/upload/')) {
      try {
        await handleUploadRequest(req, res, url.pathname.slice('/upload/'.length));
      } catch (err) {
        console.error('Error handling upload:', err);
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Internal server error' }));
        }
      }
      return;
    }

    // Only handle /mcp for MCP protocol
    if (url.pathname !== '/mcp') {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    try {
      switch (req.method) {
        case 'OPTIONS':
          res.writeHead(204);
          res.end();
          break;
        case 'POST':
          await handlePost(req, res);
          break;
        case 'GET':
          await handleGet(req, res);
          break;
        case 'DELETE':
          await handleDelete(req, res);
          break;
        default:
          res.writeHead(405);
          res.end('Method Not Allowed');
      }
    } catch (err) {
      console.error('Error handling request:', err);
      if (!res.headersSent) {
        jsonError(res, 500, -32603, 'Internal server error');
      }
    }
  });

  server.listen(port, host, () => {
    console.error(`Storno MCP HTTP server listening on http://${host}:${port}/mcp`);
  });

  // Clients rarely send DELETE, so without this sweep the map only ever grows.
  const sweeper = setInterval(() => {
    const cutoff = Date.now() - SESSION_IDLE_TTL;
    for (const [sessionId, session] of sessions) {
      if (session.lastSeen < cutoff) {
        sessions.delete(sessionId);
        session.transport.close().catch(() => {});
      }
    }
  }, 15 * 60 * 1000);
  sweeper.unref();

  // Graceful shutdown
  const shutdown = async () => {
    console.error('Shutting down HTTP server...');
    for (const [sessionId, session] of sessions) {
      try {
        await session.transport.close();
        sessions.delete(sessionId);
      } catch (err) {
        console.error(`Error closing session ${sessionId}:`, err);
      }
    }
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
