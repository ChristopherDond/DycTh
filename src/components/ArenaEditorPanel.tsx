import {
  type ArenaConfig,
  type ArenaGrabbable,
  createDefaultArenaConfig,
  type ObstacleBox,
  type RampSpec,
  type TerrainKind,
  type TerrainZone,
} from '../scene/PhysicsWorld';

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

const btnStyle = {
  padding: '4px 7px',
  borderRadius: 4,
  border: '1px solid #334155',
  background: '#1e293b',
  color: '#f8fafc',
  fontSize: 10.5,
  cursor: 'pointer',
} as const;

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
    <div
      style={{
        padding: 10,
        borderRadius: 8,
        background: '#111827',
        border: '1px solid #1e293b',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        fontSize: 11.5,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ color: '#38bdf8' }}>Editor de Arena 3D</strong>
        <button onClick={() => onChange(createDefaultArenaConfig())} style={btnStyle}>
          Restaurar Padrão
        </button>
      </div>

      {/* Experimental Workbench Physics Toggle */}
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 8px',
          borderRadius: 6,
          background: '#0f172a',
          border: '1px solid #1e293b',
          cursor: 'pointer',
        }}
      >
        <span style={{ color: '#cbd5e1', fontSize: 11 }}>Física na Bancada (Experimental)</span>
        <input
          type="checkbox"
          checked={workbenchPhysics}
          onChange={(e) => onToggleWorkbenchPhysics(e.target.checked)}
        />
      </label>

      {/* Quick add buttons */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <button onClick={addObstacle} style={btnStyle}>+ Obstáculo</button>
        <button onClick={addRamp} style={btnStyle}>+ Rampa 10°</button>
        <button onClick={() => addTerrain('ice')} style={btnStyle}>+ Gelo</button>
        <button onClick={() => addTerrain('grass')} style={btnStyle}>+ Grama</button>
        <button onClick={() => addGrabbable('cube')} style={btnStyle}>+ Cubo</button>
        <button onClick={() => addGrabbable('sphere')} style={btnStyle}>+ Esfera</button>
      </div>

      {/* Editable obstacles */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ color: '#94a3b8', fontSize: 11 }}>Obstáculos ({editableObstacles.length})</span>
        {editableObstacles.map((o) => (
          <div
            key={o.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 4,
              padding: '3px 6px',
              borderRadius: 4,
              background: '#0f172a',
              fontSize: 10.5,
            }}
          >
            <span style={{ color: '#e2e8f0' }}>
              {o.id} ({o.position[0].toFixed(1)}, {o.position[2].toFixed(1)})
            </span>
            <div style={{ display: 'flex', gap: 2 }}>
              <button onClick={() => nudgeObstacle(o.id, -0.2, 0)} style={btnStyle} title="Mover -X">←</button>
              <button onClick={() => nudgeObstacle(o.id, 0.2, 0)} style={btnStyle} title="Mover +X">→</button>
              <button onClick={() => nudgeObstacle(o.id, 0, 0.2)} style={btnStyle} title="Mover +Z">↑</button>
              <button onClick={() => nudgeObstacle(o.id, 0, -0.2)} style={btnStyle} title="Mover -Z">↓</button>
              <button
                onClick={() =>
                  onChange({
                    ...arenaConfig,
                    obstacles: arenaConfig.obstacles.filter((x) => x.id !== o.id),
                  })
                }
                style={{ ...btnStyle, color: '#f87171' }}
                title="Remover obstáculo"
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Editable grabbables */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ color: '#94a3b8', fontSize: 11 }}>
          Blocos Pegáveis ({arenaConfig.grabbables.length}) · Rampas ({arenaConfig.ramps.length}) · Terrenos ({arenaConfig.terrains.length})
        </span>
        {arenaConfig.grabbables.map((g) => (
          <div
            key={g.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '3px 6px',
              borderRadius: 4,
              background: '#0f172a',
              fontSize: 10.5,
            }}
          >
            <span style={{ color: '#e2e8f0' }}>
              {g.shape === 'cube' ? 'Cubo' : 'Esfera'} {g.id}
            </span>
            <button
              onClick={() =>
                onChange({
                  ...arenaConfig,
                  grabbables: arenaConfig.grabbables.filter((x) => x.id !== g.id),
                })
              }
              style={{ ...btnStyle, color: '#f87171' }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
