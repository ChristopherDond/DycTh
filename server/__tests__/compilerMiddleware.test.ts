import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { compileSketchWithCache } from '../compilerMiddleware';

describe('compileSketchWithCache (multi-board + SHA-256 cache)', () => {
  it('compiles uno, rpi_pico, and esp32_devkit and serves subsequent builds from SHA-256 cache', async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), 'dycth-test-cache-'));
    try {
      const unoRunner = vi.fn(async () => ({ binary: ':00000001FF', format: 'hex' as const, stdout: 'avr ok' }));
      const picoRunner = vi.fn(async () => ({ binary: 'VUYy', format: 'uf2' as const, stdout: 'pico ok' }));
      const espRunner = vi.fn(async () => ({ binary: 'AGFzbQE=', format: 'wasm' as const, stdout: 'esp ok' }));

      const r1 = await compileSketchWithCache(
        { code: 'void setup(){} void loop(){}', board: 'arduino_uno' },
        { cacheDir, compilers: { arduino_uno: unoRunner, rpi_pico: picoRunner, esp32_devkit: espRunner } },
      );
      expect(r1.cached).toBe(false);
      expect(r1.format).toBe('hex');
      expect(r1.binary).toBe(':00000001FF');
      expect(unoRunner).toHaveBeenCalledTimes(1);

      // Identical source hits SHA-256 cache without invoking compiler again
      const r2 = await compileSketchWithCache(
        { code: 'void setup(){} void loop(){}', board: 'arduino_uno' },
        { cacheDir, compilers: { arduino_uno: unoRunner, rpi_pico: picoRunner, esp32_devkit: espRunner } },
      );
      expect(r2.cached).toBe(true);
      expect(r2.hash).toBe(r1.hash);
      expect(unoRunner).toHaveBeenCalledTimes(1);

      const rPico = await compileSketchWithCache(
        { code: 'void setup(){} void loop(){}', board: 'rpi_pico' },
        { cacheDir, compilers: { arduino_uno: unoRunner, rpi_pico: picoRunner, esp32_devkit: espRunner } },
      );
      expect(rPico.format).toBe('uf2');
      expect(rPico.cached).toBe(false);

      const rEsp = await compileSketchWithCache(
        { code: 'void setup(){} void loop(){}', board: 'esp32_devkit' },
        { cacheDir, compilers: { arduino_uno: unoRunner, rpi_pico: picoRunner, esp32_devkit: espRunner } },
      );
      expect(rEsp.format).toBe('wasm');
      expect(rEsp.cached).toBe(false);

      // E6 boards use independent SHA-256 cache entries per board target
      const nanoRunner = vi.fn(async () => ({ binary: ':00000001FF', format: 'hex' as const, stdout: 'nano ok' }));
      const megaRunner = vi.fn(async () => ({ binary: ':00000001FF', format: 'hex' as const, stdout: 'mega ok' }));
      const picoWRunner = vi.fn(async () => ({ binary: 'VUYy', format: 'uf2' as const, stdout: 'picow ok' }));
      const s3Runner = vi.fn(async () => ({ binary: 'AGFzbQE=', format: 'wasm' as const, stdout: 's3 ok' }));
      const e6Compilers = {
        arduino_nano: nanoRunner,
        arduino_mega: megaRunner,
        rpi_pico_w: picoWRunner,
        esp32_s3: s3Runner,
      };
      const rNano = await compileSketchWithCache({ code: 'void setup(){} void loop(){}', board: 'arduino_nano' }, { cacheDir, compilers: e6Compilers });
      const rMega = await compileSketchWithCache({ code: 'void setup(){} void loop(){}', board: 'arduino_mega' }, { cacheDir, compilers: e6Compilers });
      const rPicoW = await compileSketchWithCache({ code: 'void setup(){} void loop(){}', board: 'rpi_pico_w' }, { cacheDir, compilers: e6Compilers });
      const rS3 = await compileSketchWithCache({ code: 'void setup(){} void loop(){}', board: 'esp32_s3' }, { cacheDir, compilers: e6Compilers });
      expect(rNano.hash).not.toBe(r1.hash);
      expect(rMega.hash).not.toBe(rNano.hash);
      expect(rPicoW.format).toBe('uf2');
      expect(rS3.format).toBe('wasm');

      // Multi-file compilation (.ino + .h) invalidates SHA-256 cache on header edits and blocks traversal
      const mfRunner = vi.fn(async (_c: string, files?: Record<string, string>) => ({
        binary: `:00000001FF:${Object.keys(files ?? {}).join(',')}`,
        format: 'hex' as const,
        stdout: 'multi ok',
      }));
      const mf1 = await compileSketchWithCache(
        { code: '#include "cfg.h"\nvoid setup(){}', board: 'arduino_uno', files: { 'cfg.h': '#define X 1' } },
        { cacheDir, compilers: { arduino_uno: mfRunner } },
      );
      const mf2 = await compileSketchWithCache(
        { code: '#include "cfg.h"\nvoid setup(){}', board: 'arduino_uno', files: { 'cfg.h': '#define X 2' } },
        { cacheDir, compilers: { arduino_uno: mfRunner } },
      );
      expect(mf1.hash).not.toBe(mf2.hash);
      expect(mfRunner).toHaveBeenCalledTimes(2);

      await expect(
        compileSketchWithCache(
          { code: 'void setup(){}', board: 'arduino_uno', files: { '../evil.h': 'bad' } },
          { cacheDir, compilers: { arduino_uno: mfRunner } },
        ),
      ).rejects.toThrow(/inválido/i);
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
});
