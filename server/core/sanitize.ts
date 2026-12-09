import { z } from 'zod';

export const COMPILE_LIMITS = {
  maxBodyBytes: 256 * 1024,
  maxCodeBytes: 128 * 1024,
  maxExtraFiles: 16,
  maxExtraFileBytes: 64 * 1024,
  maxTotalExtraBytes: 192 * 1024,
} as const;

const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}\.(h|hpp|c|cpp|ino)$/;
const INCLUDE_DIRECTIVE_RE = /^\s*#\s*(?:include|include_next|embed)\s*([<"])([^>"\r\n]+)[>"]/gm;

export class ValidationError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = statusCode;
  }
}

export const compileRequestSchema = z.object({
  board: z
    .enum(['arduino_uno', 'arduino_nano', 'arduino_mega', 'rpi_pico', 'rpi_pico_w', 'esp32_devkit', 'esp32_s3'])
    .default('arduino_uno'),
  code: z
    .string()
    .min(1, 'O código-fonte não pode estar vazio.')
    .refine((s) => Buffer.byteLength(s, 'utf8') <= COMPILE_LIMITS.maxCodeBytes, 'Código principal excede 128 KB.'),
  files: z.record(z.string(), z.string()).optional(),
});

/** Rejects dangerous #include / #include_next / #embed paths that could read host files. */
export function validateSourceCode(code: string, filename = 'sketch.ino'): void {
  INCLUDE_DIRECTIVE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INCLUDE_DIRECTIVE_RE.exec(code)) !== null) {
    const target = match[2].trim();
    if (
      target.startsWith('/') ||
      target.startsWith('\\') ||
      /^[a-zA-Z]:[\\/]/.test(target) ||
      target.includes('..') ||
      /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target) ||
      target.includes('\0')
    ) {
      throw new ValidationError(
        `Diretiva #include rejeitada em "${filename}": caminho não permitido ("${target}").`,
        400,
      );
    }
  }
}

/** Validates extra sketch files (no sketch.ino overwrite, safe filenames, size limits, safe includes). */
export function sanitizeExtraFiles(files?: Record<string, string>): Record<string, string> {
  if (!files) return {};
  const entries = Object.entries(files);
  if (entries.length > COMPILE_LIMITS.maxExtraFiles) {
    throw new ValidationError(`Máximo de ${COMPILE_LIMITS.maxExtraFiles} arquivos extras permitidos.`, 400);
  }

  let totalBytes = 0;
  const clean: Record<string, string> = {};

  for (const [name, content] of entries) {
    if (name.toLowerCase() === 'sketch.ino') {
      throw new ValidationError('Arquivo extra não pode se chamar "sketch.ino".', 400);
    }
    if (!SAFE_FILENAME_RE.test(name) || name.includes('..')) {
      throw new ValidationError(
        `Nome de arquivo auxiliar inválido: "${name}". Use letras, números, ".", "_" ou "-" com extensão .h/.hpp/.c/.cpp/.ino.`,
        400,
      );
    }
    if (typeof content !== 'string') {
      throw new ValidationError(`Conteúdo inválido para o arquivo "${name}".`, 400);
    }
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > COMPILE_LIMITS.maxExtraFileBytes) {
      throw new ValidationError(`Arquivo "${name}" excede o limite de 64 KB.`, 400);
    }
    totalBytes += bytes;
    if (totalBytes > COMPILE_LIMITS.maxTotalExtraBytes) {
      throw new ValidationError('Tamanho total dos arquivos extras excede 192 KB.', 400);
    }
    validateSourceCode(content, name);
    clean[name] = content;
  }

  return clean;
}

/** Removes absolute server paths (Unix & Windows) from compiler stderr before returning to clients. */
export function sanitizeStderr(stderr: string, workDir?: string): string {
  let out = stderr;
  if (workDir) {
    const escaped = workDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped + '[\\\\/]?', 'gi'), '');
    const posix = workDir.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(posix + '/?', 'gi'), '');
  }
  out = out.replace(/[a-zA-Z]:[\\/][^\s:'"]+[\\/](?=[^\s:'"]+)/g, '<host>/');
  out = out.replace(/(^|[\s:'"(])\/(?:tmp|var|etc|home|root|usr|opt|srv|app|private)\/[^\s:'")]*/g, '$1<host>');
  return out.trim();
}
