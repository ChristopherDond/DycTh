import { describe, expect, it } from 'vitest';
import { parseProjectFile } from '../../projects/projectSchema';
import { STARTER_PROJECTS } from '../../projects/projectStore';
import { stripProjectForShare } from '../../projects/shareLink';
import { createDefaultArenaConfig, DEFAULT_DOCKING_STATION } from '../arenaConfig';
import {
  applyAssemblyActuators,
  createMechanicalAssemblyBodies,
  removeMechanicalAssemblyBodies,
} from '../MechanicalAssemblyPhysics';
import { createArenaWorld, initRapier } from '../PhysicsWorld';
import {
  type AssemblyTemplateId,
  createAssemblyTemplate,
  removeLinkFromAssembly,
  validateAssemblyGraph,
} from '../robotAssembly';

const ALL_TEMPLATES: AssemblyTemplateId[] = [
  'empty-base',
  'linear-elevator',
  'arm-4dof',
  'quadruped-4servo',
  'pan-tilt-turret',
  'scissor-gripper',
  'rover-4wd-modular',
];

describe('Phase 4: mechanical template library, link removal, and full share round-trip', () => {
  it('validates all 7 mechanical templates and cascades removeLinkFromAssembly cleanly', () => {
    for (const id of ALL_TEMPLATES) {
      const tpl = createAssemblyTemplate(id, ['s0', 's1', 's2', 's3']);
      expect(validateAssemblyGraph(tpl).ok).toBe(true);
    }

    const arm = createAssemblyTemplate('arm-4dof', ['s0', 's1', 's2', 's3']);
    // Removing 'upper' must also remove 'fore' and 'wrist' plus their joints, leaving 'base' and 'turret'
    const pruned = removeLinkFromAssembly(arm, 'upper');
    expect(pruned.links.map((l) => l.id)).toEqual(['base', 'turret']);
    expect(pruned.joints.map((j) => j.id)).toEqual(['j-base']);
    expect(validateAssemblyGraph(pruned).ok).toBe(true);
  });

  it('drives rover-4wd-modular forward, articulates pan-tilt-turret, and opens scissor-gripper in Rapier3D', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');

    // 1. Modular 4WD Rover rolls forward
    const rover = createAssemblyTemplate('rover-4wd-modular');
    const rHandles = createMechanicalAssemblyBodies(rapier, world, rover);
    const startZ = rHandles.bodies.get('chassis')!.translation().z;
    for (let i = 0; i < 90; i++) {
      applyAssemblyActuators(rHandles, { servoAngles: {}, stepperAngles: {}, motors: { left: 1, right: 1 } });
      world.step();
    }
    const endZ = rHandles.bodies.get('chassis')!.translation().z;
    expect(Number.isFinite(endZ)).toBe(true);
    expect(endZ - startZ).toBeGreaterThan(0.15);
    removeMechanicalAssemblyBodies(world, rHandles);

    // 2. Pan-Tilt Turret rotates cleanly without NaN
    const pt = createAssemblyTemplate('pan-tilt-turret', ['s0', 's1']);
    const ptHandles = createMechanicalAssemblyBodies(rapier, world, pt);
    for (let i = 0; i < 60; i++) {
      applyAssemblyActuators(ptHandles, { servoAngles: { s0: 150, s1: 45 }, stepperAngles: {}, motors: { left: 0, right: 0 } });
      world.step();
    }
    const tiltPos = ptHandles.bodies.get('tilt')!.translation();
    expect(Number.isFinite(tiltPos.x) && Number.isFinite(tiltPos.y) && Number.isFinite(tiltPos.z)).toBe(true);
    removeMechanicalAssemblyBodies(world, ptHandles);

    // 3. Parallel Scissor Gripper opens jaws symmetrically
    const grip = createAssemblyTemplate('scissor-gripper', ['s0']);
    const gHandles = createMechanicalAssemblyBodies(rapier, world, grip);
    for (let i = 0; i < 60; i++) {
      applyAssemblyActuators(gHandles, { servoAngles: { s0: 0 }, stepperAngles: {}, motors: { left: 0, right: 0 } });
      world.step();
    }
    const closedSpan = Math.abs(
      gHandles.bodies.get('jaw-r')!.translation().x - gHandles.bodies.get('jaw-l')!.translation().x,
    );
    for (let i = 0; i < 90; i++) {
      applyAssemblyActuators(gHandles, { servoAngles: { s0: 180 }, stepperAngles: {}, motors: { left: 0, right: 0 } });
      world.step();
    }
    const openSpan = Math.abs(
      gHandles.bodies.get('jaw-r')!.translation().x - gHandles.bodies.get('jaw-l')!.translation().x,
    );
    expect(openSpan - closedSpan).toBeGreaterThan(0.06);
    removeMechanicalAssemblyBodies(world, gHandles);
    world.free();
  });

  it('preserves all Phase 1-4 fields through share stripping and .dycth.json parsing round-trip', () => {
    const base = structuredClone(STARTER_PROJECTS.find((p) => p.id === 'uno-mobile-manipulator')!);
    base.robotAssembly = createAssemblyTemplate('pan-tilt-turret', ['s0', 's1']);
    base.arenaConfig = {
      ...createDefaultArenaConfig(),
      dockingStation: { ...DEFAULT_DOCKING_STATION },
      gates: [{ id: 'g1', pivot: [0, 0, 1], width: 0.5, height: 0.2, springReturn: true, color: '#eab308' }],
      plates: [{ id: 'p1', position: [0, 0.4], halfExtents: [0.2, 0.2], linkedGateId: 'g1', color: '#f97316' }],
      conveyors: [{ id: 'c1', center: [0.7, 0.3], halfExtents: [0.2, 0.5], velocity: [0, 0.5], color: '#1e293b' }],
    };

    const stripped = stripProjectForShare(base);
    const parsed = parseProjectFile(JSON.stringify(stripped));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.robotAssembly?.id).toBe('asm-pan-tilt');
      expect(parsed.project.arenaConfig?.dockingStation?.id).toBe('dock-1');
      expect(parsed.project.arenaConfig?.gates).toHaveLength(1);
      expect(parsed.project.arenaConfig?.plates).toHaveLength(1);
      expect(parsed.project.arenaConfig?.conveyors).toHaveLength(1);
      expect(parsed.project.components.find((c) => c.id === 'arm')?.props?.mountOnChassis).toBe(true);
      expect(parsed.project.components.find((c) => c.id === 'bumper_f')?.props?.mountSlot).toBe('front');
    }
  });
});
