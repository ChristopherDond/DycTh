import { COMPONENT_CATALOG, type PlacedComponent, type WireRouteStyle } from '../catalog/components';

export type Vec3 = [number, number, number];

export interface ObstacleAABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

/**
 * Computes world-space axis-aligned bounding boxes for all placed components,
 * accounting for Y-axis rotation so wire routing can elevate or detour around boards/modules.
 */
export function computeComponentAABBs(components: PlacedComponent[], margin = 0.004): ObstacleAABB[] {
  return components.map((comp) => {
    const [w, h, d] = COMPONENT_CATALOG[comp.type].size;
    const c = Math.abs(Math.cos(comp.rotationY));
    const s = Math.abs(Math.sin(comp.rotationY));
    const halfX = (w * c + d * s) / 2 + margin;
    const halfZ = (w * s + d * c) / 2 + margin;
    return {
      id: comp.id,
      minX: comp.position[0] - halfX,
      maxX: comp.position[0] + halfX,
      minZ: comp.position[2] - halfZ,
      maxZ: comp.position[2] + halfZ,
      maxY: comp.position[1] + h,
    };
  });
}

/**
 * Slab-test intersection between a 2D segment (ax,az)->(bx,bz) and an XZ rectangle.
 */
export function segmentIntersectsRectXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: ObstacleAABB,
): boolean {
  let tMin = 0;
  let tMax = 1;
  const dx = bx - ax;
  const dz = bz - az;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };

  return (
    clip(-dx, ax - box.minX) &&
    clip(dx, box.maxX - ax) &&
    clip(-dz, az - box.minZ) &&
    clip(dz, box.maxZ - az) &&
    tMin <= tMax
  );
}

function highestObstacleAlongSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  obstacles: ObstacleAABB[],
  excludeIds: ReadonlySet<string>,
): number {
  let maxY = 0;
  for (const box of obstacles) {
    if (excludeIds.has(box.id)) continue;
    if (segmentIntersectsRectXZ(ax, az, bx, bz, box)) {
      maxY = Math.max(maxY, box.maxY);
    }
  }
  return maxY;
}

/**
 * Computes collision-aware 3D control points for a jumper wire between `start` and `end`.
 * - `'curved'`: elevated Bézier/Catmull-Rom arch that clears all intermediate component AABBs.
 * - `'orthogonal'`: clean 90-degree Manhattan path in XZ with vertical Dupont rises and obstacle clearance.
 */
export function computeWireRoute(
  start: Vec3,
  end: Vec3,
  obstacles: ObstacleAABB[] = [],
  style: WireRouteStyle = 'curved',
  excludeIds: string[] = [],
): Vec3[] {
  const excluded = new Set(excludeIds);
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const dz = end[2] - start[2];
  const dist = Math.hypot(dx, dy, dz);
  const baseY = Math.max(start[1], end[1]);
  const clearance = 0.012;

  if (style === 'orthogonal') {
    const midX = (start[0] + end[0]) / 2;
    const midZ = (start[2] + end[2]) / 2;

    // Evaluate both L/Z Manhattan candidates (X-first vs Z-first) and pick the lower-obstacle path
    const hXFirst = Math.max(
      highestObstacleAlongSegment(start[0], start[2], midX, start[2], obstacles, excluded),
      highestObstacleAlongSegment(midX, start[2], midX, end[2], obstacles, excluded),
      highestObstacleAlongSegment(midX, end[2], end[0], end[2], obstacles, excluded),
    );
    const hZFirst = Math.max(
      highestObstacleAlongSegment(start[0], start[2], start[0], midZ, obstacles, excluded),
      highestObstacleAlongSegment(start[0], midZ, end[0], midZ, obstacles, excluded),
      highestObstacleAlongSegment(end[0], midZ, end[0], end[2], obstacles, excluded),
    );

    const useXFirst = hXFirst <= hZFirst;
    const obsY = useXFirst ? hXFirst : hZFirst;
    const routeY = Math.max(baseY + 0.014, obsY + clearance);

    if (useXFirst) {
      return [
        start,
        [start[0], routeY, start[2]],
        [midX, routeY, start[2]],
        [midX, routeY, end[2]],
        [end[0], routeY, end[2]],
        end,
      ];
    }
    return [
      start,
      [start[0], routeY, start[2]],
      [start[0], routeY, midZ],
      [end[0], routeY, midZ],
      [end[0], routeY, end[2]],
      end,
    ];
  }

  // Curved elevated route: lift arch safely above any crossed board/module AABB
  const obsY = highestObstacleAlongSegment(start[0], start[2], end[0], end[2], obstacles, excluded);
  const naturalArch = Math.max(0.016, Math.min(0.055, dist * 0.42));
  const peakY = Math.max(baseY + naturalArch, obsY + clearance + 0.008);
  const shoulderY = Math.max(baseY + naturalArch * 0.78, obsY + clearance);

  const c1: Vec3 = [start[0] + dx * 0.14, shoulderY, start[2] + dz * 0.14];
  const mid: Vec3 = [start[0] + dx * 0.5, peakY, start[2] + dz * 0.5];
  const c2: Vec3 = [start[0] + dx * 0.86, shoulderY, start[2] + dz * 0.86];

  return [start, c1, mid, c2, end];
}

/** Computes total polyline length of a 3D route in millimeters. */
export function computeRouteLengthMm(points: Vec3[]): number {
  let meters = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    meters += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return Math.round(meters * 1000);
}
