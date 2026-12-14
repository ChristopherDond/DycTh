import type RAPIER from '@dimforge/rapier3d-compat';
import {
  ARENA_GRABBABLES,
  ARENA_OBSTACLES,
  ARENA_RAMPS,
  ARENA_TERRAINS,
  type ArenaConfig,
  type ArenaGrabbable,
  type ArenaMode,
  type ArenaRealismConfig,
  createDefaultArenaConfig,
  DEFAULT_ARENA_CONFIG,
  DEFAULT_ARENA_REALISM,
  DEFAULT_DOCKING_STATION,
  DOCK_BACKSTOP_HALF,
  DOCK_SENSOR_HALF,
  DOCK_SENSOR_X,
  DOCK_SENSOR_Y,
  DOCK_SMOOTH_HALF,
  type DockingStationSpec,
  getTerrainZoneAt,
  type ObstacleBox,
  type RampSpec,
  type TerrainKind,
  type TerrainZone,
} from './arenaConfig';
import { getArenaGroundFriction } from './arenaRealism';

export {
  ARENA_GRABBABLES,
  ARENA_OBSTACLES,
  ARENA_RAMPS,
  ARENA_TERRAINS,
  type ArenaConfig,
  type ArenaGrabbable,
  type ArenaMode,
  type ArenaRealismConfig,
  createDefaultArenaConfig,
  DEFAULT_ARENA_CONFIG,
  DEFAULT_ARENA_REALISM,
  DEFAULT_DOCKING_STATION,
  type DockingStationSpec,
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
  const groundFriction = getArenaGroundFriction(mode, cfg.realism);
  const groundCol = rapier.ColliderDesc.cuboid(3, 0.05, 3)
    .setTranslation(0, -0.05, 0)
    .setFriction(groundFriction)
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

export interface DockingContactState {
  left: boolean;
  right: boolean;
  docked: boolean;
  yawErrorDeg: number;
}

export interface DockingPhysicsRig {
  spec: DockingStationSpec;
  body: RAPIER.RigidBody;
  leftSensor: RAPIER.Collider;
  rightSensor: RAPIER.Collider;
  smoothFriction: number | null;
}

export function isPointInDockSmoothZone(x: number, z: number, spec: DockingStationSpec): boolean {
  if (!spec.smoothApproach) return false;
  const dx = x - spec.position[0];
  const dz = z - spec.position[2];
  const cos = Math.cos(-spec.rotationY);
  const sin = Math.sin(-spec.rotationY);
  const lx = dx * cos + dz * sin;
  const lz = -dx * sin + dz * cos;
  return Math.abs(lx) <= DOCK_SMOOTH_HALF[0] && Math.abs(lz + DOCK_SMOOTH_HALF[1]) <= DOCK_SMOOTH_HALF[1];
}

export function attachDockingStation(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  spec: DockingStationSpec,
): DockingPhysicsRig {
  const q = eulerToQuat(0, spec.rotationY, 0);
  const body = world.createRigidBody(
    rapier.RigidBodyDesc.fixed()
      .setTranslation(spec.position[0], spec.position[1], spec.position[2])
      .setRotation(q),
  );

  // Solid backstop wall behind local z=0
  world.createCollider(
    rapier.ColliderDesc.cuboid(...DOCK_BACKSTOP_HALF)
      .setTranslation(0, DOCK_BACKSTOP_HALF[1], DOCK_BACKSTOP_HALF[2])
      .setFriction(0.35)
      .setRestitution(0),
    body,
  );

  // Two independent contact-switch sensor pads protruding in front of local z=0
  const leftSensor = world.createCollider(
    rapier.ColliderDesc.cuboid(...DOCK_SENSOR_HALF)
      .setTranslation(-DOCK_SENSOR_X, DOCK_SENSOR_Y, -DOCK_SENSOR_HALF[2])
      .setSensor(true),
    body,
  );
  const rightSensor = world.createCollider(
    rapier.ColliderDesc.cuboid(...DOCK_SENSOR_HALF)
      .setTranslation(DOCK_SENSOR_X, DOCK_SENSOR_Y, -DOCK_SENSOR_HALF[2])
      .setSensor(true),
    body,
  );

  let smoothFriction: number | null = null;
  if (spec.smoothApproach) {
    smoothFriction = spec.smoothFriction ?? 0.06;
    // Sits 2mm proud of y=0 so base floor friction doesn't bleed through
    world.createCollider(
      rapier.ColliderDesc.cuboid(DOCK_SMOOTH_HALF[0], 0.01, DOCK_SMOOTH_HALF[1])
        .setTranslation(0, -0.008, -DOCK_SMOOTH_HALF[1])
        .setFriction(smoothFriction)
        .setFrictionCombineRule(rapier.CoefficientCombineRule.Min),
      body,
    );
  }

  return { spec, body, leftSensor, rightSensor, smoothFriction };
}

export function sampleDockingContacts(
  world: RAPIER.World,
  rig: DockingPhysicsRig,
  chassis: RAPIER.RigidBody,
  chassisCollider: RAPIER.Collider,
): DockingContactState {
  const left = world.intersectionPair(chassisCollider, rig.leftSensor);
  const right = world.intersectionPair(chassisCollider, rig.rightSensor);
  const q = chassis.rotation();
  const fx = 2 * (q.x * q.z + q.w * q.y);
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  let diff = Math.atan2(fx, fz) - rig.spec.rotationY;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  return {
    left,
    right,
    docked: left && right,
    yawErrorDeg: (diff * 180) / Math.PI,
  };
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
