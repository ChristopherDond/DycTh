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

export interface ChassisMountPoint {
  readonly id: string;
  readonly labelPt: string;
  readonly labelEn: string;
  readonly slot: RobotMountSlot;
  readonly offsetMm: number;
  readonly yawDeg: number;
}

/** Curated guided mounting sockets around the rover chassis perimeter. */
export const CHASSIS_MOUNT_POINTS: readonly ChassisMountPoint[] = [
  { id: 'front_center', labelPt: 'Frontal Centro', labelEn: 'Front Center', slot: 'front', offsetMm: 0, yawDeg: 0 },
  { id: 'front_left', labelPt: 'Frontal Esq (-45 mm)', labelEn: 'Front Left (-45 mm)', slot: 'front', offsetMm: -45, yawDeg: -15 },
  { id: 'front_right', labelPt: 'Frontal Dir (+45 mm)', labelEn: 'Front Right (+45 mm)', slot: 'front', offsetMm: 45, yawDeg: 15 },
  { id: 'left_mid', labelPt: 'Lateral Esq', labelEn: 'Left Side', slot: 'left', offsetMm: 0, yawDeg: 0 },
  { id: 'right_mid', labelPt: 'Lateral Dir', labelEn: 'Right Side', slot: 'right', offsetMm: 0, yawDeg: 0 },
  { id: 'rear_center', labelPt: 'Traseira Centro', labelEn: 'Rear Center', slot: 'rear', offsetMm: 0, yawDeg: 0 },
] as const;

export function getChassisMountPoint(id: string | undefined): ChassisMountPoint | null {
  if (!id) return null;
  return CHASSIS_MOUNT_POINTS.find((p) => p.id === id) ?? null;
}

export function resolveMountPropsFromPoint(pointId: string, includeYaw = true): {
  mountPointId: string;
  mountSlot: RobotMountSlot;
  mountOffsetMm: number;
  mountYawDeg?: number;
} | null {
  const pt = getChassisMountPoint(pointId);
  if (!pt) return null;
  return {
    mountPointId: pt.id,
    mountSlot: pt.slot,
    mountOffsetMm: pt.offsetMm,
    ...(includeYaw ? { mountYawDeg: pt.yawDeg } : {}),
  };
}

export function matchChassisMountPoint(
  slot: RobotMountSlot | undefined,
  offsetMm = 0,
  yawDeg = 0,
  checkYaw = false,
): string {
  if (!slot) return '';
  const match = CHASSIS_MOUNT_POINTS.find(
    (p) =>
      p.slot === slot &&
      Math.abs(p.offsetMm - offsetMm) <= 2 &&
      (!checkYaw || Math.abs(p.yawDeg - yawDeg) <= 2),
  );
  return match?.id ?? '';
}

/**
 * Default symmetric lateral offsets (mm) for front-mounted IR arrays when no explicit mountOffsetMm is configured.
 */
export function getDefaultIrOffsetsMm(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0];
  return Array.from({ length: count }, (_, idx) => -48 + (96 * idx) / (count - 1));
}
