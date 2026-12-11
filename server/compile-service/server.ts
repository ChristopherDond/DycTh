import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CompileCache } from '../core/cache.js';
import {
  CompileFailedError,
  compileSketchWithCache,
  CompileTimeoutError,
  probeCapabilities,
  type CompileSketchOptions,
  type Esp32BuildFn,
} from '../core/compiler.js';
import { COMPILE_LIMITS, ValidationError } from '../core/sanitize.js';
import type { CapabilitiesResponse, ExecCommandFn } from '../core/types.js';
import { applyCors, parseAllowedOrigins, type CorsConfig } from './cors.js';
import { JobQueue, QueueFullError } from './queue.js';
import { IpRateLimiter } from './rateLimit.js';

export interface CompileServerOptions {
  port?: number;
  host?: string;
  concurrency?: number;
  maxQueued?: number;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  timeoutMs?: number;
  maxBodyBytes?: number;
  cacheDir?: string;
  cacheMaxEntries?: number;
  cacheMaxBytes?: number;
  cacheMaxAgeMs?: number;
  cors?: CorsConfig;
  exec?: ExecCommandFn;
  buildEsp32?: Esp32BuildFn;
  compilers?: CompileSketchOptions['compilers'];
  probeFn?: () => Promise<CapabilitiesResponse>;
  logger?: (entry: Record<string, unknown>) => void;
}

class PayloadTooLargeError extends Error {
  readonly statusCode = 413;
  constructor(maxBytes: number) {
    super(`Corpo da requisição excede o limite de ${Math.round(maxBytes / 1024)} KB.`);
    this.name = 'PayloadTooLargeError';
  }
}

function defaultLogger(entry: Record<string, unknown>) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), ...entry }));
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress ?? 'unknown';
}

async function readBodyLimited(req: IncomingMessage, maxBytes: number): Promise<string> {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) throw new PayloadTooLargeError(maxBytes);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new PayloadTooLargeError(maxBytes);
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createCompileServer(opts: CompileServerOptions = {}): Server {
  const isProd = process.env.NODE_ENV === 'production';
  const cors = opts.cors ?? parseAllowedOrigins(process.env.ALLOWED_ORIGINS, isProd);
  const queue = new JobQueue(opts.concurrency ?? Number(process.env.COMPILE_CONCURRENCY ?? 1), opts.maxQueued ?? 8);
  const limiter = new IpRateLimiter({
    windowMs: opts.rateLimitWindowMs ?? Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000),
    maxRequests: opts.rateLimitMax ?? Number(process.env.RATE_LIMIT_MAX ?? 20),
  });
  const cache = new CompileCache({
    dir: opts.cacheDir ?? process.env.COMPILE_CACHE_DIR ?? join(tmpdir(), 'dycth-compile-cache'),
    maxEntries: opts.cacheMaxEntries ?? 100,
    maxBytes: opts.cacheMaxBytes ?? 64 * 1024 * 1024,
    maxAgeMs: opts.cacheMaxAgeMs ?? 24 * 60 * 60 * 1000,
  });
  const maxBodyBytes = opts.maxBodyBytes ?? COMPILE_LIMITS.maxBodyBytes;
  const timeoutMs = opts.timeoutMs ?? Number(process.env.COMPILE_TIMEOUT_MS ?? 30_000);
  const log = opts.logger ?? defaultLogger;
  const startedAt = Date.now();

  let capabilitiesPromise: Promise<CapabilitiesResponse> | null = null;
  const getCapabilities = () => (capabilitiesPromise ??= opts.probeFn ? opts.probeFn() : probeCapabilities(opts.exec));

  return createServer(async (req, res) => {
    const t0 = Date.now();
    const urlPath = (req.url ?? '/').split('?')[0];
    const method = req.method ?? 'GET';
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    if (!applyCors(origin, res, cors)) {
      log({ event: 'cors_denied', method, path: urlPath, origin });
      sendJson(res, 403, { error: 'Origem não autorizada (CORS).' });
      return;
    }

    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (method === 'GET' && urlPath === '/healthz') {
      sendJson(res, 200, { ok: true, uptimeSec: Math.round((Date.now() - startedAt) / 1000), queue: queue.stats() });
      return;
    }

    if (method === 'GET' && (urlPath === '/capabilities' || urlPath === '/api/capabilities')) {
      sendJson(res, 200, await getCapabilities());
      return;
    }

    if (urlPath !== '/api/compile') {
      sendJson(res, 404, { error: 'Endpoint não encontrado.' });
      return;
    }

    if (method !== 'POST') {
      sendJson(res, 405, { error: 'Método não permitido. Use POST.' });
      return;
    }

    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    if (!contentType.includes('application/json')) {
      sendJson(res, 415, { error: 'Content-Type deve ser application/json.' });
      return;
    }

    const ip = getClientIp(req);
    const rate = limiter.check(ip);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      log({ event: 'rate_limited', ip, retryAfterSec: rate.retryAfterSec });
      sendJson(res, 429, { error: 'Muitas compilações em sequência. Aguarde antes de tentar novamente.' });
      return;
    }

    let parsedBody: unknown;
    try {
      const raw = await readBodyLimited(req, maxBodyBytes);
      parsedBody = JSON.parse(raw);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        log({ event: 'compile_rejected', status: 413, reason: 'body_too_large' });
        sendJson(res, 413, { error: err.message });
        return;
      }
      sendJson(res, 400, { error: 'JSON inválido no corpo da requisição.' });
      return;
    }

    const metaBoard =
      parsedBody && typeof parsedBody === 'object' && 'board' in parsedBody
        ? String((parsedBody as { board?: unknown }).board ?? 'arduino_uno')
        : 'arduino_uno';
    const metaCodeLen =
      parsedBody && typeof parsedBody === 'object' && 'code' in parsedBody && typeof (parsedBody as { code?: unknown }).code === 'string'
        ? (parsedBody as { code: string }).code.length
        : 0;

    try {
      const caps = await getCapabilities();
      const boardCap = caps.boards[metaBoard as keyof typeof caps.boards];
      if (boardCap && !boardCap.available) {
        sendJson(res, 400, { error: boardCap.reason ?? `Compilação indisponível para "${metaBoard}".` });
        return;
      }

      const result = await queue.run(() =>
        compileSketchWithCache(parsedBody, {
          cache,
          coreVersion: boardCap?.coreVersion ?? 'default',
          timeoutMs,
          exec: opts.exec,
          buildEsp32: opts.buildEsp32,
          compilers: opts.compilers,
        }),
      );

      log({ event: 'compile_ok', board: metaBoard, codeLength: metaCodeLen, cached: result.cached, durationMs: Date.now() - t0 });
      sendJson(res, 200, result);
    } catch (err) {
      const status =
        err instanceof ValidationError ||
        err instanceof QueueFullError ||
        err instanceof CompileTimeoutError ||
        err instanceof CompileFailedError
          ? err.statusCode
          : 500;
      const message = err instanceof Error ? err.message : 'Erro interno de compilação.';
      log({ event: 'compile_error', board: metaBoard, codeLength: metaCodeLen, status, errorName: err instanceof Error ? err.name : 'Error', durationMs: Date.now() - t0 });
      sendJson(res, status, { error: message });
    }
  });
}

const isMain =
  typeof process.argv[1] === 'string' &&
  !process.env.VITEST &&
  fileURLToPath(import.meta.url).toLowerCase() === resolve(process.argv[1]).toLowerCase();

if (isMain) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '0.0.0.0';
  const server = createCompileServer({ port, host });
  server.listen(port, host, () => {
    defaultLogger({ event: 'server_listening', host, port });
  });
}
