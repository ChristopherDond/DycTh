import { describe, expect, it } from 'vitest';
import { validateProject } from '../../projects/projectSchema';
import { STARTER_PROJECTS } from '../../projects/projectStore';
import { solveCircuit } from '../../sim/circuitSolver';
import { computeDcMotorDrive } from '../../sim/hbridge';
import { DEFAULT_DOCKING_STATION, type DockingStationSpec } from '../arenaConfig';
import { sampleTrackReflectance } from '../lineTrack';
import {
  attachDockingStation,
  createArenaWorld,
  type DockingContactState,
  initRapier,
  isPointInDockSmoothZone,
  sampleDockingContacts,
} from '../PhysicsWorld';
import { createChassisPhysics } from '../RobotChassis';

interface ApproachResult {
  firstContactStep: number | null;
  firstContact: DockingContactState | null;
  everSingleSided: boolean;
  singleSidedSteps: number;
  bothClosedSteps: number;
  finalState: DockingContactState;
  finalPos: { x: number; y: number; z: number };
}

async function simulateDockApproach(opts: {
  dock: DockingStationSpec;
  startX?: number;
  startZ?: number;
  startYawDeg?: number;
  controller: 'straight' | 'line-follower';
  steps?: number;
  supplyVoltage?: number;
}): Promise<ApproachResult> {
  const rapier = await initRapier();
  const world = createArenaWorld(rapier, 'line-track');
  const rig = attachDockingStation(rapier, world, opts.dock);
  const bodies = createChassisPhysics(rapier, world, {
    drive: '2wd',
    startX: opts.startX ?? 0,
    startZ: opts.startZ ?? 0,
    startYawRad: ((opts.startYawDeg ?? 0) * Math.PI) / 180,
  });

  const steps = opts.steps ?? 360; // 6 seconds at 60 Hz
  const supplyV = opts.supplyVoltage ?? 5.0;
  let firstContactStep: number | null = null;
  let firstContact: DockingContactState | null = null;
  let everSingleSided = false;
  let singleSidedSteps = 0;
  let bothClosedSteps = 0;
  let lastState: DockingContactState = { left: false, right: false, docked: false, yawErrorDeg: 0 };

  for (let i = 0; i < steps; i++) {
    const pos = bodies.chassis.translation();
    const inSmooth = isPointInDockSmoothZone(pos.x, pos.z, opts.dock);
    bodies.chassis.setLinearDamping(inSmooth ? 0.15 : 0.6);

    let cmdLeft = 1.0;
    let cmdRight = 1.0;

    if (opts.controller === 'line-follower') {
      // Exact same 2x IR sensor geometry as RobotChassis.tsx (offsets -0.048, +0.048 at local z=+0.135)
      const q = bodies.chassis.rotation();
      const fx = 2 * (q.x * q.z + q.w * q.y);
      const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      const rx = 1 - 2 * (q.y * q.y + q.z * q.z);
      const rz = 2 * (q.x * q.z - q.w * q.y);

      const lx = pos.x + rx * -0.048 + fx * 0.135;
      const lz = pos.z + rz * -0.048 + fz * 0.135;
      const rrx = pos.x + rx * 0.048 + fx * 0.135;
      const rrz = pos.z + rz * 0.048 + fz * 0.135;

      const irL = sampleTrackReflectance(lx, lz) < 0.5;
      const irR = sampleTrackReflectance(rrx, rrz) < 0.5;

      if (irL && !irR) {
        cmdLeft = -1.0;
        cmdRight = 1.0;
      } else if (!irL && irR) {
        cmdLeft = 1.0;
        cmdRight = -1.0;
      } else {
        cmdLeft = 1.0;
        cmdRight = 1.0;
      }
    }

    const leftDrive = computeDcMotorDrive(cmdLeft, supplyV, 0.95);
    const rightDrive = computeDcMotorDrive(cmdRight, supplyV, 0.95);
    for (const lj of bodies.leftJoints) lj.configureMotorVelocity(leftDrive.targetOmega, leftDrive.dampingFactor);
    for (const rj of bodies.rightJoints) rj.configureMotorVelocity(rightDrive.targetOmega, rightDrive.dampingFactor);

    world.step();

    lastState = sampleDockingContacts(world, rig, bodies.chassis, bodies.chassisCollider);
    if ((lastState.left || lastState.right) && firstContactStep === null) {
      firstContactStep = i;
      firstContact = { ...lastState };
    }
    if (lastState.left !== lastState.right) {
      everSingleSided = true;
      singleSidedSteps++;
    }
    if (lastState.docked) {
      bothClosedSteps++;
    }
  }

  const finalPos = bodies.chassis.translation();
  world.free();
  return {
    firstContactStep,
    firstContact,
    everSingleSided,
    singleSidedSteps,
    bothClosedSteps,
    finalState: lastState,
    finalPos: { x: finalPos.x, y: finalPos.y, z: finalPos.z },
  };
}

