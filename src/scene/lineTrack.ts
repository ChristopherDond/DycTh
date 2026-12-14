import type { CustomLineTrackSpec } from './arenaConfig';

export const ARENA_SIZE_M = 6.0;
const DEFAULT_LINE_HALF_WIDTH_M = 0.038; // ~7.6 cm black line

/**
 * Signed/unsigned distance from (x, z) to a stadium-shaped closed track passing through (0, 0) along +Z.
 * Left straight leg at x = 0, right straight leg at x = -1.6, semi-circles at z = +-0.85.
 */
function distanceToDefaultStadium(x: number, z: number): number {
  const cx = -0.8;
  const halfStraightZ = 0.85;
  const radius = 0.8;

  // Clamp z to straight segment to get closest point on the stadium spine
  const clampedZ = Math.max(-halfStraightZ, Math.min(halfStraightZ, z));
  const dx = x - cx;
  const dz = z - clampedZ;
  const distFromSpine = Math.hypot(dx, dz);
  return Math.abs(distFromSpine - radius);
}

function pointToSegmentDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-9) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

function distanceToPolyline(
  x: number,
  z: number,
  points: Array<[number, number]>,
  closed: boolean,
): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const d = pointToSegmentDist(x, z, points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]);
    if (d < best) best = d;
  }
  if (closed && points.length >= 3) {
    const first = points[0];
    const last = points[points.length - 1];
    const d = pointToSegmentDist(x, z, last[0], last[1], first[0], first[1]);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Returns surface reflectance at world (x, z): 0.0 = black line, 1.0 = white floor.
 * Uses custom freehand polyline when provided (>= 2 points), otherwise falls back to default stadium.
 */
export function sampleTrackReflectance(
  worldX: number,
  worldZ: number,
  customTrack?: CustomLineTrackSpec | null,
): number {
  const halfArena = ARENA_SIZE_M / 2;
  if (Math.abs(worldX) > halfArena || Math.abs(worldZ) > halfArena) {
    return 1.0;
  }
  const hasCustom = Boolean(customTrack && customTrack.points.length >= 2);
  const halfWidth = hasCustom
    ? Math.max(0.015, Math.min(0.12, (customTrack!.lineWidthM ?? 0.076) * 0.5))
    : DEFAULT_LINE_HALF_WIDTH_M;
  const d = hasCustom
    ? distanceToPolyline(worldX, worldZ, customTrack!.points, Boolean(customTrack!.closed))
    : distanceToDefaultStadium(worldX, worldZ);

  if (d <= halfWidth) return 0.0;
  if (d >= halfWidth + 0.012) return 1.0;
  return (d - halfWidth) / 0.012;
}

/** Preset figure-8 track passing smoothly through origin (0, 0) along +Z. */
export function createFigure8Track(): CustomLineTrackSpec {
  const pts: Array<[number, number]> = [];
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = Math.sin(t) * 1.15;
    const z = Math.sin(t) * Math.cos(t) * 1.95;
    pts.push([+x.toFixed(3), +z.toFixed(3)]);
  }
  return { points: pts, lineWidthM: 0.08, closed: true };
}

/** Preset S-curve open test track starting at origin (0, 0). */
export function createSCurveTrack(): CustomLineTrackSpec {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const z = -0.3 + u * 2.2;
    const x = Math.sin(u * Math.PI * 2) * 0.65;
    pts.push([+x.toFixed(3), +z.toFixed(3)]);
  }
  return { points: pts, lineWidthM: 0.08, closed: false };
}

/**
 * Generates a canvas texture matching sampleTrackReflectance() 1:1.
 */
export function createTrackCanvas(
  size = 1024,
  customTrack?: CustomLineTrackSpec | null,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const hasCustom = Boolean(customTrack && customTrack.points.length >= 2);
  if (hasCustom && customTrack) {
    // Fast crisp 2D canvas stroke matching exact arena world mapping [-3, +3]
    ctx.fillStyle = '#ebf0f7';
    ctx.fillRect(0, 0, size, size);
    const toPx = (v: number) => ((v + ARENA_SIZE_M / 2) / ARENA_SIZE_M) * size;
    const widthPx = Math.max(4, ((customTrack.lineWidthM ?? 0.076) / ARENA_SIZE_M) * size);
    ctx.strokeStyle = '#1e1e1e';
    ctx.lineWidth = widthPx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    customTrack.points.forEach(([wx, wz], idx) => {
      const px = toPx(wx);
      const py = toPx(wz);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    if (customTrack.closed && customTrack.points.length >= 3) {
      ctx.closePath();
    }
    ctx.stroke();
    return canvas;
  }

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = ARENA_SIZE_M / 2;

  for (let py = 0; py < size; py++) {
    // Three.js PlaneGeometry rotated -PI/2 around X maps UV v=1..0 to Z=-half..+half
    const worldZ = (py / (size - 1)) * ARENA_SIZE_M - half;
    for (let px = 0; px < size; px++) {
      const worldX = (px / (size - 1)) * ARENA_SIZE_M - half;
      const r = sampleTrackReflectance(worldX, worldZ);
      const shade = Math.round(30 + r * 205); // 30 (black tape) .. 235 (off-white floor)
      const idx = (py * size + px) * 4;
      data[idx] = shade;
      data[idx + 1] = shade + (r > 0.5 ? 5 : 0);
      data[idx + 2] = shade + (r > 0.5 ? 12 : 0);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}
