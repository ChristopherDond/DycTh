import { describe, expect, it } from 'vitest';
import {
  applyArmTargetAngles,
  createArticulatedArmBodies,
  removeArticulatedArmBodies,
  spawnGrabbableBody,
} from '../ArticulatedArmPhysics';
import { createWorkbenchPhysicsWorld, initRapier, markWorldFreed } from '../PhysicsWorld';

function expectFiniteVec3(v: { x: number; y: number; z: number }) {
  expect(Number.isFinite(v.x)).toBe(true);
  expect(Number.isFinite(v.y)).toBe(true);
  expect(Number.isFinite(v.z)).toBe(true);
}

describe('ArticulatedArmPhysics (Rapier3D 3-DOF arm + prismatic gripper — E7)', () => {
  it('articulates base/shoulder/elbow revolute joints and prismatic gripper without NaN while interacting with a dynamic cube', async () => {
    const rapier = await initRapier();
    const world = createWorkbenchPhysicsWorld(rapier);
    const arm = createArticulatedArmBodies(rapier, world, [0, 0, 0], 1.0);
    const cube = spawnGrabbableBody(rapier, world, {
      id: 'test-cube',
      shape: 'cube',
      position: [0, 0.04, 0.14],
      radius: 0.03,
      mass: 0.05,
      color: '#22c55e',
    });

    // Open gripper and pitch forward
    applyArmTargetAngles(arm, { baseDeg: 110, shoulderDeg: 135, elbowDeg: 120, gripDeg: 160 });
    for (let i = 0; i < 45; i++) world.step();

    const openSpread = Math.abs(
      arm.rightFinger.translation().x - arm.leftFinger.translation().x,
    );

    // Close gripper
    applyArmTargetAngles(arm, { baseDeg: 110, shoulderDeg: 135, elbowDeg: 120, gripDeg: 10 });
    for (let i = 0; i < 45; i++) world.step();

    const closedSpread = Math.abs(
      arm.rightFinger.translation().x - arm.leftFinger.translation().x,
    );

    expectFiniteVec3(arm.turret.translation());
    expectFiniteVec3(arm.upperArm.translation());
    expectFiniteVec3(arm.forearm.translation());
    expectFiniteVec3(arm.leftFinger.translation());
    expectFiniteVec3(arm.rightFinger.translation());
    expectFiniteVec3(cube.translation());

    expect(openSpread).toBeGreaterThan(closedSpread + 0.015);

    removeArticulatedArmBodies(world, arm);
    markWorldFreed(world);
    world.free();
  });
});
