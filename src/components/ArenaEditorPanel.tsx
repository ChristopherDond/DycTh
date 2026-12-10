import {
  type ArenaConfig,
  type ArenaGrabbable,
  createDefaultArenaConfig,
  type ObstacleBox,
  type RampSpec,
  type TerrainKind,
  type TerrainZone,
} from '../scene/arenaConfig';
import { Button, Panel } from '../ui';

interface ArenaEditorPanelProps {
  arenaConfig: ArenaConfig;
  workbenchPhysics: boolean;
  onChange: (next: ArenaConfig) => void;
  onToggleWorkbenchPhysics: (enabled: boolean) => void;
}

const TERRAIN_PRESETS: Record<TerrainKind, Omit<TerrainZone, 'id' | 'center' | 'halfExtents'>> = {
  asphalt: { kind: 'asphalt', label: 'Asfalto', friction: 1.2, rollingDragFactor: 1.0, linearDamping: 0.6, color: '#1e293b' },
  grass: { kind: 'grass', label: 'Grama', friction: 0.65, rollingDragFactor: 0.72, linearDamping: 2.4, color: '#166534' },
  ice: { kind: 'ice', label: 'Gelo', friction: 0.04, rollingDragFactor: 1.0, linearDamping: 0.15, color: '#bae6fd' },
};

