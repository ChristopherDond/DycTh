import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAllowedOrigins } from '../compile-service/cors';
import { createCompileServer } from '../compile-service/server';
import { probeCapabilities } from '../core/compiler';
import type { CapabilitiesResponse } from '../core/types';

const MOCK_CAPS: CapabilitiesResponse = {
  arduinoCliVersion: '1.0.0-mock',
  boards: {
    arduino_uno: { available: true, fqbn: 'arduino:avr:uno', coreVersion: '1.8.6', supportsExtraFiles: true },
    arduino_nano: { available: true, fqbn: 'arduino:avr:nano', coreVersion: '1.8.6', supportsExtraFiles: true },
    arduino_mega: { available: true, fqbn: 'arduino:avr:mega', coreVersion: '1.8.6', supportsExtraFiles: true },
    rpi_pico: { available: false, fqbn: 'rp2040:rp2040:rpipico', supportsExtraFiles: true, reason: 'Core "rp2040:rp2040" não instalado neste servidor.' },
    rpi_pico_w: { available: false, fqbn: 'rp2040:rp2040:rpipicow', supportsExtraFiles: true, reason: 'Core "rp2040:rp2040" não instalado neste servidor.' },
    esp32_devkit: { available: false, fqbn: null, supportsExtraFiles: false, reason: 'Compilação ESP32 indisponível neste servidor; use um preset ou carregue um .wasm.' },
    esp32_s3: { available: false, fqbn: null, supportsExtraFiles: false, reason: 'Compilação ESP32-S3 indisponível neste servidor; use um preset ou carregue um .wasm.' },
  },
};

describe('server/compile-service HTTP API', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()!();
  });

  async function startServer(overrides: Parameters<typeof createCompileServer>[0] = {}) {
    const cacheDir = await mkdtemp(join(tmpdir(), 'dycth-srv-test-'));
    const logs: Record<string, unknown>[] = [];
    const server = createCompileServer({
      cacheDir,
      probeFn: async () => MOCK_CAPS,
      compilers: {
        arduino_uno: async () => ({ binary: ':00000001FF\n', format: 'hex', stdout: 'OK' }),
      },
      cors: parseAllowedOrigins('https://allowed.example', true),
      logger: (e) => logs.push(e),
      ...overrides,
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    cleanups.push(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(cacheDir, { recursive: true, force: true });
    });
    return { baseUrl: `http://127.0.0.1:${port}`, logs };
  }

  it('serves /healthz, /capabilities, and compiles + caches valid AVR code without logging source', async () => {
    const { baseUrl, logs } = await startServer();

    const health = await fetch(`${baseUrl}/healthz`);
    expect(health.status).toBe(200);
    expect((await health.json() as { ok: boolean }).ok).toBe(true);

    const caps = await fetch(`${baseUrl}/capabilities`);
    expect(caps.status).toBe(200);
    const capsJson = (await caps.json()) as CapabilitiesResponse;
    expect(capsJson.boards.arduino_uno.available).toBe(true);
    expect(capsJson.boards.esp32_devkit.available).toBe(false);

    const secretMarker = 'UNIQUE_USER_CODE_MARKER_12345';
    const body = JSON.stringify({ board: 'arduino_uno', code: `// ${secretMarker}\nvoid setup(){} void loop(){}` });

    const r1 = await fetch(`${baseUrl}/api/compile`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    expect(r1.status).toBe(200);
    const j1 = (await r1.json()) as { hex: string; cached: boolean };
    expect(j1.hex).toContain(':00000001FF');
    expect(j1.cached).toBe(false);

    const r2 = await fetch(`${baseUrl}/api/compile`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    const j2 = (await r2.json()) as { cached: boolean };
    expect(j2.cached).toBe(true);

    expect(JSON.stringify(logs)).not.toContain(secretMarker);
  });

  it('enforces Content-Type (415), body size (413), ESP32/unavailable board (400), and malicious includes (400)', async () => {
    const { baseUrl } = await startServer({ maxBodyBytes: 1024 });

    expect((await fetch(`${baseUrl}/api/compile`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status).toBe(415);

    expect(
      (await fetch(`${baseUrl}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'arduino_uno', code: 'a'.repeat(2048) }),
      })).status,
    ).toBe(413);

    expect(
      (await fetch(`${baseUrl}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'esp32_devkit', code: 'void setup(){}' }),
      })).status,
    ).toBe(400);

    expect(
      (await fetch(`${baseUrl}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'arduino_uno', code: '#include "/etc/passwd"\nvoid setup(){}' }),
      })).status,
    ).toBe(400);
  });

  it('enforces CORS allowlist (never "*" in production) and handles OPTIONS preflight', async () => {
    expect(parseAllowedOrigins('*,https://ok.example', true).allowedOrigins).toEqual(['https://ok.example']);
    const { baseUrl } = await startServer();

    const preflight = await fetch(`${baseUrl}/api/compile`, { method: 'OPTIONS', headers: { Origin: 'https://allowed.example' } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('https://allowed.example');

    const denied = await fetch(`${baseUrl}/healthz`, { headers: { Origin: 'https://evil.example' } });
    expect(denied.status).toBe(403);
  });

  it('enforces queue concurrency (503 when full) and per-IP rate limit (429)', async () => {
    let releaseJob!: () => void;
    const gate = new Promise<void>((r) => { releaseJob = r; });

    const { baseUrl } = await startServer({
      concurrency: 1,
      maxQueued: 0,
      rateLimitMax: 2,
      compilers: {
        arduino_uno: async () => {
          await gate;
          return { binary: ':00000001FF', format: 'hex', stdout: '' };
        },
      },
    });

    const p1 = fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: 'arduino_uno', code: 'void setup(){/*1*/}' }),
    });
    await new Promise((r) => setTimeout(r, 25));

    const r2 = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: 'arduino_uno', code: 'void setup(){/*2*/}' }),
    });
    expect(r2.status).toBe(503);

    const r3 = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: 'arduino_uno', code: 'void setup(){/*3*/}' }),
    });
    expect(r3.status).toBe(429);
    expect(Number(r3.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    releaseJob();
    expect((await p1).status).toBe(200);
  });

  it('probeCapabilities degrades gracefully when arduino-cli is absent or only partial cores exist', async () => {
    const missing = await probeCapabilities(async () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); });
    expect(missing.arduinoCliVersion).toBeNull();
    expect(missing.boards.arduino_uno.available).toBe(false);
    expect(missing.boards.rpi_pico.available).toBe(false);
    expect(missing.boards.esp32_devkit.available).toBe(false);

    const partial = await probeCapabilities(async (_cmd, args) => {
      if (args[0] === 'version') return { stdout: JSON.stringify({ VersionString: '1.1.0' }), stderr: '' };
      return { stdout: JSON.stringify([{ id: 'arduino:avr', installed_version: '1.8.6' }]), stderr: '' };
    });
    expect(partial.arduinoCliVersion).toBe('1.1.0');
    expect(partial.boards.arduino_uno.available).toBe(true);
    expect(partial.boards.arduino_mega.available).toBe(true);
    expect(partial.boards.rpi_pico.available).toBe(false);
    expect(partial.boards.esp32_devkit.available).toBe(false);
  });
});
