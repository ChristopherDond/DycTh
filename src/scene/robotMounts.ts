import type { RobotMountSlot } from '../catalog/components';

export type MountedModuleKind = 'sonar' | 'ir' | 'bumper';

export interface ChassisMountTransform {
  localPos: [number, number, number];
  localYawRad: number;
  rayDirLocal: [number, number, number];
  bumperHalfExtents: [number, number, number];
}

const SLOT_BASE_YAW: Record<RobotMountSlot, number> = {
  front: 0,
  rear: Math.PI,
  left: -Math.PI / 2,
  right: Math.PI / 2,
};

/**
 * Computes chassis-local position, yaw orientation, ray direction, and bumper collider extents
 * for a modular sensor or bumper mounted on one of the 4 chassis faces.
 * Chassis body spans x in [-0.10, +0.10], y in [-0.025, +0.025], z in [-0.13, +0.13].
 */
export function computeChassisMountTransform(
  slot: RobotMountSlot,
  kind: MountedModuleKind,
  offsetMm = 0,
  yawDeg = 0,
): ChassisMountTransform {
  const clampedMm = Math.max(-90, Math.min(90, Number.isFinite(offsetMm) ? offsetMm : 0));
  const offM = clampedMm / 1000;
  const yawOffsetRad = ((Math.max(-180, Math.min(180, Number.isFinite(yawDeg) ? yawDeg : 0))) * Math.PI) / 180;
  const localYawRad = SLOT_BASE_YAW[slot] + yawOffsetRad;

  const y = kind === 'ir' ? -0.015 : kind === 'bumper' ? 0.0 : 0.018;
  const proud = kind === 'bumper' ? 0.010 : 0.006;
  const halfX = 0.10;
  const halfZ = 0.13;

  let localPos: [number, number, number];
  let bumperHalfExtents: [number, number, number];
  switch (slot) {
    case 'front':
      localPos = [offM, y, halfZ + proud];
      bumperHalfExtents = [0.032, 0.018, 0.008];
      break;
    case 'rear':
      localPos = [-offM, y, -(halfZ + proud)];
      bumperHalfExtents = [0.032, 0.018, 0.008];
      break;
    case 'left':
      localPos = [-(halfX + proud), y, -offM];
      bumperHalfExtents = [0.008, 0.018, 0.036];
      break;
    case 'right':
      localPos = [halfX + proud, y, offM];
      bumperHalfExtents = [0.008, 0.018, 0.036];
      break;
  }

  // In chassis-local space, yaw=0 points along +Z; rotating (0, 0, 1) around +Y by theta gives (sin(theta), 0, cos(theta)).
  const rayDirLocal: [number, number, number] = [Math.sin(localYawRad), 0, Math.cos(localYawRad)];

  return { localPos, localYawRad, rayDirLocal, bumperHalfExtents };
}

/**
 * Default symmetric lateral offsets (mm) for front-mounted IR arrays when no explicit mountOffsetMm is configured.
 */
export function getDefaultIrOffsetsMm(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0];
  return Array.from({ length: count }, (_, idx) => -48 + (96 * idx) / (count - 1));
}
