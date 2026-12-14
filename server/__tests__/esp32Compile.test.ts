import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseAllowedOrigins } from '../compile-service/cors';
import { createCompileServer } from '../compile-service/server';
import {
  CompileFailedError,
  compileSketchWithCache,
  CompileTimeoutError,
  POPULAR_LIBRARIES,
  prewarmPopularLibraries,
  probeCapabilities,
} from '../core/compiler';
import type { CapabilitiesResponse, ExecCommandFn } from '../core/types';

function makeMockExec(opts: { emscripten?: boolean; arduinoCli?: boolean }): ExecCommandFn {
  return async (cmd, args) => {
    if (cmd === 'em++' && opts.emscripten) {
      return { stdout: 'emcc (Emscripten gcc/clang-like replacement + linker emulating GNU ld) 7.0.1', stderr: '' };
    }
    if (cmd === 'wasm-opt' && opts.emscripten) {
      return { stdout: 'wasm-opt version 133', stderr: '' };
    }
    if (cmd === 'python3' && opts.emscripten) {
      return { stdout: 'Python 3.11.2', stderr: '' };
    }
    if (cmd === 'arduino-cli' && opts.arduinoCli) {
      if (args[0] === 'version') return { stdout: JSON.stringify({ VersionString: '1.1.0' }), stderr: '' };
      return { stdout: JSON.stringify([{ id: 'arduino:avr', installed_version: '1.8.6' }]), stderr: '' };
    }
    throw Object.assign(new Error(`ENOENT: ${cmd}`), { code: 'ENOENT' });
  };
}

