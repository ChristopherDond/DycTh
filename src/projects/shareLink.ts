import { validateProject } from './projectSchema';
import type { SimProject } from './projectStore';

export const SHARE_HASH_PREFIX = '#p=';
export const MAX_SHARE_PAYLOAD_CHARS = 8192;

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64u: string): Uint8Array {
  const pad = (4 - (b64u.length % 4)) % 4;
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function compressBytes(raw: Uint8Array): Promise<{ compressed: boolean; data: Uint8Array }> {
  if (typeof CompressionStream === 'undefined') {
    return { compressed: false, data: raw };
  }
  const stream = new Blob([raw as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const buf = await new Response(stream).arrayBuffer();
  return { compressed: true, data: new Uint8Array(buf) };
}

async function decompressBytes(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream indisponível neste navegador.');
  }
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

export function stripProjectForShare(project: SimProject): Record<string, unknown> {
  return {
    schemaVersion: 2,
    id: project.id,
    name: project.name,
    description: project.description,
    viewMode: project.viewMode,
    arenaConfig: project.arenaConfig,
    ...(project.ambientTempC !== undefined ? { ambientTempC: project.ambientTempC } : {}),
    wires: project.wires,
    components: project.components.map((c) => {
      if (!c.props) return c;
      const { hexOrBin: _hex, binaryHash: _bh, ...restProps } = c.props;
      return { ...c, props: restProps };
    }),
  };
}

export async function encodeProjectShareFragment(
  project: SimProject,
): Promise<{ ok: true; fragment: string } | { ok: false; error: string }> {
  const minimal = stripProjectForShare(project);
  const json = JSON.stringify(minimal);
  const raw = new TextEncoder().encode(json);
  const { compressed, data } = await compressBytes(raw);
  const prefix = compressed ? 'z.' : 'u.';
  const fragment = `${SHARE_HASH_PREFIX}${prefix}${toBase64Url(data)}`;
  if (fragment.length > MAX_SHARE_PAYLOAD_CHARS) {
    return {
      ok: false,
      error: `Projeto muito grande para link (${fragment.length} > ${MAX_SHARE_PAYLOAD_CHARS} caracteres). Use "Exportar .json".`,
    };
  }
  return { ok: true, fragment };
}

export async function decodeProjectShareFragment(
  hash: string,
): Promise<{ ok: true; project: SimProject } | { ok: false; error: string }> {
  if (!hash.startsWith(SHARE_HASH_PREFIX)) {
    return { ok: false, error: 'Fragmento de compartilhamento inválido.' };
  }
  const body = hash.slice(SHARE_HASH_PREFIX.length);
  if (body.length > MAX_SHARE_PAYLOAD_CHARS) {
    return { ok: false, error: 'Link compartilhável excede o limite máximo permitido.' };
  }
  try {
    let rawBytes: Uint8Array;
    if (body.startsWith('z.')) {
      rawBytes = await decompressBytes(fromBase64Url(body.slice(2)));
    } else if (body.startsWith('u.')) {
      rawBytes = fromBase64Url(body.slice(2));
    } else {
      rawBytes = await decompressBytes(fromBase64Url(body));
    }
    const jsonText = new TextDecoder().decode(rawBytes);
    const parsed: unknown = JSON.parse(jsonText);
    const validated = validateProject(parsed);
    if (!validated.ok) {
      return { ok: false, error: validated.issues[0]?.message ?? 'Projeto inválido no link.' };
    }
    return { ok: true, project: validated.project };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Não foi possível decodificar o link do projeto.',
    };
  }
}
