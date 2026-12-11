import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CAPABILITIES_TIMEOUT_MS,
  getCapabilitiesUrl,
  getInitialCapabilitiesSnapshot,
  loadCapabilitiesOnce,
  probeCompileCapabilities,
  resetCapabilitiesCache,
  UNCONFIGURED_PROD_REASON,
} from '../compileClient';

describe('compileClient capabilities probing & degradation', () => {
  beforeEach(() => {
    resetCapabilitiesCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('derives capabilities URL from /api/compile or custom base URL', () => {
    expect(getCapabilitiesUrl('/api/compile')).toBe('/api/capabilities');
    expect(getCapabilitiesUrl('https://compile.example/api/compile')).toBe(
      'https://compile.example/api/capabilities',
    );
    expect(getCapabilitiesUrl('https://compile.example/')).toBe('https://compile.example/capabilities');
  });

  it('returns unreachable on HTTP 404 without logging console errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal('fetch', fetchMock);

    const res = await probeCompileCapabilities({ isProd: false });
    expect(res.status).toBe('unreachable');
    if (res.status === 'unreachable') {
      expect(res.reason).toContain('404');
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('returns unreachable on network failure without throwing or logging console errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const res = await probeCompileCapabilities({ isProd: false });
    expect(res.status).toBe('unreachable');
    if (res.status === 'unreachable') {
      expect(res.reason).toMatch(/conectar/i);
    }
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('aborts and returns unreachable when /capabilities exceeds timeout', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const probePromise = probeCompileCapabilities({
      isProd: false,
      timeoutMs: DEFAULT_CAPABILITIES_TIMEOUT_MS,
    });
    await vi.advanceTimersByTimeAsync(DEFAULT_CAPABILITIES_TIMEOUT_MS);

    const res = await probePromise;
    expect(res.status).toBe('unreachable');
    if (res.status === 'unreachable') {
      expect(res.reason).toMatch(/tempo limite/i);
    }
  });

  it('returns ready with per-board capabilities including unavailable boards', async () => {
    const payload = {
      arduinoCliVersion: '1.1.0',
      boards: {
        arduino_uno: { available: true, fqbn: 'arduino:avr:uno', supportsExtraFiles: true },
        esp32_devkit: {
          available: false,
          fqbn: null,
          supportsExtraFiles: false,
          reason: 'Compilação ESP32 indisponível neste servidor.',
        },
      },
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => payload,
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await probeCompileCapabilities({ isProd: false });
    expect(res).toEqual({ status: 'ready', capabilities: payload });
  });

  it('short-circuits to unreachable in production without VITE_COMPILE_API_URL without calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const initial = getInitialCapabilitiesSnapshot(true, '');
    expect(initial).toEqual({
      status: 'unreachable',
      capabilities: null,
      reason: UNCONFIGURED_PROD_REASON,
    });

    const res = await probeCompileCapabilities({ isProd: true, configuredUrl: undefined });
    expect(res).toEqual({ status: 'unreachable', reason: UNCONFIGURED_PROD_REASON });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('queries /capabilities in production when VITE_COMPILE_API_URL is configured', async () => {
    const payload = {
      arduinoCliVersion: '1.1.0',
      boards: { arduino_uno: { available: true, fqbn: 'arduino:avr:uno', supportsExtraFiles: true } },
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => payload,
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await probeCompileCapabilities({
      isProd: true,
      configuredUrl: 'https://compile.example/api/compile',
    });
    expect(res).toEqual({ status: 'ready', capabilities: payload });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://compile.example/api/capabilities',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('caches probe result across repeated calls and retries only when force=true', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          arduinoCliVersion: '1.1.0',
          boards: { arduino_uno: { available: true, fqbn: 'arduino:avr:uno', supportsExtraFiles: true } },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const first = await loadCapabilitiesOnce();
    const second = await loadCapabilitiesOnce();
    expect(first.status).toBe('unreachable');
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const retried = await loadCapabilitiesOnce({ force: true });
    expect(retried.status).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
