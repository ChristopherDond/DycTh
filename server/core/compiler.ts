import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompileCache, computeCompileCacheKey } from './cache.js';
import { compileRequestSchema, sanitizeExtraFiles, sanitizeStderr, validateSourceCode, ValidationError } from './sanitize.js';
import {
  BOARD_SPECS,
  type BoardCapability,
  type BoardCompilerFn,
  type CapabilitiesResponse,
  type CompileBoard,
  type CompileFormat,
  type CompileResult,
  type ExecCommandFn,
} from './types.js';

export class CompileTimeoutError extends Error {
  readonly statusCode = 504;
  constructor(timeoutMs: number) {
    super(`Compilação excedeu o tempo limite de ${Math.round(timeoutMs / 1000)}s.`);
    this.name = 'CompileTimeoutError';
  }
}

export class CompileFailedError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 422) {
    super(message);
    this.name = 'CompileFailedError';
    this.statusCode = statusCode;
  }
}

export const defaultExecCommand: ExecCommandFn = (cmd, args, opts) =>
  new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      XDG_CACHE_HOME: process.env.XDG_CACHE_HOME ?? join(tmpdir(), 'dycth-xdg-cache'),
    };
    execFile(cmd, args, { timeout: opts.timeout, maxBuffer: 4 * 1024 * 1024, env }, (err, stdout, stderr) => {
      if (err) {
        const nodeErr = err as NodeJS.ErrnoException & { killed?: boolean; signal?: string };
        reject(
          Object.assign(new Error(stderr || err.message), {
            code: nodeErr.code,
            killed: nodeErr.killed,
            signal: nodeErr.signal,
            stderr: stderr ?? '',
          }),
        );
        return;
      }
      resolve({ stdout: stdout ?? '', stderr: stderr ?? '' });
    });
  });