export function ArenaEditorPanel({
  arenaConfig,
  workbenchPhysics,
  onChange,
  onToggleWorkbenchPhysics,
}: ArenaEditorPanelProps) {
  const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 6)}`;

  const addObstacle = () => {
    const idx = arenaConfig.obstacles.filter((o) => !o.id.startsWith('wall-')).length;
    const obs: ObstacleBox = {
      id: uid('obs'),
      position: [((idx % 3) - 1) * 0.65, 0.15, 0.75 + Math.floor(idx / 3) * 0.45],
      halfExtents: [0.22, 0.15, 0.18],
      color: '#f97316',
    };
    onChange({ ...arenaConfig, obstacles: [...arenaConfig.obstacles, obs] });
  };

  const addRamp = () => {
    const ramp: RampSpec = {
      id: uid('ramp'),
      position: [0.85, 0.04, 0.9],
      halfExtents: [0.3, 0.02, 0.28],
      rotationEuler: [-(10 * Math.PI) / 180, 0, 0],
      friction: 1.0,
      color: '#475569',
    };
    onChange({ ...arenaConfig, ramps: [...arenaConfig.ramps, ramp] });
  };

  const addTerrain = (kind: TerrainKind) => {
    const zone: TerrainZone = {
      id: uid(`zone-${kind}`),
      ...TERRAIN_PRESETS[kind],
      center: [0.6, 0.4],
      halfExtents: [0.45, 0.45],
    };
    onChange({ ...arenaConfig, terrains: [...arenaConfig.terrains, zone] });
  };

  const addGrabbable = (shape: 'cube' | 'sphere') => {
    const idx = arenaConfig.grabbables.length;
    const item: ArenaGrabbable = {
      id: uid(`grab-${shape}`),
      shape,
      position: [-0.2 + (idx % 4) * 0.14, 0.05, 0.5],
      radius: 0.035,
      mass: 0.07,
      color: shape === 'cube' ? '#22c55e' : '#38bdf8',
    };
    onChange({ ...arenaConfig, grabbables: [...arenaConfig.grabbables, item] });
  };

  const nudgeObstacle = (id: string, dx: number, dz: number) => {
    onChange({
      ...arenaConfig,
      obstacles: arenaConfig.obstacles.map((o) =>
        o.id === id ? { ...o, position: [+(o.position[0] + dx).toFixed(2), o.position[1], +(o.position[2] + dz).toFixed(2)] } : o,
      ),
    });
  };

  const editableObstacles = arenaConfig.obstacles.filter((o) => !o.id.startsWith('wall-'));

  return (
    <Panel className="p-2.5 flex flex-col gap-2 text-[11.5px]">
      <div className="flex justify-between items-center">
        <strong className="text-accent">Editor de Arena 3D</strong>
        <Button size="xs" onClick={() => onChange(createDefaultArenaConfig())} className="text-[10.5px]">
          Restaurar Padrão
        </Button>
      </div>

      {/* Experimental Workbench Physics Toggle */}
      <label className="flex items-center justify-between px-2 py-1.5 rounded-md bg-surface-base border border-border-subtle cursor-pointer">
        <span className="text-text-secondary text-[11px]">Física na Bancada (Experimental)</span>
        <input
          type="checkbox"
          checked={workbenchPhysics}
          onChange={(e) => onToggleWorkbenchPhysics(e.target.checked)}
        />
      </label>

      {/* Quick add buttons */}
      <div className="flex flex-wrap gap-1">
        <Button size="xs" onClick={addObstacle} className="text-[10.5px]">+ Obstáculo</Button>
        <Button size="xs" onClick={addRamp} className="text-[10.5px]">+ Rampa 10°</Button>
        <Button size="xs" onClick={() => addTerrain('ice')} className="text-[10.5px]">+ Gelo</Button>
        <Button size="xs" onClick={() => addTerrain('grass')} className="text-[10.5px]">+ Grama</Button>
        <Button size="xs" onClick={() => addGrabbable('cube')} className="text-[10.5px]">+ Cubo</Button>
        <Button size="xs" onClick={() => addGrabbable('sphere')} className="text-[10.5px]">+ Esfera</Button>
      </div>

      {/* Editable obstacles */}
      <div className="flex flex-col gap-1">
        <span className="text-text-muted text-[11px]">Obstáculos ({editableObstacles.length})</span>
        {editableObstacles.map((o) => (
          <div
            key={o.id}
            className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-surface-base text-[10.5px]"
          >
            <span className="text-slate-200">
              {o.id} ({o.position[0].toFixed(1)}, {o.position[2].toFixed(1)})
            </span>
            <div className="flex gap-0.5">
              <Button size="xs" onClick={() => nudgeObstacle(o.id, -0.2, 0)} title="Mover -X" aria-label={`Mover ${o.id} para -X`} className="px-1.5 py-0.5 text-[10.5px]">←</Button>
              <Button size="xs" onClick={() => nudgeObstacle(o.id, 0.2, 0)} title="Mover +X" aria-label={`Mover ${o.id} para +X`} className="px-1.5 py-0.5 text-[10.5px]">→</Button>
              <Button size="xs" onClick={() => nudgeObstacle(o.id, 0, 0.2)} title="Mover +Z" aria-label={`Mover ${o.id} para +Z`} className="px-1.5 py-0.5 text-[10.5px]">↑</Button>
              <Button size="xs" onClick={() => nudgeObstacle(o.id, 0, -0.2)} title="Mover -Z" aria-label={`Mover ${o.id} para -Z`} className="px-1.5 py-0.5 text-[10.5px]">↓</Button>
              <Button
                size="xs"
                onClick={() =>
                  onChange({
                    ...arenaConfig,
                    obstacles: arenaConfig.obstacles.filter((x) => x.id !== o.id),
                  })
                }
                title="Remover obstáculo"
                aria-label={`Remover obstáculo ${o.id}`}
                className="px-1.5 py-0.5 text-[10.5px] text-red-400"
              >
                ×
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Editable grabbables */}
      <div className="flex flex-col gap-1">
        <span className="text-text-muted text-[11px]">
          Blocos Pegáveis ({arenaConfig.grabbables.length}) · Rampas ({arenaConfig.ramps.length}) · Terrenos ({arenaConfig.terrains.length})
        </span>
        {arenaConfig.grabbables.map((g) => (
          <div
            key={g.id}
            className="flex items-center justify-between px-1.5 py-0.5 rounded bg-surface-base text-[10.5px]"
          >
            <span className="text-slate-200">
              {g.shape === 'cube' ? 'Cubo' : 'Esfera'} {g.id}
            </span>
            <Button
              size="xs"
              onClick={() =>
                onChange({
                  ...arenaConfig,
                  grabbables: arenaConfig.grabbables.filter((x) => x.id !== g.id),
                })
              }
              aria-label={`Remover ${g.shape === 'cube' ? 'cubo' : 'esfera'} ${g.id}`}
              className="px-1.5 py-0.5 text-[10.5px] text-red-400"
            >
              ×
            </Button>
          </div>
        ))}
      </div>
    </Panel>
  );
}
