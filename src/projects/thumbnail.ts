import { COMPONENT_CATALOG, type ComponentType } from '../catalog/components';
import { getLocale, type Locale, tr } from '../i18n';
import type { SimProject } from './projectStore';

export const THUMBNAIL_WIDTH = 320;
export const THUMBNAIL_HEIGHT = 200;

const RASTER_THUMBNAIL_RE = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Computes a centered cover crop from source dimensions into target dimensions. */
export function computeCoverCrop(srcW: number, srcH: number, dstW: number, dstH: number): CropRect {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, srcW), sh: Math.max(0, srcH) };
  }
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  if (srcAspect > dstAspect) {
    const sw = srcH * dstAspect;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / dstAspect;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

export function isValidThumbnailDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 300_000 && RASTER_THUMBNAIL_RE.test(value);
}

/**
 * Downscales an HTMLCanvasElement (e.g. WebGL canvas right after gl.render)
 * into a ~320x200 WebP (or JPEG fallback) data URL.
 */
export function resizeCanvasToThumbnail(
  source: HTMLCanvasElement,
  width = THUMBNAIL_WIDTH,
  height = THUMBNAIL_HEIGHT,
): string | null {
  if (typeof document === 'undefined' || source.width <= 0 || source.height <= 0) {
    return null;
  }
  try {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, width, height);

    const crop = computeCoverCrop(source.width, source.height, width, height);
    ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);

    const webp = out.toDataURL('image/webp', 0.8);
    if (webp.startsWith('data:image/webp;base64,')) return webp;

    const jpeg = out.toDataURL('image/jpeg', 0.82);
    if (jpeg.startsWith('data:image/jpeg;base64,')) return jpeg;

    return null;
  } catch {
    return null;
  }
}

export interface PrimaryBoardInfo {
  label: string;
  count: number;
  type: ComponentType | null;
}

/** Identifies the main MCU/SBC board in a project from the component catalog. */
export function getPrimaryBoardInfo(
  project: Pick<SimProject, 'components'>,
  locale: Locale = getLocale(),
): PrimaryBoardInfo {
  const mcus = project.components.filter((c) => COMPONENT_CATALOG[c.type]?.category === 'mcu');
  if (mcus.length === 0) {
    return { label: tr('Sem placa', 'No board', locale), count: 0, type: null };
  }
  const primary = mcus[0];
  const baseName = COMPONENT_CATALOG[primary.type].name.replace(/\s*\([^)]*\)\s*$/, '');
  const label = mcus.length > 1 ? `${baseName} (+${mcus.length - 1})` : baseName;
  return { label, count: mcus.length, type: primary.type };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BOARD_ACCENTS: Partial<Record<ComponentType, string>> = {
  arduino_uno: '#0284c7',
  arduino_nano: '#0369a1',
  arduino_mega: '#0d9488',
  rpi_pico: '#16a34a',
  rpi_pico_w: '#15803d',
  esp32_devkit: '#7c3aed',
  esp32_s3: '#9333ea',
  rpi_sbc: '#db2777',
};

/** Generates a lightweight deterministic SVG placeholder data URL when a project has no thumbnail yet. */
export function createProjectPlaceholderThumbnail(
  project: Pick<SimProject, 'name' | 'components' | 'wires' | 'viewMode'>,
  locale: Locale = getLocale(),
): string {
  const board = getPrimaryBoardInfo(project, locale);
  const accent = (board.type && BOARD_ACCENTS[board.type]) || '#38bdf8';
  const modeLabel =
    project.viewMode === 'obstacles'
      ? tr('Arena Obstáculos', 'Obstacle Arena', locale)
      : project.viewMode === 'line-track'
        ? tr('Seguidor de Linha', 'Line Follower', locale)
        : tr('Bancada 3D', '3D Workbench', locale);
  const partsCount = project.components.length;
  const wiresCount = project.wires.length;
  const stats =
    locale === 'en'
      ? `${partsCount} ${partsCount === 1 ? 'part' : 'parts'} · ${wiresCount} ${wiresCount === 1 ? 'wire' : 'wires'}`
      : `${partsCount} ${partsCount === 1 ? 'peça' : 'peças'} · ${wiresCount} ${wiresCount === 1 ? 'fio' : 'fios'}`;

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" viewBox="0 0 ${THUMBNAIL_WIDTH} ${THUMBNAIL_HEIGHT}">`,
    '<defs>',
    '<pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">',
    '<path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1e293b" stroke-width="1"/>',
    '</pattern>',
    '</defs>',
    `<rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="#0b1120"/>`,
    `<rect width="${THUMBNAIL_WIDTH}" height="${THUMBNAIL_HEIGHT}" fill="url(#g)"/>`,
    `<rect x="22" y="24" width="276" height="152" rx="12" fill="#0f172a" stroke="${accent}" stroke-opacity="0.55" stroke-width="1.5"/>`,
    `<rect x="38" y="42" width="76" height="50" rx="6" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="1.5"/>`,
    `<circle cx="52" cy="56" r="4" fill="${accent}"/>`,
    `<circle cx="66" cy="56" r="4" fill="#94a3b8"/>`,
    `<circle cx="80" cy="56" r="4" fill="#94a3b8"/>`,
    `<path d="M114 67 H168 C184 67 184 96 202 96 H276" fill="none" stroke="${accent}" stroke-width="2" stroke-opacity="0.7"/>`,
    `<path d="M114 80 H156 C172 80 172 114 196 114 H276" fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-opacity="0.65"/>`,
    `<circle cx="276" cy="96" r="3.5" fill="${accent}"/>`,
    `<circle cx="276" cy="114" r="3.5" fill="#f59e0b"/>`,
    `<text x="128" y="58" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="13" font-weight="700">${escapeXml(board.label)}</text>`,
    `<text x="128" y="76" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="11">${escapeXml(modeLabel)}</text>`,
    `<text x="38" y="156" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="11">${escapeXml(stats)}</text>`,
    '</svg>',
  ].join('');

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