export async function runArduinoCli(
  fqbn: string,
  code: string,
  files: Record<string, string> = {},
  opts: { timeoutMs?: number; exec?: ExecCommandFn; workRootDir?: string } = {},
): Promise<{ binary: string; format: CompileFormat; stdout: string }> {
  const timeoutMs = opts.timeoutMs ?? 45_000;
  const exec = opts.exec ?? defaultExecCommand;
  const workDir = await mkdtemp(join(opts.workRootDir ?? tmpdir(), 'dycth-cli-'));
  const sketchDir = join(workDir, 'sketch');
  const outDir = join(workDir, 'out');
  const buildDir = join(workDir, 'build');

  try {
    await mkdir(sketchDir, { recursive: true });
    await mkdir(outDir, { recursive: true });
    await mkdir(buildDir, { recursive: true });
    await writeFile(join(sketchDir, 'sketch.ino'), code, 'utf8');
    for (const [fname, fcontent] of Object.entries(files)) {
      await writeFile(join(sketchDir, fname), fcontent, 'utf8');
    }

    let stdout: string;
    try {
      const res = await exec(
        'arduino-cli',
        ['compile', '--fqbn', fqbn, '--build-path', buildDir, '--output-dir', outDir, sketchDir],
        {
          timeout: timeoutMs,
        },
      );
      stdout = res.stdout;
    } catch (err) {
      const e = err as NodeJS.ErrnoException & { killed?: boolean; signal?: string; stderr?: string };
      if (e.code === 'ENOENT') {
        throw new CompileFailedError(
          `arduino-cli não encontrado no servidor. Instale arduino-cli e o core (${fqbn}).`,
          503,
        );
      }
      if (e.killed || e.signal === 'SIGTERM' || e.code === 'ETIMEDOUT') {
        throw new CompileTimeoutError(timeoutMs);
      }
      throw new CompileFailedError(sanitizeStderr(e.stderr || e.message, workDir) || 'Falha na compilação.', 422);
    }

    const outFiles = await readdir(outDir);
    if (fqbn.startsWith('arduino:avr')) {
      const hex = await readFile(join(outDir, 'sketch.ino.hex'), 'utf8');
      return { binary: hex, format: 'hex', stdout: sanitizeStderr(stdout, workDir) };
    }
    const uf2Name = outFiles.find((f) => f.endsWith('.uf2'));
    if (uf2Name) {
      const buf = await readFile(join(outDir, uf2Name));
      return { binary: buf.toString('base64'), format: 'uf2', stdout: sanitizeStderr(stdout, workDir) };
    }
    const binName = outFiles.find((f) => f.endsWith('.bin'));
    if (binName) {
      const buf = await readFile(join(outDir, binName));
      return { binary: buf.toString('base64'), format: 'bin', stdout: sanitizeStderr(stdout, workDir) };
    }
    throw new CompileFailedError(`Binário não gerado para ${fqbn}.`, 422);
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export type Esp32BuildFn = (
  source: string,
  opts: {
    fileName?: string;
    cacheDir?: string;
    keep?: boolean;
    emsdk?: 'docker' | 'local';
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
    jobs?: number;
  },
) => Promise<Uint8Array>;

async function defaultBuildEsp32Wasm(
  source: string,
  opts: Parameters<Esp32BuildFn>[1],
): Promise<Uint8Array> {
  const mod = (await import('@hdevlop/esp32-wasm/build')) as unknown as {
    buildSketchAsync: (src: string, o: Parameters<Esp32BuildFn>[1]) => Promise<Uint8Array>;
  };
  return mod.buildSketchAsync(source, opts);
}

export async function runEsp32Wasm(
  code: string,
  opts: {
    timeoutMs?: number;
    esp32CacheDir?: string;
    emCacheDir?: string;
    buildEsp32?: Esp32BuildFn;
  } = {},
): Promise<{ binary: string; format: CompileFormat; stdout: string }> {
  const timeoutMs = opts.timeoutMs ?? 45_000;
  const esp32CacheDir =
    opts.esp32CacheDir ?? process.env.ESP32_WASM_CACHE_DIR ?? join(tmpdir(), 'dycth-esp32-wasm-cache');
  const emCacheDir = opts.emCacheDir ?? process.env.EM_CACHE ?? join(tmpdir(), 'dycth-emscripten-cache');
  const buildEsp32 = opts.buildEsp32 ?? defaultBuildEsp32Wasm;

  await mkdir(esp32CacheDir, { recursive: true });
  await mkdir(emCacheDir, { recursive: true });

  try {
    const wasmBytes = await buildEsp32(code, {
      fileName: 'sketch.ino',
      cacheDir: esp32CacheDir,
      keep: false,
      emsdk: 'local',
      env: { ...process.env, EM_CACHE: emCacheDir },
      timeoutMs,
      jobs: 2,
    });
    return {
      binary: Buffer.from(wasmBytes).toString('base64'),
      format: 'wasm',
      stdout: '',
    };
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { timedOut?: boolean; log?: string };
    if (e.timedOut) {
      throw new CompileTimeoutError(timeoutMs);
    }
    if (e.code === 'ENOENT') {
      throw new CompileFailedError(
        BOARD_SPECS.esp32_devkit.unsupportedReason ??
          'Toolchain Emscripten (em++/wasm-opt/python3) indisponível neste servidor.',
        503,
      );
    }
    const rawMsg = e.log || e.message || 'Falha na compilação ESP32-WASM.';
    throw new CompileFailedError(sanitizeStderr(rawMsg, esp32CacheDir) || 'Falha na compilação ESP32-WASM.', 422);
  }
}

const CLI_BOARDS: CompileBoard[] = ['arduino_uno', 'arduino_nano', 'arduino_mega', 'rpi_pico', 'rpi_pico_w'];

async function probeEsp32Toolchain(exec: ExecCommandFn): Promise<{ available: boolean; coreVersion?: string }> {
  try {
    const [emRes, wasmOptRes, pyRes] = await Promise.all([
      exec('em++', ['--version'], { timeout: 5_000 }),
      exec('wasm-opt', ['--version'], { timeout: 5_000 }),
      exec('python3', ['--version'], { timeout: 5_000 }),
    ]);
    const emOut = `${emRes.stdout}\n${emRes.stderr}`;
    const wasmOptOut = `${wasmOptRes.stdout}\n${wasmOptRes.stderr}`;
    const pyOut = `${pyRes.stdout}\n${pyRes.stderr}`;

    const isEm = /emscripten|emcc/i.test(emOut);
    const isWasmOpt = /wasm-opt/i.test(wasmOptOut);
    const isPy = /python\s+3\./i.test(pyOut);
    if (!isEm || !isWasmOpt || !isPy) {
      return { available: false };
    }

    const verMatch = /(\d+\.\d+\.\d+)/.exec(emOut);
    return {
      available: true,
      coreVersion: `esp32-wasm+emcc-${verMatch ? verMatch[1] : 'local'}`,
    };
  } catch {
    return { available: false };
  }
}

/** Probes arduino-cli, installed cores, and Emscripten/Binaryen toolchain without ever throwing. */
export async function probeCapabilities(exec: ExecCommandFn = defaultExecCommand): Promise<CapabilitiesResponse> {
  const boards: Record<CompileBoard, BoardCapability> = {
    arduino_uno: { available: false, fqbn: BOARD_SPECS.arduino_uno.fqbn, supportsExtraFiles: true },
    arduino_nano: { available: false, fqbn: BOARD_SPECS.arduino_nano.fqbn, supportsExtraFiles: true },
    arduino_mega: { available: false, fqbn: BOARD_SPECS.arduino_mega.fqbn, supportsExtraFiles: true },
    rpi_pico: { available: false, fqbn: BOARD_SPECS.rpi_pico.fqbn, supportsExtraFiles: true },
    rpi_pico_w: { available: false, fqbn: BOARD_SPECS.rpi_pico_w.fqbn, supportsExtraFiles: true },
    esp32_devkit: {
      available: false,
      fqbn: BOARD_SPECS.esp32_devkit.fqbn,
      supportsExtraFiles: false,
      reason: BOARD_SPECS.esp32_devkit.unsupportedReason,
    },
    esp32_s3: {
      available: false,
      fqbn: null,
      supportsExtraFiles: false,
      reason: BOARD_SPECS.esp32_s3.unsupportedReason,
    },
  };

  const esp32Probe = await probeEsp32Toolchain(exec);
  if (esp32Probe.available) {
    boards.esp32_devkit = {
      available: true,
      fqbn: BOARD_SPECS.esp32_devkit.fqbn,
      coreVersion: esp32Probe.coreVersion,
      supportsExtraFiles: false,
    };
  }

  let arduinoCliVersion: string | null = null;
  try {
    const ver = await exec('arduino-cli', ['version', '--format', 'json'], { timeout: 5_000 });
    const parsed = JSON.parse(ver.stdout) as { VersionString?: string };
    arduinoCliVersion = parsed.VersionString ?? ver.stdout.trim();
  } catch {
    for (const b of CLI_BOARDS) boards[b].reason = 'arduino-cli não está disponível neste servidor.';
    return { arduinoCliVersion: null, boards };
  }

  const installedCores = new Map<string, string>();
  try {
    const res = await exec('arduino-cli', ['core', 'list', '--format', 'json'], { timeout: 10_000 });
    const parsed = JSON.parse(res.stdout) as
      | Array<{ id?: string; installed_version?: string; installed?: string }>
      | { platforms?: Array<{ id?: string; installed_version?: string; installed?: string }> };
    const list = Array.isArray(parsed) ? parsed : (parsed.platforms ?? []);
    for (const item of list) {
      if (item.id) installedCores.set(item.id, item.installed_version ?? item.installed ?? 'unknown');
    }
  } catch {
    // Keep empty; boards will be reported as unavailable below.
  }

  for (const board of CLI_BOARDS) {
    const spec = BOARD_SPECS[board];
    const ver = spec.coreId ? installedCores.get(spec.coreId) : undefined;
    if (ver) {
      boards[board] = { available: true, fqbn: spec.fqbn, coreVersion: ver, supportsExtraFiles: true };
    } else {
      boards[board] = {
        available: false,
        fqbn: spec.fqbn,
        supportsExtraFiles: true,
        reason: `Core "${spec.coreId}" não instalado neste servidor.`,
      };
    }
  }

  return { arduinoCliVersion, boards };
}

export interface CompileSketchOptions {
  cache?: CompileCache;
  cacheDir?: string;
  esp32CacheDir?: string;
  emCacheDir?: string;
  coreVersion?: string;
  timeoutMs?: number;
  exec?: ExecCommandFn;
  buildEsp32?: Esp32BuildFn;
  workRootDir?: string;
  compilers?: Partial<Record<CompileBoard, BoardCompilerFn>>;
}

export async function compileSketchWithCache(
  rawInput: unknown,
  opts: CompileSketchOptions = {},
): Promise<CompileResult> {
  const parsed = compileRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ValidationError(first ? `${first.path.join('.') || 'body'}: ${first.message}` : 'Payload inválido.', 400);
  }
  const req = parsed.data;
  const spec = BOARD_SPECS[req.board];

  validateSourceCode(req.code, 'sketch.ino');
  const cleanFiles = sanitizeExtraFiles(req.files);
  const customCompiler = opts.compilers?.[req.board];

  if (!spec.fqbn && !customCompiler) {
    throw new ValidationError(spec.unsupportedReason ?? `Placa "${req.board}" indisponível para compilação.`, 400);
  }
  if ((req.board === 'esp32_devkit' || req.board === 'esp32_s3') && Object.keys(cleanFiles).length > 0 && !customCompiler) {
    throw new ValidationError('Arquivos extras não são suportados para placas ESP32.', 400);
  }

  const cache = opts.cache ?? (opts.cacheDir ? new CompileCache({ dir: opts.cacheDir }) : undefined);
  const hash = computeCompileCacheKey({
    board: req.board,
    fqbn: spec.fqbn ?? req.board,
    coreVersion: opts.coreVersion ?? 'default',
    code: req.code,
    files: cleanFiles,
  });

  if (cache) {
    const hit = await cache.get(hash);
    if (hit) {
      return {
        binary: hit.binary,
        format: hit.format,
        hex: hit.format === 'hex' ? hit.binary : undefined,
        stdout: hit.stdout,
        cached: true,
        hash,
      };
    }
  }

  const built = customCompiler
    ? await customCompiler(req.code, Object.keys(cleanFiles).length > 0 ? cleanFiles : undefined)
    : req.board === 'esp32_devkit'
      ? await runEsp32Wasm(req.code, {
          timeoutMs: opts.timeoutMs,
          esp32CacheDir: opts.esp32CacheDir,
          emCacheDir: opts.emCacheDir,
          buildEsp32: opts.buildEsp32,
        })
      : await runArduinoCli(spec.fqbn!, req.code, cleanFiles, {
          timeoutMs: opts.timeoutMs,
          exec: opts.exec,
          workRootDir: opts.workRootDir,
        });

  if (cache) {
    await cache.set(hash, { binary: built.binary, format: built.format, stdout: built.stdout });
  }

  return {
    binary: built.binary,
    format: built.format,
    hex: built.format === 'hex' ? built.binary : undefined,
    stdout: built.stdout,
    cached: false,
    hash,
  };
}
