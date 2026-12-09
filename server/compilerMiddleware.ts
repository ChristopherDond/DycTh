import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export type CompileBoard =
  | 'arduino_uno'
  | 'arduino_nano'
  | 'arduino_mega'
  | 'rpi_pico'
  | 'rpi_pico_w'
  | 'esp32_devkit'
  | 'esp32_s3';
export type CompileFormat = 'hex' | 'uf2' | 'bin' | 'wasm';

export interface CompileResult {
  binary: string;
  format: CompileFormat;
  hex?: string;
  stdout: string;
  cached: boolean;
  hash: string;
}

export type BoardCompilerFn = (
  code: string,
  files?: Record<string, string>,
) => Promise<{
  binary: string;
  format: CompileFormat;
  stdout: string;
}>;

const SAFE_EXTRA_FILENAME = /^[a-zA-Z0-9._-]+\.(h|hpp|cpp|c|ino)$/;

export function sanitizeExtraFiles(
  files?: Record<string, string>,
): Record<string, string> | undefined {
  if (!files) return undefined;
  const clean: Record<string, string> = {};
  for (const [name, content] of Object.entries(files)) {
    if (
      !SAFE_EXTRA_FILENAME.test(name) ||
      name.includes('..') ||
      name.includes('/') ||
      name.includes('\\')
    ) {
      throw new Error(`Nome de arquivo auxiliar inválido: "${name}"`);
    }
    if (typeof content !== 'string') {
      throw new Error(`Conteúdo inválido para o arquivo "${name}"`);
    }
    clean[name] = content;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

const DEFAULT_CACHE_DIR = join(tmpdir(), 'dycth-compile-cache');

function runArduinoCli(
  fqbn: string,
  code: string,
  files?: Record<string, string>,
): Promise<{ binary: string; format: CompileFormat; stdout: string }> {
  return new Promise((resolve, reject) => {
    void (async () => {
      let workDir = '';
      try {
        workDir = await mkdtemp(join(tmpdir(), 'dycth-cli-'));
        const sketchDir = join(workDir, 'sketch');
        const outDir = join(workDir, 'out');
        await mkdir(sketchDir, { recursive: true });
        await mkdir(outDir, { recursive: true });
        await writeFile(join(sketchDir, 'sketch.ino'), code, 'utf8');
        if (files) {
          for (const [fname, fcontent] of Object.entries(files)) {
            await writeFile(join(sketchDir, fname), fcontent, 'utf8');
          }
        }

        execFile(
          'arduino-cli',
          ['compile', '--fqbn', fqbn, '--output-dir', outDir, sketchDir],
          { timeout: 45_000 },
          async (err, stdout, stderr) => {
            try {
              if (err) {
                const msg =
                  (err as NodeJS.ErrnoException).code === 'ENOENT'
                    ? `arduino-cli não encontrado no PATH. Instale e adicione o core (${fqbn}).`
                    : stderr || err.message;
                reject(new Error(msg));
                return;
              }
              const files = await readdir(outDir);
              if (fqbn.startsWith('arduino:avr')) {
                const hex = await readFile(join(outDir, 'sketch.ino.hex'), 'utf8');
                resolve({ binary: hex, format: 'hex', stdout });
                return;
              }
              const uf2Name = files.find((f) => f.endsWith('.uf2'));
              if (uf2Name) {
                const buf = await readFile(join(outDir, uf2Name));
                resolve({ binary: buf.toString('base64'), format: 'uf2', stdout });
                return;
              }
              const binName = files.find((f) => f.endsWith('.bin'));
              if (binName) {
                const buf = await readFile(join(outDir, binName));
                resolve({ binary: buf.toString('base64'), format: 'bin', stdout });
                return;
              }
              reject(new Error(`Binário não gerado em ${outDir} para ${fqbn}`));
            } catch (readErr) {
              reject(readErr);
            } finally {
              await rm(workDir, { recursive: true, force: true }).catch(() => {});
            }
          },
        );
      } catch (setupErr) {
        if (workDir) await rm(workDir, { recursive: true, force: true }).catch(() => {});
        reject(setupErr);
      }
    })();
  });
}

async function runEsp32WasmBuild(code: string): Promise<{ binary: string; format: CompileFormat; stdout: string }> {
  try {
    const modPath = '@hdevlop/esp32-wasm/build';
    const mod = (await import(/* @vite-ignore */ modPath)) as {
      buildSketchAsync?: (
        src: string,
        opts?: { cacheDir?: string; keep?: boolean; emsdk?: 'local' | 'docker' },
      ) => Promise<Uint8Array>;
    };
    if (!mod.buildSketchAsync) {
      throw new Error('@hdevlop/esp32-wasm/build não expõe buildSketchAsync.');
    }
    const wasmBytes = await mod.buildSketchAsync(code, {
      cacheDir: join(DEFAULT_CACHE_DIR, 'esp32-objs'),
      keep: false,
    });
    return {
      binary: Buffer.from(wasmBytes).toString('base64'),
      format: 'wasm',
      stdout: 'ESP32 WASM compilado com sucesso',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Falha ao compilar ESP32 WASM (requer Docker ou Emscripten em++/wasm-opt no PATH): ${msg}`,
    );
  }
}

const DEFAULT_COMPILERS: Record<CompileBoard, BoardCompilerFn> = {
  arduino_uno: (code, files) => runArduinoCli('arduino:avr:uno', code, files),
  arduino_nano: (code, files) => runArduinoCli('arduino:avr:nano', code, files),
  arduino_mega: (code, files) => runArduinoCli('arduino:avr:mega', code, files),
  rpi_pico: (code, files) => runArduinoCli('rp2040:rp2040:rpipico', code, files),
  rpi_pico_w: (code, files) => runArduinoCli('rp2040:rp2040:rpipicow', code, files),
  esp32_devkit: (code) => runEsp32WasmBuild(code),
  esp32_s3: (code) => runEsp32WasmBuild(code),
};

export async function compileSketchWithCache(
  input: { code: string; board?: CompileBoard; files?: Record<string, string> },
  options?: {
    cacheDir?: string;
    compilers?: Partial<Record<CompileBoard, BoardCompilerFn>>;
  },
): Promise<CompileResult> {
  const board: CompileBoard = input.board ?? 'arduino_uno';
  const safeFiles = sanitizeExtraFiles(input.files);
  const cacheDir = options?.cacheDir ?? DEFAULT_CACHE_DIR;
  const extraHashInput = safeFiles
    ? Object.keys(safeFiles)
        .sort()
        .map((k) => `\n---${k}---\n${safeFiles[k]}`)
        .join('')
    : '';
  const hash = createHash('sha256').update(`${board}\n${input.code}${extraHashInput}`).digest('hex');
  const cacheFile = join(cacheDir, `${hash}.json`);

  try {
    const cachedRaw = await readFile(cacheFile, 'utf8');
    const parsed = JSON.parse(cachedRaw) as { binary: string; format: CompileFormat; stdout: string };
    return {
      binary: parsed.binary,
      format: parsed.format,
      hex: parsed.format === 'hex' ? parsed.binary : undefined,
      stdout: parsed.stdout,
      cached: true,
      hash,
    };
  } catch {
    // Cache miss — invoke board compiler
  }

  const compiler = options?.compilers?.[board] ?? DEFAULT_COMPILERS[board];
  const built = await compiler(input.code, safeFiles);

  await mkdir(cacheDir, { recursive: true });
  await writeFile(cacheFile, JSON.stringify(built), 'utf8').catch(() => {});

  return {
    binary: built.binary,
    format: built.format,
    hex: built.format === 'hex' ? built.binary : undefined,
    stdout: built.stdout,
    cached: false,
    hash,
  };
}

/**
 * Vite dev middleware exposing POST /api/compile for Uno (.hex), Pico (.uf2/.bin), and ESP32 (.wasm) with SHA-256 cache.
 */
export function arduinoCompilerPlugin(): Plugin {
  return {
    name: 'arduino-compiler-middleware',
    configureServer(server) {
      server.middlewares.use('/api/compile', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let body = '';
        for await (const chunk of req) body += chunk;
        res.setHeader('Content-Type', 'application/json');

        try {
          const parsed = JSON.parse(body) as {
            code?: string;
            board?: CompileBoard;
            files?: Record<string, string>;
          };
          if (!parsed.code || typeof parsed.code !== 'string') {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing "code" string in request body' }));
            return;
          }

          const VALID_BOARDS = new Set<CompileBoard>([
            'arduino_uno',
            'arduino_nano',
            'arduino_mega',
            'rpi_pico',
            'rpi_pico_w',
            'esp32_devkit',
            'esp32_s3',
          ]);
          const board: CompileBoard =
            parsed.board && VALID_BOARDS.has(parsed.board) ? parsed.board : 'arduino_uno';
          const result = await compileSketchWithCache({ code: parsed.code, board, files: parsed.files });
          res.statusCode = 200;
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 422;
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        }
      });
    },
  };
}
