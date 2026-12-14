import { tr } from '../i18n';
import type { McuBoardType } from './mcu/types';

export type CompiledBoardType = Exclude<McuBoardType, 'rpi_sbc'>;

export type CapabilitiesStatus = 'loading' | 'ready' | 'unreachable';

export interface BoardCapability {
  available: boolean;
  fqbn: string | null;
  coreVersion?: string;
  supportsExtraFiles?: boolean;
  reason?: string;
}

export interface CompileCapabilities {
  arduinoCliVersion: string | null;
  boards: Partial<Record<CompiledBoardType, BoardCapability>>;
  libraries?: string[];
}

export type CapabilitiesProbeResult =
  | { status: 'ready'; capabilities: CompileCapabilities }
  | { status: 'unreachable'; reason: string };

export interface ProbeCapabilitiesOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  compileUrl?: string;
  isProd?: boolean;
  configuredUrl?: string;
}

export interface CompileClientResult {
  ok: true;
  binary: string;
  format: 'hex' | 'uf2' | 'bin' | 'wasm';
  cached: boolean;
  stdout: string;
}

export interface CompileClientError {
  ok: false;
  aborted?: boolean;
  message: string;
}

export const DEFAULT_CAPABILITIES_TIMEOUT_MS = 4000;
export const UNCONFIGURED_PROD_REASON = 'VITE_COMPILE_API_URL não configurada para o build de produção.';

export function isCompilerUnconfiguredInProd(
  isProd = Boolean(import.meta.env.PROD),
  configuredUrl = import.meta.env.VITE_COMPILE_API_URL as string | undefined,
): boolean {
  return isProd && !(typeof configuredUrl === 'string' && configuredUrl.trim().length > 0);
}

export function getCompileApiUrl(configuredUrl?: string): string {
  const raw =
    configuredUrl !== undefined
      ? configuredUrl
      : (import.meta.env.VITE_COMPILE_API_URL as string | undefined);
  return raw && raw.trim().length > 0 ? raw.trim() : '/api/compile';
}

export function getCapabilitiesUrl(compileUrl = getCompileApiUrl()): string {
  if (compileUrl.endsWith('/api/compile')) {
    return `${compileUrl.slice(0, -'/api/compile'.length)}/api/capabilities`;
  }
  return `${compileUrl.replace(/\/+$/, '')}/capabilities`;
}

