import type { McuBoardType } from './mcu/types';

export type CompiledBoardType = Exclude<McuBoardType, 'rpi_sbc'>;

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

export function getCompileApiUrl(): string {
  const configured = import.meta.env.VITE_COMPILE_API_URL as string | undefined;
  return configured && configured.trim().length > 0 ? configured.trim() : '/api/compile';
}

export function getCapabilitiesUrl(compileUrl = getCompileApiUrl()): string {
  if (compileUrl.endsWith('/api/compile')) {
    return `${compileUrl.slice(0, -'/api/compile'.length)}/api/capabilities`;
  }
  return `${compileUrl.replace(/\/+$/, '')}/capabilities`;
}

export async function fetchCapabilities(
  signal?: AbortSignal,
  compileUrl = getCompileApiUrl(),
): Promise<CompileCapabilities | null> {
  try {
    const res = await fetch(getCapabilitiesUrl(compileUrl), { method: 'GET', signal });
    if (!res.ok) return null;
    return (await res.json()) as CompileCapabilities;
  } catch {
    return null;
  }
}

export function mapHttpCompileError(status: number, serverError?: string): string {
  switch (status) {
    case 413:
      return serverError ?? 'Código muito grande (limite de 256 KB). Reduza o tamanho do sketch ou dos arquivos extras.';
    case 429:
      return serverError ?? 'Muitas compilações em sequência. Aguarde alguns segundos e tente novamente.';
    case 503:
      return serverError ?? 'Servidor de compilação ocupado ou indisponível no momento. Tente novamente em instantes.';
    case 504:
      return serverError ?? 'A compilação excedeu o tempo limite. Verifique se o código é muito grande e tente novamente.';
    default:
      return serverError ?? `Erro HTTP ${status} ao compilar.`;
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
      return { ok: false, aborted: true, message: 'Compilação cancelada.' };
    }
    return {
      ok: false,
      message: 'Não foi possível conectar ao serviço de compilação. Verifique sua rede ou use um preset pronto.',
    };
  }
}
