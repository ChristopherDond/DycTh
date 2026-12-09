import type { ServerResponse } from 'node:http';

export interface CorsConfig {
  allowedOrigins: string[];
  isProduction: boolean;
}

export function parseAllowedOrigins(raw: string | undefined, isProduction: boolean): CorsConfig {
  const list = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !(isProduction && s === '*'));
  return { allowedOrigins: list, isProduction };
}

/**
 * Applies CORS headers strictly from allowlist. Returns false if an Origin header was sent and is not permitted.
 */
export function applyCors(origin: string | undefined, res: ServerResponse, config: CorsConfig): boolean {
  if (!origin) return true;

  const allowed =
    (!config.isProduction && config.allowedOrigins.length === 0) ||
    config.allowedOrigins.includes(origin);

  if (!allowed) return false;

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}