export async function probeCompileCapabilities(
  options: ProbeCapabilitiesOptions = {},
): Promise<CapabilitiesProbeResult> {
  if (isCompilerUnconfiguredInProd(options.isProd, options.configuredUrl)) {
    return {
      status: 'unreachable',
      reason: tr(
        UNCONFIGURED_PROD_REASON,
        'VITE_COMPILE_API_URL is not configured for the production build.',
      ),
    };
  }

  if (options.signal?.aborted) {
    return {
      status: 'unreachable',
      reason: tr('Consulta de capacidades cancelada.', 'Capabilities probe cancelled.'),
    };
  }

  const compileUrl = options.compileUrl ?? getCompileApiUrl(options.configuredUrl);
  const timeoutMs = options.timeoutMs ?? DEFAULT_CAPABILITIES_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(getCapabilitiesUrl(compileUrl), {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        status: 'unreachable',
        reason: tr(
          `Serviço de compilação respondeu com HTTP ${res.status}.`,
          `Compile service responded with HTTP ${res.status}.`,
        ),
      };
    }

    let data: Partial<CompileCapabilities> | null = null;
    try {
      data = (await res.json()) as Partial<CompileCapabilities> | null;
    } catch {
      return {
        status: 'unreachable',
        reason: tr(
          'Resposta inválida ao consultar o serviço de compilação.',
          'Invalid response when querying the compile service.',
        ),
      };
    }

    if (!data || typeof data !== 'object' || !data.boards || typeof data.boards !== 'object') {
      return {
        status: 'unreachable',
        reason: tr(
          'Resposta inválida ao consultar o serviço de compilação.',
          'Invalid response when querying the compile service.',
        ),
      };
    }

    return {
      status: 'ready',
      capabilities: {
        arduinoCliVersion: data.arduinoCliVersion ?? null,
        boards: data.boards,
        ...(Array.isArray(data.libraries) ? { libraries: data.libraries } : {}),
      },
    };
  } catch {
    if (timedOut) {
      const secs = Math.max(1, Math.round(timeoutMs / 1000));
      return {
        status: 'unreachable',
        reason: tr(
          `Tempo limite (${secs} s) ao consultar o serviço de compilação.`,
          `Timed out (${secs} s) querying the compile service.`,
        ),
      };
    }
    if (options.signal?.aborted) {
      return {
        status: 'unreachable',
        reason: tr('Consulta de capacidades cancelada.', 'Capabilities probe cancelled.'),
      };
    }
    return {
      status: 'unreachable',
      reason: tr(
        'Não foi possível conectar ao serviço de compilação.',
        'Could not connect to the compile service.',
      ),
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

let cachedProbe: CapabilitiesProbeResult | null = null;
let inFlightProbe: Promise<CapabilitiesProbeResult> | null = null;

export function resetCapabilitiesCache(): void {
  cachedProbe = null;
  inFlightProbe = null;
}

export function getInitialCapabilitiesSnapshot(
  isProd = Boolean(import.meta.env.PROD),
  configuredUrl = import.meta.env.VITE_COMPILE_API_URL as string | undefined,
): { status: CapabilitiesStatus; capabilities: CompileCapabilities | null; reason: string | null } {
  if (isCompilerUnconfiguredInProd(isProd, configuredUrl)) {
    return {
      status: 'unreachable',
      capabilities: null,
      reason: tr(
        UNCONFIGURED_PROD_REASON,
        'VITE_COMPILE_API_URL is not configured for the production build.',
      ),
    };
  }
  if (cachedProbe?.status === 'ready') {
    return { status: 'ready', capabilities: cachedProbe.capabilities, reason: null };
  }
  if (cachedProbe?.status === 'unreachable') {
    return { status: 'unreachable', capabilities: null, reason: cachedProbe.reason };
  }
  return { status: 'loading', capabilities: null, reason: null };
}

/**
 * Probes /capabilities at most once per session unless force=true (e.g. "Tentar novamente").
 * Shared across StrictMode remounts and tab switches to avoid repeated console/network errors.
 */
export async function loadCapabilitiesOnce(
  options: { force?: boolean; timeoutMs?: number } = {},
): Promise<CapabilitiesProbeResult> {
  if (options.force) {
    cachedProbe = null;
    inFlightProbe = null;
  } else if (cachedProbe) {
    return cachedProbe;
  }

  if (!inFlightProbe) {
    const probe = probeCompileCapabilities({ timeoutMs: options.timeoutMs }).then((result) => {
      cachedProbe = result;
      if (inFlightProbe === probe) inFlightProbe = null;
      return result;
    });
    inFlightProbe = probe;
  }

  return inFlightProbe;
}

export async function fetchCapabilities(
  signal?: AbortSignal,
  compileUrl = getCompileApiUrl(),
): Promise<CompileCapabilities | null> {
  const result = await probeCompileCapabilities({ signal, compileUrl });
  return result.status === 'ready' ? result.capabilities : null;
}

export function mapHttpCompileError(status: number, serverError?: string): string {
  switch (status) {
    case 413:
      return (
        serverError ??
        tr(
          'Código muito grande (limite de 256 KB). Reduza o tamanho do sketch ou dos arquivos extras.',
          'Code too large (256 KB limit). Reduce sketch or extra files size.',
        )
      );
    case 429:
      return (
        serverError ??
        tr(
          'Muitas compilações em sequência. Aguarde alguns segundos e tente novamente.',
          'Too many compilations in a row. Wait a few seconds and try again.',
        )
      );
    case 503:
      return (
        serverError ??
        tr(
          'Servidor de compilação ocupado ou indisponível no momento. Tente novamente em instantes.',
          'Compile server is busy or unavailable right now. Please try again shortly.',
        )
      );
    case 504:
      return (
        serverError ??
        tr(
          'A compilação excedeu o tempo limite. Verifique se o código é muito grande e tente novamente.',
          'Compilation timed out. Check if the code is too large and try again.',
        )
      );
    default:
      return serverError ?? tr(`Erro HTTP ${status} ao compilar.`, `HTTP ${status} error while compiling.`);
  }
}

export async function compileSketchRemote(
  payload: { board: CompiledBoardType; code: string; files?: Record<string, string> },
  signal?: AbortSignal,
  compileUrl = getCompileApiUrl(),
): Promise<CompileClientResult | CompileClientError> {
  try {
    const res = await fetch(compileUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    let data: {
      binary?: string;
      hex?: string;
      format?: 'hex' | 'uf2' | 'bin' | 'wasm';
      stdout?: string;
      cached?: boolean;
      error?: string;
    } = {};
    try {
      data = (await res.json()) as typeof data;
    } catch {
      // Non-JSON proxy error body
    }
    const binary = data.binary ?? data.hex;
    if (!res.ok || !binary) {
      return { ok: false, message: mapHttpCompileError(res.status, data.error) };
    }
    return {
      ok: true,
      binary,
      format: data.format ?? 'hex',
      cached: Boolean(data.cached),
      stdout: data.stdout ?? '',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, aborted: true, message: tr('Compilação cancelada.', 'Compilation cancelled.') };
    }
    return {
      ok: false,
      message: tr(
        'Não foi possível conectar ao serviço de compilação. Verifique sua rede ou use um preset pronto.',
        'Could not connect to the compile service. Check your network or use a built-in preset.',
      ),
    };
  }
}
