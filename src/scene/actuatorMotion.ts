import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';

export const DEFAULT_SERVO_SLEW_DEG_PER_SEC = 420;
export const DEFAULT_PRISMATIC_SLEW_M_PER_SEC = 0.35;

export interface BodyPose {
  px: number;
  py: number;
  pz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/**
 * Advances an angular target toward `targetDeg` bounded by `maxDegPerSec * dtSec`.
 * Smooth code (rate <= maxDegPerSec) tracks 1:1; sudden jumps slew at physical motor speed.
 */
export function stepSlewAngleDeg(
  currentDeg: number,
  targetDeg: number,
  dtSec: number,
  maxDegPerSec = DEFAULT_SERVO_SLEW_DEG_PER_SEC,
): number {
  const safeTarget = Number.isFinite(targetDeg) ? targetDeg : currentDeg;
  if (!Number.isFinite(currentDeg)) return safeTarget;
  if (!Number.isFinite(dtSec) || dtSec <= 0 || !Number.isFinite(maxDegPerSec) || maxDegPerSec <= 0) {
    return safeTarget;
  }
  const maxStep = maxDegPerSec * dtSec;
  const delta = safeTarget - currentDeg;
  if (Math.abs(delta) <= maxStep) return safeTarget;
  return currentDeg + Math.sign(delta) * maxStep;
}

/**
 * Advances a linear target (meters) toward `targetM` bounded by `maxMPerSec * dtSec`.
 */
export function stepSlewLinear(
  currentM: number,
  targetM: number,
  dtSec: number,
  maxMPerSec = DEFAULT_PRISMATIC_SLEW_M_PER_SEC,
): number {
  const safeTarget = Number.isFinite(targetM) ? targetM : currentM;
  if (!Number.isFinite(currentM)) return safeTarget;
  if (!Number.isFinite(dtSec) || dtSec <= 0 || !Number.isFinite(maxMPerSec) || maxMPerSec <= 0) {
    return safeTarget;
  }
  const maxStep = maxMPerSec * dtSec;
  const delta = safeTarget - currentM;
  if (Math.abs(delta) <= maxStep) return safeTarget;
  return currentM + Math.sign(delta) * maxStep;
}

/** Captures current Rapier rigid-body translation + rotation into a reusable pose record. */
export function captureBodyPose(body: RAPIER.RigidBody, out?: BodyPose): BodyPose {
  const p = body.translation();
  const r = body.rotation();
  if (out) {
    out.px = p.x;
    out.py = p.y;
    out.pz = p.z;
    out.qx = r.x;
    out.qy = r.y;
    out.qz = r.z;
    out.qw = r.w;
    return out;
  }
  return { px: p.x, py: p.y, pz: p.z, qx: r.x, qy: r.y, qz: r.z, qw: r.w };
}

/**
 * Applies a visually interpolated pose between `prev` and `curr` (`alpha` in [0, 1]) to a Three.js Object3D.
 * Used purely for rendering; physics sensors always read Rapier directly.
 */
export function applyInterpolatedPose(
  prev: BodyPose | undefined,
  curr: BodyPose,
  alpha: number,
  mesh: THREE.Object3D | null,
  tmpQuatPrev: THREE.Quaternion,
  tmpQuatCurr: THREE.Quaternion,
): void {
  if (!mesh) return;
  const t = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  if (!prev || t >= 0.999) {
    mesh.position.set(curr.px, curr.py, curr.pz);
    mesh.quaternion.set(curr.qx, curr.qy, curr.qz, curr.qw);
    return;
  }
  mesh.position.set(
    prev.px + (curr.px - prev.px) * t,
    prev.py + (curr.py - prev.py) * t,
    prev.pz + (curr.pz - prev.pz) * t,
  );
  tmpQuatPrev.set(prev.qx, prev.qy, prev.qz, prev.qw);
  tmpQuatCurr.set(curr.qx, curr.qy, curr.qz, curr.qw);
  mesh.quaternion.copy(tmpQuatPrev).slerp(tmpQuatCurr, t);
}
