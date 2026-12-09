/** Computes lowercase hex SHA-256 of a UTF-8 string using Web Crypto (works in browser and Node 20+). */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Deterministic SHA-256 over main sketch code + optional extra files (sorted by filename). */
export function computeSourceHash(code: string, files?: Record<string, string>): Promise<string> {
  if (!files || Object.keys(files).length === 0) return sha256Hex(code);
  const parts = [`__main__\0${code}`];
  for (const name of Object.keys(files).sort()) {
    parts.push(`${name}\0${files[name]}`);
  }
  return sha256Hex(parts.join('\0\0'));
}

/**
 * Returns true when the editor code differs from the binary currently loaded on the MCU.
 */
export function isMcuCodeDirty(params: {
  code: string;
  currentCodeHash: string | null;
  sourceHash?: string;
  presetSource?: string;
}): boolean {
  const { code, currentCodeHash, sourceHash, presetSource } = params;
  if (sourceHash) {
    return currentCodeHash !== null && currentCodeHash !== sourceHash;
  }
  if (presetSource !== undefined) {
    return code !== presetSource;
  }
  return code.trim().length > 0;
}
