import { describe, expect, it } from 'vitest';
import type { PlacedComponent } from '../../catalog/components';
import { validateProject } from '../../projects/projectSchema';
import { STARTER_PROJECTS } from '../../projects/projectStore';
import { solveCircuit } from '../../sim/circuitSolver';
import {
  applyArmTargetAngles,
  createArticulatedArmBodies,
  removeArticulatedArmBodies,
  sampleGripperContact,
  spawnGrabbableBody,
} from '../ArticulatedArmPhysics';
import { createArenaWorld, initRapier } from '../PhysicsWorld';
import { attachChassisBumpers, createChassisPhysics, sampleChassisBumpers } from '../RobotChassis';
import { computeChassisMountTransform, getDefaultIrOffsetsMm } from '../robotMounts';

describe('Phase 1: modular chassis mounts, mobile manipulator arm, bumpers & gripper touch', () => {
  it('computes local mount transforms for all 4 chassis faces with offsets and aim angles', () => {
    const front = computeChassisMountTransform('front', 'sonar', 20, 0);
    expect(front.localPos[0]).toBeCloseTo(0.02, 5);
    expect(front.localPos[2]).toBeGreaterThan(0.13);
    expect(front.rayDirLocal[0]).toBeCloseTo(0, 5);
    expect(front.rayDirLocal[2]).toBeCloseTo(1, 5);

    const left = computeChassisMountTransform('left', 'sonar', 0, 0);
    expect(left.localPos[0]).toBeLessThan(-0.1);
    expect(left.rayDirLocal[0]).toBeCloseTo(-1, 5);
    expect(left.rayDirLocal[2]).toBeCloseTo(0, 5);

    const rightAngled = computeChassisMountTransform('right', 'sonar', 0, -45);
    expect(rightAngled.rayDirLocal[0]).toBeCloseTo(Math.SQRT1_2, 4);
    expect(rightAngled.rayDirLocal[2]).toBeCloseTo(Math.SQRT1_2, 4);

    const rear = computeChassisMountTransform('rear', 'ir', 0, 0);
    expect(rear.localPos[2]).toBeLessThan(-0.13);
    expect(rear.rayDirLocal[2]).toBeCloseTo(-1, 5);

    expect(getDefaultIrOffsetsMm(5)).toEqual([-48, -24, 0, 24, 48]);
  });

  it('bolts the 3-DOF arm onto a dynamic rover chassis and drives smoothly without NaN or tipping', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');
    const bodies = createChassisPhysics(rapier, world, { drive: '4wd', startX: 0, startZ: 0 });
    const arm = createArticulatedArmBodies(rapier, world, [0, 0, 0], 0.68, {
      parentBody: bodies.chassis,
      mountOffset: [0, 0.025, -0.02],
    });
    expect(arm.ownsBase).toBe(false);

    for (let i = 0; i < 90; i++) {
      for (const lj of bodies.leftJoints) lj.configureMotorVelocity(8, 120);
      for (const rj of bodies.rightJoints) rj.configureMotorVelocity(8, 120);
      applyArmTargetAngles(arm, { baseDeg: 105, shoulderDeg: 100, elbowDeg: 85, gripDeg: 140 });
      world.step();
    }

    const cPos = bodies.chassis.translation();
    const tPos = arm.turret.translation();
    expect(Number.isFinite(cPos.z) && Number.isFinite(tPos.z)).toBe(true);
    expect(cPos.z).toBeGreaterThan(0.2);
    // Turret rides along with the moving chassis
    expect(Math.abs(tPos.z - cPos.z)).toBeLessThan(0.08);
    expect(tPos.y).toBeGreaterThan(cPos.y);

    // Removing the arm must NOT remove the rover's chassis
    removeArticulatedArmBodies(world, arm);
    expect(world.bodies.contains(bodies.chassis.handle)).toBe(true);
    world.free();
  });

  it('detects gripper pocket touch via sampleGripperContact when a grabbable cube sits between the jaws', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');
    const arm = createArticulatedArmBodies(rapier, world, [0, 0, 0], 1.0);

    // Initially empty gripper reports false
    world.step();
    expect(sampleGripperContact(world, arm)).toBe(false);

    // Place a grabbable cube directly at the gripper sensor world position
    const sensorPos = arm.gripSensor.translation();
    spawnGrabbableBody(rapier, world, {
      id: 'test-cube',
      shape: 'cube',
      position: [sensorPos.x, sensorPos.y, sensorPos.z],
      radius: 0.025,
      mass: 0.05,
      color: '#22c55e',
    });
    world.step();
    expect(sampleGripperContact(world, arm)).toBe(true);

    removeArticulatedArmBodies(world, arm);
    world.free();
  });

  it('triggers front mounted bumper switch (and not rear bumper) when driving into an obstacle', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'obstacles');
    // obs-1 is centered at (0, 0.15, 1.4) with halfZ = 0.15 (front face at z = 1.25)
    const bodies = createChassisPhysics(rapier, world, { drive: '4wd', startX: 0, startZ: 0.75 });
    const bumpers: PlacedComponent[] = [
      { id: 'bf', type: 'button', label: 'Front Bumper', position: [0, 0, 0], rotationY: 0, props: { mountSlot: 'front' } },
      { id: 'br', type: 'button', label: 'Rear Bumper', position: [0, 0, 0], rotationY: 0, props: { mountSlot: 'rear' } },
    ];
    const handles = attachChassisBumpers(rapier, world, bodies.chassis, bumpers);

    let frontEverHit = false;
    let rearEverHit = false;
    for (let i = 0; i < 150; i++) {
      for (const lj of bodies.leftJoints) lj.configureMotorVelocity(10, 150);
      for (const rj of bodies.rightJoints) rj.configureMotorVelocity(10, 150);
      world.step();
      const state = sampleChassisBumpers(world, bodies, handles);
      if (state.bf) frontEverHit = true;
      if (state.br) rearEverHit = true;
    }

    expect(frontEverHit).toBe(true);
    expect(rearEverHit).toBe(false);
    world.free();
  });

  it('validates uno-mobile-manipulator starter project and resolves robot_arm_3dof TOUCH pin', () => {
    const proj = STARTER_PROJECTS.find((p) => p.id === 'uno-mobile-manipulator');
    expect(proj).toBeDefined();
    expect(validateProject(proj).ok).toBe(true);

    const solved = solveCircuit(proj!.components, proj!.wires);
    expect(solved.armAngles.arm?.powered).toBe(true);
    expect(solved.armAngles.arm?.touchMcuId).toBe('uno');
    expect(solved.armAngles.arm?.touchPin).toBe('D12');
  });
});
