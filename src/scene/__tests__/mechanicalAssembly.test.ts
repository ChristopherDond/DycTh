import { describe, expect, it } from 'vitest';
import { validateProject } from '../../projects/projectSchema';
import { STARTER_PROJECTS } from '../../projects/projectStore';
import { solveCircuit } from '../../sim/circuitSolver';
import {
  applyAssemblyActuators,
  createMechanicalAssemblyBodies,
  removeMechanicalAssemblyBodies,
} from '../MechanicalAssemblyPhysics';
import { createArenaWorld, initRapier } from '../PhysicsWorld';
import {
  addChildLinkToAssembly,
  createAssemblyTemplate,
  type RobotAssemblySpec,
  validateAssemblyGraph,
} from '../robotAssembly';

describe('Phase 2: modular RobotAssemblySpec & MechanicalAssemblyPhysics', () => {
  it('validates all built-in templates and rejects cyclic or broken joint graphs', () => {
    for (const id of ['empty-base', 'linear-elevator', 'arm-4dof', 'quadruped-4servo'] as const) {
      const tpl = createAssemblyTemplate(id, ['s1', 's2', 's3', 's4']);
      expect(validateAssemblyGraph(tpl).ok).toBe(true);
    }

    const cyclic: RobotAssemblySpec = {
      id: 'bad',
      name: 'Cycle',
      origin: [0, 0, 0],
      links: [
        { id: 'a', label: 'A', shape: 'box', halfExtents: [0.05, 0.05, 0.05], mass: 0.2, color: '#ffffff' },
        { id: 'b', label: 'B', shape: 'box', halfExtents: [0.05, 0.05, 0.05], mass: 0.2, color: '#ffffff' },
      ],
      joints: [
        { id: 'j1', label: 'AB', kind: 'revolute', parentLinkId: 'a', childLinkId: 'b', parentAnchor: [0, 0, 0], childAnchor: [0, 0, 0], axis: [1, 0, 0] },
        { id: 'j2', label: 'BA', kind: 'revolute', parentLinkId: 'b', childLinkId: 'a', parentAnchor: [0, 0, 0], childAnchor: [0, 0, 0], axis: [1, 0, 0] },
      ],
    };
    expect(validateAssemblyGraph(cyclic).ok).toBe(false);
  });

  it('slot-snaps new child links onto existing links cleanly', () => {
    let asm = createAssemblyTemplate('empty-base');
    asm = addChildLinkToAssembly(asm, 'base', 'top', 'revolute', { actuatorComponentId: 'srv1' });
    asm = addChildLinkToAssembly(asm, 'link-2', 'front', 'prismatic', { actuatorComponentId: 'srv2' });
    expect(asm.links).toHaveLength(3);
    expect(asm.joints).toHaveLength(2);
    expect(validateAssemblyGraph(asm).ok).toBe(true);
  });

  it('lifts the modular linear elevator carriage in Rapier3D when servo command moves from 0° to 180°', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');
    const spec = createAssemblyTemplate('linear-elevator', ['srv1']);
    const handles = createMechanicalAssemblyBodies(rapier, world, spec);
    const carriage = handles.bodies.get('carriage')!;

    for (let i = 0; i < 60; i++) {
      applyAssemblyActuators(handles, { servoAngles: { srv1: 0 }, stepperAngles: {}, motors: { left: 0, right: 0 } });
      world.step();
    }
    const lowY = carriage.translation().y;

    for (let i = 0; i < 120; i++) {
      applyAssemblyActuators(handles, { servoAngles: { srv1: 180 }, stepperAngles: {}, motors: { left: 0, right: 0 } });
      world.step();
    }
    const highY = carriage.translation().y;

    expect(Number.isFinite(lowY) && Number.isFinite(highY)).toBe(true);
    expect(highY - lowY).toBeGreaterThan(0.12);

    removeMechanicalAssemblyBodies(world, handles);
    world.free();
  });

  it('simulates the 4-servo quadruped and DC-motor revolute joint stably without NaN', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');
    const quad = createAssemblyTemplate('quadruped-4servo', ['s1', 's2', 's3', 's4']);
    const qHandles = createMechanicalAssemblyBodies(rapier, world, quad);

    for (let i = 0; i < 90; i++) {
      const phase = Math.sin(i * 0.15) * 35;
      applyAssemblyActuators(qHandles, {
        servoAngles: { s1: 90 + phase, s2: 90 - phase, s3: 90 - phase, s4: 90 + phase },
        stepperAngles: {},
        motors: { left: 0, right: 0 },
      });
      world.step();
    }
    const torsoPos = qHandles.bodies.get('torso')!.translation();
    expect(Number.isFinite(torsoPos.x) && Number.isFinite(torsoPos.y) && Number.isFinite(torsoPos.z)).toBe(true);
    expect(torsoPos.y).toBeGreaterThan(0.01);
    removeMechanicalAssemblyBodies(world, qHandles);

    // Test DC motor velocity actuator on a revolute wheel joint
    const spinner: RobotAssemblySpec = {
      id: 'spin',
      name: 'Spinner',
      origin: [0, 0.1, 0],
      links: [
        { id: 'hub', label: 'Hub', shape: 'box', halfExtents: [0.04, 0.04, 0.04], mass: 0.5, color: '#1e293b', fixed: true },
        { id: 'wheel', label: 'Wheel', shape: 'cylinder', halfExtents: [0.04, 0.015, 0.04], mass: 0.15, color: '#eab308' },
      ],
      joints: [
        {
          id: 'j-spin',
          label: 'Drive',
          kind: 'revolute',
          parentLinkId: 'hub',
          childLinkId: 'wheel',
          parentAnchor: [0, 0.06, 0],
          childAnchor: [0, 0, 0],
          axis: [0, 1, 0],
          actuatorKind: 'motor_left',
          maxSpeed: 12,
        },
      ],
    };
    const sHandles = createMechanicalAssemblyBodies(rapier, world, spinner);
    for (let i = 0; i < 45; i++) {
      applyAssemblyActuators(sHandles, { servoAngles: {}, stepperAngles: {}, motors: { left: 1.0, right: 0 } });
      world.step();
    }
    const angY = sHandles.bodies.get('wheel')!.angvel().y;
    expect(Math.abs(angY)).toBeGreaterThan(5);
    removeMechanicalAssemblyBodies(world, sHandles);
    world.free();
  });

  it('validates uno-servo-elevator starter project with zero wiring faults and preserves legacy schema compatibility', () => {
    const proj = STARTER_PROJECTS.find((p) => p.id === 'uno-servo-elevator');
    expect(proj).toBeDefined();
    expect(validateProject(proj).ok).toBe(true);
    const solved = solveCircuit(proj!.components, proj!.wires);
    expect(solved.faults).toEqual([]);
    expect(solved.servoBindings.some((b) => b.servoId === 'srv1' && b.powered)).toBe(true);
  });
});
