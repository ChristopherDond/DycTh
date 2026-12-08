import RAPIER from '@dimforge/rapier3d-compat';

export interface ObstacleBox {
  id: string;
  position: [number, number, number];
  halfExtents: [number, number, number];
  color: string;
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

export function createArenaWorld(rapier: typeof RAPIER, mode: ArenaMode = 'obstacles'): RAPIER.World {
  const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;

  // Ground floor
  const groundBody = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  const groundCol = rapier.ColliderDesc.cuboid(3, 0.05, 3)
    .setTranslation(0, -0.05, 0)
    .setFriction(1.0);
  world.createCollider(groundCol, groundBody);

  // Obstacles and walls (only perimeter walls in line-track mode)
  const items =
    mode === 'obstacles'
      ? ARENA_OBSTACLES
      : ARENA_OBSTACLES.filter((o) => o.id.startsWith('wall-'));

  for (const obs of items) {
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(...obs.position),
    );
    const col = rapier.ColliderDesc.cuboid(...obs.halfExtents).setFriction(0.6);
    world.createCollider(col, body);
  }

  return world;
}