describe('Docking station with dual contact sensors on smooth line-track', () => {
  it('closes both left and right contact sensors on a centered straight approach over smooth floor', async () => {
    const res = await simulateDockApproach({
      dock: { ...DEFAULT_DOCKING_STATION, smoothApproach: true, smoothFriction: 0.06 },
      controller: 'straight',
      startX: 0,
      startYawDeg: 0,
      steps: 360,
    });
    expect(res.firstContactStep).not.toBeNull();
    expect(res.finalState.left).toBe(true);
    expect(res.finalState.right).toBe(true);
    expect(res.finalState.docked).toBe(true);
    expect(Math.abs(res.finalState.yawErrorDeg)).toBeLessThan(2.5);
  });

  it('compares smooth vs normal floor across angled and line-follower approaches', async () => {
    const smoothAngled = await simulateDockApproach({
      dock: { ...DEFAULT_DOCKING_STATION, smoothApproach: true, smoothFriction: 0.06 },
      controller: 'straight',
      startX: 0,
      startYawDeg: 8,
      steps: 360,
    });
    const normalAngled = await simulateDockApproach({
      dock: { ...DEFAULT_DOCKING_STATION, smoothApproach: false },
      controller: 'straight',
      startX: 0,
      startYawDeg: 8,
      steps: 360,
    });
    const smoothLineFollower = await simulateDockApproach({
      dock: { ...DEFAULT_DOCKING_STATION, smoothApproach: true, smoothFriction: 0.06 },
      controller: 'line-follower',
      startX: 0.025,
      startYawDeg: 6,
      steps: 480,
    });
    const polishedLineFollower = await simulateDockApproach({
      dock: { ...DEFAULT_DOCKING_STATION, smoothApproach: true, smoothFriction: 0.15 },
      controller: 'line-follower',
      startX: 0.025,
      startYawDeg: 6,
      steps: 480,
    });
    const normalLineFollower = await simulateDockApproach({
      dock: { ...DEFAULT_DOCKING_STATION, smoothApproach: false },
      controller: 'line-follower',
      startX: 0.025,
      startYawDeg: 6,
      steps: 480,
    });

    // Without line tracking, an 8° approach drifts laterally and pushes only one contact sensor
    expect(smoothAngled.firstContactStep).not.toBeNull();
    expect(smoothAngled.everSingleSided).toBe(true);
    expect(smoothAngled.finalState.docked).toBe(false);
    expect(normalAngled.firstContactStep).not.toBeNull();
    expect(normalAngled.everSingleSided).toBe(true);
    expect(normalAngled.finalState.docked).toBe(false);

    // Line-follower on very smooth floor (μ=0.06) arrives slower and pushes one side first before squaring up
    expect(smoothLineFollower.firstContactStep).not.toBeNull();
    expect(smoothLineFollower.firstContactStep!).toBeGreaterThan(normalLineFollower.firstContactStep!);
    expect(smoothLineFollower.everSingleSided).toBe(true);
    expect(smoothLineFollower.finalState.docked).toBe(true);

    // On polished tile (μ=0.15) and normal floor (μ=1.0), line-follower closes both contacts cleanly
    expect(polishedLineFollower.finalState.docked).toBe(true);
    expect(normalLineFollower.finalState.docked).toBe(true);
  });

  it('validates the uno-docking-robot starter project, resolves CONTACT_L/R pins, and keeps dockingStation optional for legacy projects', () => {
    const dockingProj = STARTER_PROJECTS.find((p) => p.id === 'uno-docking-robot');
    expect(dockingProj).toBeDefined();
    const res = validateProject(dockingProj);
    expect(res.ok).toBe(true);

    const solved = solveCircuit(dockingProj!.components, dockingProj!.wires);
    expect(solved.robotBindings.pins?.contactL).toBe('D11');
    expect(solved.robotBindings.pins?.contactR).toBe('D12');

    const lineProj = STARTER_PROJECTS.find((p) => p.id === 'uno-line-robot');
    expect(lineProj).toBeDefined();
    expect(validateProject(lineProj).ok).toBe(true);
  });
});
