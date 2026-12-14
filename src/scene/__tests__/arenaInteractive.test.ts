import { describe, expect, it } from 'vitest';
import { validateProject } from '../../projects/projectSchema';
import { STARTER_PROJECTS } from '../../projects/projectStore';
import { solveCircuit } from '../../sim/circuitSolver';
import {
  createArenaInteractiveHandles,
  removeArenaInteractiveHandles,
  stepArenaInteractiveProps,
} from '../ArenaInteractiveProps';
import { spawnGrabbableBody } from '../ArticulatedArmPhysics';
import { createArenaWorld, initRapier } from '../PhysicsWorld';
import { createChassisPhysics } from '../RobotChassis';

describe('Phase 3: interactive arena props (hinged gates, pressure plates, conveyors)', () => {
  it('swings a hinged gate physically open when pushed by a 4WD rover', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');
    const handles = createArenaInteractiveHandles(rapier, world, {
      gates: [
        {
          id: 'g-push',
          pivot: [-0.32, 0, 0.5],
          width: 0.64,
          height: 0.22,
          rotationY: 0,
          springReturn: false,
          color: '#eab308',
        },
      ],
    });
    const rover = createChassisPhysics(rapier, world, { drive: '4wd', startX: 0.05, startZ: 0 });

    let maxAbsAngle = 0;
    for (let i = 0; i < 150; i++) {
      for (const lj of rover.leftJoints) lj.configureMotorVelocity(10, 150);
      for (const rj of rover.rightJoints) rj.configureMotorVelocity(10, 150);
      const st = stepArenaInteractiveProps(world, handles);
      maxAbsAngle = Math.max(maxAbsAngle, Math.abs(st.gateAnglesRad['g-push'] ?? 0));
      world.step();
    }

    expect(maxAbsAngle).toBeGreaterThan((25 * Math.PI) / 180);
    expect(rover.chassis.translation().z).toBeGreaterThan(0.5);

    removeArenaInteractiveHandles(world, handles);
    world.free();
  });

  it('triggers a floor pressure plate to open its linked hinged gate and closes it via springReturn', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');
    const handles = createArenaInteractiveHandles(rapier, world, {
      gates: [
        {
          id: 'g-linked',
          pivot: [-0.3, 0, 1.0],
          width: 0.6,
          height: 0.22,
          rotationY: 0,
          openAngleRad: Math.PI / 2,
          springReturn: true,
          color: '#eab308',
        },
      ],
      plates: [
        {
          id: 'p-1',
          position: [0, 0.3],
          halfExtents: [0.2, 0.2],
          linkedGateId: 'g-linked',
          color: '#f97316',
        },
      ],
    });

    // Initially unpressed, gate stays near 0
    world.step();
    const initSt = stepArenaInteractiveProps(world, handles);
    expect(initSt.platePressed['p-1']).toBe(false);
    expect(Math.abs(initSt.gateAnglesRad['g-linked'])).toBeLessThan(0.1);

    // Drop a dynamic crate onto the pressure plate -> gate opens
    const crate = spawnGrabbableBody(rapier, world, {
      id: 'crate-trigger',
      shape: 'cube',
      position: [0, 0.06, 0.3],
      radius: 0.045,
      mass: 0.25,
      color: '#22c55e',
    });

    let lastState = initSt;
    for (let i = 0; i < 90; i++) {
      lastState = stepArenaInteractiveProps(world, handles);
      world.step();
    }
    expect(lastState.platePressed['p-1']).toBe(true);
    expect(Math.abs(lastState.gateAnglesRad['g-linked'])).toBeGreaterThan((45 * Math.PI) / 180);

    // Remove crate -> springReturn pulls gate back toward closed
    world.removeRigidBody(crate);
    for (let i = 0; i < 150; i++) {
      lastState = stepArenaInteractiveProps(world, handles);
      world.step();
    }
    expect(lastState.platePressed['p-1']).toBe(false);
    expect(Math.abs(lastState.gateAnglesRad['g-linked'])).toBeLessThan((25 * Math.PI) / 180);

    removeArenaInteractiveHandles(world, handles);
    world.free();
  });

  it('transports a dynamic crate smoothly along a conveyor belt zone', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');
    const handles = createArenaInteractiveHandles(rapier, world, {
      conveyors: [
        {
          id: 'c-1',
          center: [0.6, 0.4],
          halfExtents: [0.25, 0.6],
          velocity: [0, 0.6],
          color: '#1e293b',
        },
      ],
    });
    const crate = spawnGrabbableBody(rapier, world, {
      id: 'crate-belt',
      shape: 'cube',
      position: [0.6, 0.05, 0.0],
      radius: 0.04,
      mass: 0.15,
      friction: 1.0,
      color: '#38bdf8',
    });

    for (let i = 0; i < 90; i++) {
      stepArenaInteractiveProps(world, handles);
      world.step();
    }

    const pos = crate.translation();
    expect(Number.isFinite(pos.z)).toBe(true);
    expect(pos.z).toBeGreaterThan(0.45);

    removeArenaInteractiveHandles(world, handles);
    world.free();
  });

  it('validates uno-interactive-arena starter project with zero wiring faults', () => {
    const proj = STARTER_PROJECTS.find((p) => p.id === 'uno-interactive-arena');
    expect(proj).toBeDefined();
    expect(validateProject(proj).ok).toBe(true);
    const solved = solveCircuit(proj!.components, proj!.wires);
    expect(solved.faults).toEqual([]);
  });
});
