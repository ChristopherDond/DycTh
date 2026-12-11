import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { CompileCache } from './core/cache';
import { CompileFailedError, compileSketchWithCache, CompileTimeoutError, probeCapabilities } from './core/compiler';
import { COMPILE_LIMITS, sanitizeExtraFiles, ValidationError } from './core/sanitize';
import type { BoardCompilerFn, CapabilitiesResponse, CompileBoard, CompileFormat, CompileResult } from './core/types';

export { compileSketchWithCache, sanitizeExtraFiles };
export type { BoardCompilerFn, CompileBoard, CompileFormat, CompileResult };

/**
 * Vite dev middleware exposing POST /api/compile and GET /api/capabilities using the shared server/core engine.
 */
export function arduinoCompilerPlugin(): Plugin {
  const cache = new CompileCache({ dir: join(tmpdir(), 'dycth-dev-compile-cache') });
  let capsPromise: Promise<CapabilitiesResponse> | null = null;
  const getCaps = () => (capsPromise ??= probeCapabilities());

  return {
    name: 'arduino-compiler-middleware',
    configureServer(server) {
      server.middlewares.use('/api/capabilities', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify(await getCaps()));
      });

      server.middlewares.use('/api/compile', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.length;
          if (total > COMPILE_LIMITS.maxBodyBytes) {
            res.statusCode = 413;
            res.end(JSON.stringify({ error: 'Corpo da requisição excede 256 KB.' }));
            return;
          }
          chunks.push(buf);
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'JSON inválido no corpo da requisição.' }));
          return;
        }

        try {
          const caps = await getCaps();
          const boardName =
            parsed && typeof parsed === 'object' && 'board' in parsed
              ? String((parsed as { board?: unknown }).board ?? 'arduino_uno')
              : 'arduino_uno';
          const boardCap = caps.boards[boardName as keyof typeof caps.boards];
          if (boardCap && !boardCap.available) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: boardCap.reason ?? `Compilação indisponível para "${boardName}".` }));
            return;
          }
          const result = await compileSketchWithCache(parsed, {
            cache,
            coreVersion: boardCap?.coreVersion ?? 'default',
          });
          res.statusCode = 200;
          res.end(JSON.stringify(result));
        } catch (err) {
          const status =
            err instanceof ValidationError || err instanceof CompileTimeoutError || err instanceof CompileFailedError
              ? err.statusCode
              : 422;
          res.statusCode = status;
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        }
      });
    },
  };
}
