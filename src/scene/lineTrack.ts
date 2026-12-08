const ARENA_SIZE_M = 6.0;
const LINE_HALF_WIDTH_M = 0.038; // ~7.6 cm black line

/**
 * Signed/unsigned distance from (x, z) to a stadium-shaped closed track passing through (0, 0) along +Z.
 * Left straight leg at x = 0, right straight leg at x = -1.6, semi-circles at z = +-0.85.
 */
function distanceToTrackCenterline(x: number, z: number): number {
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

/**
 * Returns surface reflectance at world (x, z): 0.0 = black line, 1.0 = white floor.
 */
export function sampleTrackReflectance(worldX: number, worldZ: number): number {
  const halfArena = ARENA_SIZE_M / 2;
  if (Math.abs(worldX) > halfArena || Math.abs(worldZ) > halfArena) {
    return 1.0;
  }
  const d = distanceToTrackCenterline(worldX, worldZ);
  if (d <= LINE_HALF_WIDTH_M) return 0.0;
  if (d >= LINE_HALF_WIDTH_M + 0.012) return 1.0;
  return (d - LINE_HALF_WIDTH_M) / 0.012;
}

/**
 * Generates a 1024x1024 canvas texture matching sampleTrackReflectance() 1:1.
 */
export function createTrackCanvas(size = 1024): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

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
