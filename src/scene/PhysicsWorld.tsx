import RAPIER from '@dimforge/rapier3d-compat';

export interface ObstacleBox {
  id: string;
  position: [number, number, number];
  halfExtents: [number, number, number];
  color: string;
}

export type TerrainKind = 'asphalt' | 'grass' | 'ice';

export interface TerrainZone {
  id: string;
  kind: TerrainKind;
  label: string;
  center: [number, number]; // [x, z]
  halfExtents: [number, number]; // [hx, hz]
  friction: number;
  rollingDragFactor: number;
  linearDamping: number;
  color: string;
}

export interface RampSpec {
  id: string;
  position: [number, number, number];
  halfExtents: [number, number, number];
  rotationEuler: [number, number, number]; // [pitch, yaw, roll]
  friction: number;
  color: string;
}

export interface ArenaGrabbable {
  id: string;
  shape: 'cube' | 'sphere';
  position: [number, number, number];
  radius: number;
  mass: number;
  color: string;
}

export interface ArenaConfig {
  obstacles: ObstacleBox[];
  terrains: TerrainZone[];
  ramps: RampSpec[];
  grabbables: ArenaGrabbable[];
}

export const ARENA_OBSTACLES: ObstacleBox[] = [
  // Front & side obstacles
  { id: 'obs-1', position: [0, 0.15, 1.4], halfExtents: [0.35, 0.15, 0.15], color: '#f97316' },
  { id: 'obs-2', position: [1.1, 0.15, 0.4], halfExtents: [0.2, 0.15, 0.35], color: '#eab308' },
  { id: 'obs-3', position: [-1.0, 0.15, -0.5], halfExtents: [0.25, 0.15, 0.25], color: '#06b6d4' },
  { id: 'obs-4', position: [0.4, 0.15, -1.2], halfExtents: [0.4, 0.15, 0.15], color: '#ec4899' },
  // Arena perimeter walls (5m x 5m)
  { id: 'wall-n', position: [0, 0.2, 2.5], halfExtents: [2.5, 0.2, 0.05], color: '#334155' },
  { id: 'wall-s', position: [0, 0.2, -2.5], halfExtents: [2.5, 0.2, 0.05], color: '#334155' },
  { id: 'wall-e', position: [2.5, 0.2, 0], halfExtents: [0.05, 0.2, 2.5], color: '#334155' },
  { id: 'wall-w', position: [-2.5, 0.2, 0], halfExtents: [0.05, 0.2, 2.5], color: '#334155' },
];

export const ARENA_TERRAINS: TerrainZone[] = [
  {
    id: 'zone-asphalt',
    kind: 'asphalt',
    label: 'Asfalto',
    center: [0, 0.2],
    halfExtents: [0.45, 0.8],
    friction: 1.2,
    rollingDragFactor: 1.0,
    linearDamping: 0.6,
    color: '#1e293b',
  },
  {
    id: 'zone-grass',
    kind: 'grass',
    label: 'Grama',
    center: [1.55, -0.95],
    halfExtents: [0.6, 0.75],
    friction: 0.65,
    rollingDragFactor: 0.72,
    linearDamping: 2.4,
    color: '#166534',
  },
  {
    id: 'zone-ice',
    kind: 'ice',
    label: 'Gelo',
    center: [-1.45, -1.45],
    halfExtents: [0.65, 0.55],
    friction: 0.04,
    rollingDragFactor: 1.0,
    linearDamping: 0.15,
    color: '#bae6fd',
  },
];

// Double-sided 10-degree ramp bridge centered at x=-1.45, z=0.95 (flush entry y=0)
const RAMP_ALPHA = (10 * Math.PI) / 180;
const RAMP_HY = 0.02;
const RAMP_HZ = 0.3;
const RAMP_PLATEAU_HZ = 0.22;
const RAMP_Z_CENTER = 0.95;
const RAMP_H = 2 * RAMP_HZ * Math.sin(RAMP_ALPHA);
const RAMP_SPAN_Z = 2 * RAMP_HZ * Math.cos(RAMP_ALPHA);
const RAMP_UP_Z_MID = RAMP_Z_CENTER - RAMP_PLATEAU_HZ - RAMP_SPAN_Z / 2;
const RAMP_DOWN_Z_MID = RAMP_Z_CENTER + RAMP_PLATEAU_HZ + RAMP_SPAN_Z / 2;
const RAMP_Y_CENTER = RAMP_H / 2 - RAMP_HY * Math.cos(RAMP_ALPHA);
const RAMP_Z_OFFSET = RAMP_HY * Math.sin(RAMP_ALPHA);

export const ARENA_RAMPS: RampSpec[] = [
  {
    id: 'ramp-up',
    position: [-1.45, RAMP_Y_CENTER, RAMP_UP_Z_MID + RAMP_Z_OFFSET],
    halfExtents: [0.32, RAMP_HY, RAMP_HZ],
    rotationEuler: [-RAMP_ALPHA, 0, 0],
    friction: 1.0,
    color: '#475569',
  },
  {
    id: 'ramp-plateau',
    position: [-1.45, RAMP_H - RAMP_HY, RAMP_Z_CENTER],
    halfExtents: [0.32, RAMP_HY, RAMP_PLATEAU_HZ],
    rotationEuler: [0, 0, 0],
    friction: 1.0,
    color: '#64748b',
  },
  {
    id: 'ramp-down',
    position: [-1.45, RAMP_Y_CENTER, RAMP_DOWN_Z_MID - RAMP_Z_OFFSET],
    halfExtents: [0.32, RAMP_HY, RAMP_HZ],
    rotationEuler: [RAMP_ALPHA, 0, 0],
    friction: 1.0,
    color: '#475569',
  },
];

export const ARENA_GRABBABLES: ArenaGrabbable[] = [
  { id: 'grab-cube-1', shape: 'cube', position: [0.35, 0.04, 0.55], radius: 0.035, mass: 0.08, color: '#22c55e' },
  { id: 'grab-sphere-1', shape: 'sphere', position: [-0.35, 0.04, 0.65], radius: 0.035, mass: 0.06, color: '#38bdf8' },
];

export const DEFAULT_ARENA_CONFIG: ArenaConfig = {
  obstacles: ARENA_OBSTACLES,
  terrains: ARENA_TERRAINS,
  ramps: ARENA_RAMPS,
  grabbables: ARENA_GRABBABLES,
};

export function createDefaultArenaConfig(): ArenaConfig {
  return structuredClone(DEFAULT_ARENA_CONFIG);
}

export function getTerrainZoneAt(
  x: number,
  z: number,
  terrains: TerrainZone[] = ARENA_TERRAINS,
): TerrainZone | null {
  for (const zone of terrains) {
    if (
      Math.abs(x - zone.center[0]) <= zone.halfExtents[0] &&
      Math.abs(z - zone.center[1]) <= zone.halfExtents[1]
    ) {
      return zone;
    }
  }
  return null;
}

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
    rapierReadyPromise = RAPIER.init().then(() => RAPIER);
  }
  return rapierReadyPromise;
}

export type ArenaMode = 'obstacles' | 'line-track';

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
