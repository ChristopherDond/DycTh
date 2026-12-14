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
  friction?: number; // default 1.2
  color: string;
}

export interface ArenaPressurePlate {
  id: string;
  position: [number, number]; // [x, z]
  halfExtents: [number, number]; // [hx, hz]
  linkedGateId?: string;
  color: string;
}

export interface ArenaHingedGate {
  id: string;
  pivot: [number, number, number]; // [x, y, z] hinge post base
  width: number; // gate leaf length along +X in gate-local space
  height: number;
  thickness?: number; // default 0.03
  rotationY?: number; // closed yaw angle (rad)
  openAngleRad?: number; // default Math.PI / 2
  springReturn?: boolean; // gently returns to closed angle when idle
  color: string;
}

export interface ArenaConveyorZone {
  id: string;
  center: [number, number]; // [x, z]
  halfExtents: [number, number]; // [hx, hz]
  velocity: [number, number]; // [vx, vz] m/s surface drift
  color: string;
}

export interface DockingStationSpec {
  id: string;
  position: [number, number, number]; // [x, y, z] center of dock front contact face at floor level
  rotationY: number; // radians; 0 = faces -Z (receives rover heading +Z)
  smoothApproach?: boolean; // adds low-friction smooth floor pad in front of dock
  smoothFriction?: number; // default 0.06
}

export interface ArenaRealismConfig {
  enabled: boolean;
  /** Gaussian range jitter + grazing-angle specular dropout on HC-SR04 */
  hcsr04Noise?: boolean;
  /** Lower floor/tire friction so aggressive turns visibly slip */
  wheelSlip?: boolean;
  /** Deterministic left/right DC motor gain asymmetry in percent (0..15) */
  motorMismatchPct?: number;
  /** Model battery voltage sag / brownout during heavy load & motor stall peaks */
  batterySag?: boolean;
  /** Seed for reproducible PRNG noise and motor asymmetry */
  seed?: number;
}

export interface CustomLineTrackSpec {
  /** Polyline waypoints in arena world coordinates [x, z] in meters ([-2.8, 2.8]) */
  points: Array<[number, number]>;
  /** Black tape width in meters (default 0.076 m) */
  lineWidthM?: number;
  /** Connect last point back to first point (default false) */
  closed?: boolean;
}

export interface ArenaConfig {
  obstacles: ObstacleBox[];
  terrains: TerrainZone[];
  ramps: RampSpec[];
  grabbables: ArenaGrabbable[];
  dockingStation?: DockingStationSpec | null;
  realism?: ArenaRealismConfig;
  customLineTrack?: CustomLineTrackSpec | null;
  plates?: ArenaPressurePlate[];
  gates?: ArenaHingedGate[];
  conveyors?: ArenaConveyorZone[];
}

export type ArenaMode = 'obstacles' | 'line-track';

/** Returns true only when Rapier3D physics must run (arena view or experimental workbench physics). */
export function shouldLoadPhysics(viewMode: 'workbench' | ArenaMode, workbenchPhysics: boolean): boolean {
  return viewMode !== 'workbench' || workbenchPhysics;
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

export const DEFAULT_DOCKING_STATION: DockingStationSpec = {
  id: 'dock-1',
  position: [0, 0, 0.82],
  rotationY: 0,
  smoothApproach: true,
  smoothFriction: 0.06,
};

export const DEFAULT_ARENA_REALISM: Required<ArenaRealismConfig> = {
  enabled: false,
  hcsr04Noise: true,
  wheelSlip: true,
  motorMismatchPct: 4,
  batterySag: true,
  seed: 1337,
};

export const DOCK_BACKSTOP_HALF = [0.17, 0.07, 0.02] as const;
export const DOCK_SENSOR_X = 0.068; // left = -0.068, right = +0.068 in dock-local space
export const DOCK_SENSOR_Y = 0.052;
export const DOCK_SENSOR_HALF = [0.022, 0.028, 0.004] as const; // 8mm contact travel proud of backstop face
export const DOCK_SMOOTH_HALF = [0.45, 0.55] as const; // [hx, hz] centered 0.55m in front of dock (covers spawn cleanly)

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