describe('ESP32-WASM compilation (server/core + compile-service)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()!();
  });

  it('probeCapabilities enables esp32_devkit and esp32_s3 only when em++, wasm-opt, and python3 are available', async () => {
    const withEm = await probeCapabilities(makeMockExec({ emscripten: true, arduinoCli: true }));
    expect(withEm.boards.esp32_devkit.available).toBe(true);
    expect(withEm.boards.esp32_devkit.fqbn).toBe('esp32:wasm:esp32_devkit');
    expect(withEm.boards.esp32_devkit.coreVersion).toBe('esp32-wasm+emcc-7.0.1');
    expect(withEm.boards.esp32_devkit.supportsExtraFiles).toBe(false);
    expect(withEm.boards.esp32_s3.available).toBe(true);
    expect(withEm.boards.esp32_s3.fqbn).toBe('esp32:wasm:esp32_s3');
    expect(withEm.boards.esp32_s3.coreVersion).toBe('esp32-wasm+emcc-7.0.1');
    expect(withEm.boards.esp32_s3.supportsExtraFiles).toBe(false);
    expect(withEm.libraries).toEqual(expect.arrayContaining(['DHT', 'ESP32Servo']));

    const withoutEm = await probeCapabilities(makeMockExec({ emscripten: false, arduinoCli: true }));
    expect(withoutEm.boards.esp32_devkit.available).toBe(false);
    expect(withoutEm.boards.esp32_devkit.reason).toContain('.wasm');
    expect(withoutEm.boards.esp32_s3.available).toBe(false);
    expect(withoutEm.boards.esp32_s3.reason).toContain('ESP32-S3');
  });

  it('compiles esp32_devkit via buildEsp32 (emsdk=local), caches by SHA-256 + coreVersion, and enforces limits', async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), 'dycth-esp32-cache-'));
    const esp32CacheDir = await mkdtemp(join(tmpdir(), 'dycth-esp32-obj-'));
    cleanups.push(async () => {
      await rm(cacheDir, { recursive: true, force: true });
      await rm(esp32CacheDir, { recursive: true, force: true });
    });

    const wasmPayload = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    const buildEsp32 = vi.fn(async (_src, opts) => {
      expect(opts.emsdk).toBe('local');
      expect(opts.keep).toBe(false);
      expect(opts.jobs).toBe(2);
      expect(opts.env?.EM_CACHE).toBeTruthy();
      return wasmPayload;
    });

    const code = 'void setup() { pinMode(2, OUTPUT); } void loop() {}';
    const r1 = await compileSketchWithCache(
      { board: 'esp32_devkit', code },
      { cacheDir, esp32CacheDir, coreVersion: 'esp32-wasm+emcc-7.0.1', buildEsp32 },
    );
    expect(r1.format).toBe('wasm');
    expect(r1.cached).toBe(false);
    expect(Buffer.from(r1.binary, 'base64')).toEqual(Buffer.from(wasmPayload));
    expect(buildEsp32).toHaveBeenCalledTimes(1);

    // Same code + coreVersion hits cache
    const r2 = await compileSketchWithCache(
      { board: 'esp32_devkit', code },
      { cacheDir, esp32CacheDir, coreVersion: 'esp32-wasm+emcc-7.0.1', buildEsp32 },
    );
    expect(r2.cached).toBe(true);
    expect(r2.hash).toBe(r1.hash);
    expect(buildEsp32).toHaveBeenCalledTimes(1);

    // Upgraded toolchain coreVersion invalidates SHA-256 cache
    const r3 = await compileSketchWithCache(
      { board: 'esp32_devkit', code },
      { cacheDir, esp32CacheDir, coreVersion: 'esp32-wasm+emcc-7.0.2', buildEsp32 },
    );
    expect(r3.cached).toBe(false);
    expect(r3.hash).not.toBe(r1.hash);
    expect(buildEsp32).toHaveBeenCalledTimes(2);

    // Extra files remain rejected; esp32_s3 compiles with its own SHA-256 cache key and blocks S3-only USB headers
    await expect(
      compileSketchWithCache(
        { board: 'esp32_devkit', code, files: { 'extra.h': '#define X 1' } },
        { cacheDir, esp32CacheDir, buildEsp32 },
      ),
    ).rejects.toThrow(/Arquivos extras/i);

    const rS3 = await compileSketchWithCache(
      { board: 'esp32_s3', code },
      { cacheDir, esp32CacheDir, coreVersion: 'esp32-wasm+emcc-7.0.1', buildEsp32 },
    );
    expect(rS3.format).toBe('wasm');
    expect(rS3.cached).toBe(false);
    expect(rS3.hash).not.toBe(r1.hash);
    expect(buildEsp32).toHaveBeenCalledTimes(3);

    await expect(
      compileSketchWithCache(
        { board: 'esp32_s3', code: '#include <USBHID.h>\nvoid setup(){} void loop(){}' },
        { cacheDir, esp32CacheDir, buildEsp32 },
      ),
    ).rejects.toThrow(/ESP32-S3.*USBHID\.h/i);

    await expect(
      compileSketchWithCache(
        { board: 'esp32_devkit', code: '#include "/etc/passwd"\nvoid setup(){}' },
        { cacheDir, esp32CacheDir, buildEsp32 },
      ),
    ).rejects.toThrow(/rejeitada/i);
  });

  it('validates and pre-warms popular libraries (Adafruit_SSD1306, DHT, PubSubClient, ESP32Servo) in SHA-256 cache', async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), 'dycth-lib-cache-'));
    const esp32CacheDir = await mkdtemp(join(tmpdir(), 'dycth-lib-obj-'));
    const libRoot = await mkdtemp(join(tmpdir(), 'dycth-lib-root-'));
    cleanups.push(async () => {
      await rm(cacheDir, { recursive: true, force: true });
      await rm(esp32CacheDir, { recursive: true, force: true });
      await rm(libRoot, { recursive: true, force: true });
    });

    // Missing external library root triggers explicit actionable fallback message
    await expect(
      compileSketchWithCache(
        { board: 'esp32_s3', code: '#include <Adafruit_SSD1306.h>\nvoid setup(){} void loop(){}' },
        { cacheDir, esp32CacheDir, esp32LibraryRoots: [libRoot], buildEsp32: vi.fn() },
      ),
    ).rejects.toThrow(/Adafruit_SSD1306/);

    // Provision external library folders and pre-warm all 4 popular libraries
    await mkdir(join(libRoot, 'Adafruit_SSD1306'), { recursive: true });
    await mkdir(join(libRoot, 'PubSubClient'), { recursive: true });

    const wasmPayload = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    const buildEsp32 = vi.fn(async (_src, opts) => {
      expect(opts.libraries).toEqual([libRoot]);
      return wasmPayload;
    });

    const firstPass = await prewarmPopularLibraries({
      cacheDir,
      esp32CacheDir,
      esp32LibraryRoots: [libRoot],
      coreVersion: 'esp32-wasm+emcc-7.0.1',
      buildEsp32,
    });
    expect(firstPass.skipped).toEqual([]);
    expect(firstPass.warmed).toHaveLength(POPULAR_LIBRARIES.length * 2);
    expect(firstPass.warmed.every((item) => !item.cached)).toBe(true);
    expect(buildEsp32).toHaveBeenCalledTimes(POPULAR_LIBRARIES.length * 2);

    // Second pass serves every library + board directly from SHA-256 cache
    const secondPass = await prewarmPopularLibraries({
      cacheDir,
      esp32CacheDir,
      esp32LibraryRoots: [libRoot],
      coreVersion: 'esp32-wasm+emcc-7.0.1',
      buildEsp32,
    });
    expect(secondPass.skipped).toEqual([]);
    expect(secondPass.warmed.every((item) => item.cached)).toBe(true);
    expect(buildEsp32).toHaveBeenCalledTimes(POPULAR_LIBRARIES.length * 2);
  });

  it('maps ESP32 build timeouts (504), ENOENT (503), and sanitizes server paths on compile errors (422)', async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), 'dycth-esp32-err-'));
    const esp32CacheDir = await mkdtemp(join(tmpdir(), 'dycth-esp32-errobj-'));
    cleanups.push(async () => {
      await rm(cacheDir, { recursive: true, force: true });
      await rm(esp32CacheDir, { recursive: true, force: true });
    });

    await expect(
      compileSketchWithCache(
        { board: 'esp32_devkit', code: 'void setup(){}' },
        {
          cacheDir,
          esp32CacheDir,
          timeoutMs: 5000,
          buildEsp32: async () => {
            throw Object.assign(new Error('timed out'), { timedOut: true });
          },
        },
      ),
    ).rejects.toBeInstanceOf(CompileTimeoutError);

    await expect(
      compileSketchWithCache(
        { board: 'esp32_devkit', code: 'void setup(){}' },
        {
          cacheDir,
          esp32CacheDir,
          buildEsp32: async () => {
            throw Object.assign(new Error('spawn em++ ENOENT'), { code: 'ENOENT' });
          },
        },
      ),
    ).rejects.toMatchObject({ statusCode: 503 });

    try {
      await compileSketchWithCache(
        { board: 'esp32_devkit', code: 'void setup(){ broken(); }' },
        {
          cacheDir,
          esp32CacheDir,
          buildEsp32: async () => {
            throw new Error(`${esp32CacheDir}/sketch.cpp:1:15: error: 'broken' was not declared`);
          },
        },
      );
      expect.unreachable('should have thrown CompileFailedError');
    } catch (err) {
      expect(err).toBeInstanceOf(CompileFailedError);
      expect((err as CompileFailedError).statusCode).toBe(422);
      expect((err as Error).message).not.toContain(esp32CacheDir);
      expect((err as Error).message).toContain("error: 'broken' was not declared");
    }
  });

  it('serves ESP32 capabilities and compiles esp32_devkit over HTTP when toolchain is available', async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), 'dycth-esp32-http-'));
    const wasmBytes = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    const server = createCompileServer({
      cacheDir,
      exec: makeMockExec({ emscripten: true, arduinoCli: true }),
      buildEsp32: async () => wasmBytes,
      cors: parseAllowedOrigins('https://allowed.example', true),
      logger: () => {},
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    cleanups.push(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(cacheDir, { recursive: true, force: true });
    });

    const baseUrl = `http://127.0.0.1:${port}`;
    const caps = (await (await fetch(`${baseUrl}/capabilities`)).json()) as CapabilitiesResponse;
    expect(caps.boards.esp32_devkit.available).toBe(true);
    expect(caps.boards.esp32_s3.available).toBe(true);

    const okRes = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: 'esp32_devkit', code: 'void setup(){} void loop(){}' }),
    });
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { format: string; binary: string; cached: boolean };
    expect(okJson.format).toBe('wasm');
    expect(okJson.cached).toBe(false);
    expect(Buffer.from(okJson.binary, 'base64')).toEqual(Buffer.from(wasmBytes));

    const s3Res = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: 'esp32_s3', code: 'void setup(){} void loop(){}' }),
    });
    expect(s3Res.status).toBe(200);
    const s3Json = (await s3Res.json()) as { format: string; binary: string; cached: boolean };
    expect(s3Json.format).toBe('wasm');
    expect(Buffer.from(s3Json.binary, 'base64')).toEqual(Buffer.from(wasmBytes));

    const s3BadRes = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: 'esp32_s3', code: '#include <USB.h>\nvoid setup(){} void loop(){}' }),
    });
    expect(s3BadRes.status).toBe(400);
  });
});
