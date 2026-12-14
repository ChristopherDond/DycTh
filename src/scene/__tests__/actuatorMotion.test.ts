import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyInterpolatedPose,
  DEFAULT_SERVO_SLEW_DEG_PER_SEC,
  stepSlewAngleDeg,
  stepSlewLinear,
} from '../actuatorMotion';

describe('actuatorMotion', () => {
  it('tracks smooth angular commands 1:1 without lag', () => {
    // 1 deg per 15 ms (~66.7 deg/s) is well below 420 deg/s physical servo limit
    const dt = 1 / 60;
    const next = stepSlewAngleDeg(45, 46, dt);
    expect(next).toBe(46);
  });

  it('slews sudden angular jumps at physical motor speed', () => {
    const dt = 1 / 60;
    const next = stepSlewAngleDeg(0, 180, dt);
    expect(next).toBeCloseTo(DEFAULT_SERVO_SLEW_DEG_PER_SEC * dt, 5);
    expect(next).toBeLessThan(180);
  });

  it('slews linear prismatic targets within max speed', () => {
    const dt = 0.01;
    expect(stepSlewLinear(0, 0.002, dt, 0.5)).toBeCloseTo(0.002, 6);
    expect(stepSlewLinear(0, 0.1, dt, 0.5)).toBeCloseTo(0.005, 6);
  });

  it('interpolates mesh position and quaternion between prev and curr poses', () => {
    const mesh = new THREE.Object3D();
    const qPrev = new THREE.Quaternion();
    const qCurr = new THREE.Quaternion();
    const prev = { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
    const curr = { px: 2, py: 4, pz: 6, qx: 0, qy: 0, qz: 0, qw: 1 };

    applyInterpolatedPose(prev, curr, 0.25, mesh, qPrev, qCurr);
    expect(mesh.position.x).toBeCloseTo(0.5, 5);
    expect(mesh.position.y).toBeCloseTo(1.0, 5);
    expect(mesh.position.z).toBeCloseTo(1.5, 5);

    applyInterpolatedPose(undefined, curr, 0.25, mesh, qPrev, qCurr);
    expect(mesh.position.x).toBe(2);
    expect(mesh.position.y).toBe(4);
    expect(mesh.position.z).toBe(6);
  });
});
