import type RAPIER from '@dimforge/rapier3d-compat';
import {
  ARENA_GRABBABLES,
  ARENA_OBSTACLES,
  ARENA_RAMPS,
  ARENA_TERRAINS,
  type ArenaConfig,
  type ArenaGrabbable,
  type ArenaMode,
  createDefaultArenaConfig,
  DEFAULT_ARENA_CONFIG,
  getTerrainZoneAt,
  type ObstacleBox,
  type RampSpec,
  type TerrainKind,
  type TerrainZone,
} from './arenaConfig';

export {
  ARENA_GRABBABLES,
  ARENA_OBSTACLES,
  ARENA_RAMPS,
  ARENA_TERRAINS,
  type ArenaConfig,
  type ArenaGrabbable,
  type ArenaMode,
  createDefaultArenaConfig,
  DEFAULT_ARENA_CONFIG,
  getTerrainZoneAt,
  type ObstacleBox,
  type RampSpec,
  type TerrainKind,
  type TerrainZone,
};

function eulerToQuat(pitch: number, yaw: number, roll: number) {
  const cx = Math.cos(pitch / 2);
  const sx = Math.sin(pitch / 2);
  const cy = Math.cos(yaw / 2);
  const sy = Math.sin(yaw / 2);
  const cz = Math.cos(roll / 2);
  const sz = Math.sin(roll / 2);
  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz - sx * sy * cz,
    w: cx * cy * cz + sx * sy * sz,
  };
}

let rapierReadyPromise: Promise<typeof RAPIER> | null = null;
const freedWorlds = new WeakSet<RAPIER.World>();

export function markWorldFreed(world: RAPIER.World) {
  freedWorlds.add(world);
}

export function isWorldAlive(world: RAPIER.World): boolean {
  return !freedWorlds.has(world);
}

export function initRapier(): Promise<typeof RAPIER> {
  if (!rapierReadyPromise) {
    rapierReadyPromise = import('@dimforge/rapier3d-compat').then(async (mod) => {
      const rapier = mod.default ?? mod;
      await rapier.init();
      return rapier;
    });
  }
  return rapierReadyPromise;
}

export function createArenaWorld(
  rapier: typeof RAPIER,
  mode: ArenaMode = 'obstacles',
  arenaConfig?: ArenaConfig,
): RAPIER.World {
  const cfg = arenaConfig ?? DEFAULT_ARENA_CONFIG;
  const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;

  // Ground floor
  const groundBody = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  const groundCol = rapier.ColliderDesc.cuboid(3, 0.05, 3)
    .setTranslation(0, -0.05, 0)
    .setFriction(1.0)
    .setFrictionCombineRule(rapier.CoefficientCombineRule.Min);
  world.createCollider(groundCol, groundBody);

  // Obstacles and walls (only perimeter walls in line-track mode)
  const items =
    mode === 'obstacles'
      ? cfg.obstacles
      : cfg.obstacles.filter((o) => o.id.startsWith('wall-'));

  for (const obs of items) {
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(...obs.position),
    );
    const col = rapier.ColliderDesc.cuboid(...obs.halfExtents).setFriction(0.6);
    world.createCollider(col, body);
  }

  if (mode === 'obstacles') {
    // Terrain zones sit 2mm proud of y=0 (above Rapier's 1mm contact skin) so base ground friction doesn't bleed through
    for (const zone of cfg.terrains) {
      const zBody = world.createRigidBody(
        rapier.RigidBodyDesc.fixed().setTranslation(zone.center[0], -0.008, zone.center[1]),
      );
      const zCol = rapier.ColliderDesc.cuboid(zone.halfExtents[0], 0.01, zone.halfExtents[1])
        .setFriction(zone.friction)
        .setFrictionCombineRule(rapier.CoefficientCombineRule.Min);
      world.createCollider(zCol, zBody);
    }

    for (const ramp of cfg.ramps) {
      const q = eulerToQuat(...ramp.rotationEuler);
      const rBody = world.createRigidBody(
        rapier.RigidBodyDesc.fixed().setTranslation(...ramp.position).setRotation(q),
      );
      const rCol = rapier.ColliderDesc.cuboid(...ramp.halfExtents)
        .setFriction(ramp.friction)
        .setFrictionCombineRule(rapier.CoefficientCombineRule.Min);
      world.createCollider(rCol, rBody);
    }
  }

  return world;
}

export function createWorkbenchPhysicsWorld(rapier: typeof RAPIER): RAPIER.World {
  const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const mat = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  world.createCollider(
    rapier.ColliderDesc.cuboid(0.4, 0.02, 0.3).setTranslation(0, -0.02, 0).setFriction(0.9),
    mat,
  );
  return world;
}
