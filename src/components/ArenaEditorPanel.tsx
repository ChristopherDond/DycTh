import {
  type ArenaConfig,
  type ArenaGrabbable,
  type ArenaRealismConfig,
  createDefaultArenaConfig,
  DEFAULT_ARENA_REALISM,
  DEFAULT_DOCKING_STATION,
  type ObstacleBox,
  type RampSpec,
  type TerrainKind,
  type TerrainZone,
} from '../scene/arenaConfig';
import { useI18n } from '../i18n';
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
  const { tr } = useI18n();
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
        <strong className="text-accent">{tr('Editor de Arena 3D', '3D Arena Editor')}</strong>
        <Button size="xs" onClick={() => onChange(createDefaultArenaConfig())} className="text-[10.5px]">
          {tr('Restaurar Padrão', 'Reset Default')}
        </Button>
      </div>

      {/* Experimental Workbench Physics Toggle */}
      <label className="flex items-center justify-between px-2 py-1.5 rounded-md bg-surface-base border border-border-subtle cursor-pointer">
        <span className="text-text-secondary text-[11px]">
          {tr('Física na Bancada (Experimental)', 'Workbench Physics (Experimental)')}
        </span>
        <input
          type="checkbox"
          checked={workbenchPhysics}
          onChange={(e) => onToggleWorkbenchPhysics(e.target.checked)}
        />
      </label>

      {/* Docking station controls */}
      <div className="flex flex-col gap-1 px-2 py-1.5 rounded-md bg-surface-base border border-border-subtle">
        <div className="flex items-center justify-between gap-1">
          <span className="text-text-secondary text-[11px] font-medium">
            {tr('Estação de Acoplamento (2× Contato)', 'Docking Station (2× Contact)')}
          </span>
          <Button
            size="xs"
            onClick={() =>
              onChange({
                ...arenaConfig,
                dockingStation: arenaConfig.dockingStation ? null : { ...DEFAULT_DOCKING_STATION },
              })
            }
            className="text-[10.5px]"
          >
            {arenaConfig.dockingStation ? tr('Remover', 'Remove') : tr('+ Ativar', '+ Enable')}
          </Button>
        </div>
        {arenaConfig.dockingStation && (() => {
          const dock = arenaConfig.dockingStation;
          const updateDock = (patch: Partial<typeof dock>) =>
            onChange({ ...arenaConfig, dockingStation: { ...dock, ...patch } });
          return (
            <div className="flex flex-col gap-1 pt-0.5 text-[10.5px]">
              <label className="flex items-center justify-between cursor-pointer text-slate-200">
                <span>{tr('Área lisa na abordagem (μ = 0.06)', 'Smooth approach area (μ = 0.06)')}</span>
                <input
                  type="checkbox"
                  checked={Boolean(dock.smoothApproach)}
                  onChange={(e) => updateDock({ smoothApproach: e.target.checked })}
                />
              </label>
              <div className="flex items-center justify-between gap-1 text-slate-300">
                <span>
                  ({dock.position[0].toFixed(2)}, {dock.position[2].toFixed(2)}) · {((dock.rotationY * 180) / Math.PI).toFixed(0)}°
                </span>
                <div className="flex gap-0.5">
                  <Button size="xs" onClick={() => updateDock({ position: [+(dock.position[0] - 0.05).toFixed(2), dock.position[1], dock.position[2]] })} className="px-1.5 py-0.5 text-[10px]">←</Button>
                  <Button size="xs" onClick={() => updateDock({ position: [+(dock.position[0] + 0.05).toFixed(2), dock.position[1], dock.position[2]] })} className="px-1.5 py-0.5 text-[10px]">→</Button>
                  <Button size="xs" onClick={() => updateDock({ position: [dock.position[0], dock.position[1], +(dock.position[2] + 0.1).toFixed(2)] })} className="px-1.5 py-0.5 text-[10px]">↑</Button>
                  <Button size="xs" onClick={() => updateDock({ position: [dock.position[0], dock.position[1], +(dock.position[2] - 0.1).toFixed(2)] })} className="px-1.5 py-0.5 text-[10px]">↓</Button>
                  <Button size="xs" onClick={() => updateDock({ rotationY: +(dock.rotationY - (5 * Math.PI) / 180).toFixed(4) })} title={tr('Girar -5°', 'Rotate -5°')} className="px-1 py-0.5 text-[10px]">-5°</Button>
                  <Button size="xs" onClick={() => updateDock({ rotationY: +(dock.rotationY + (5 * Math.PI) / 180).toFixed(4) })} title={tr('Girar +5°', 'Rotate +5°')} className="px-1 py-0.5 text-[10px]">+5°</Button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Realistic physics & sensor imperfections (opt-in) */}
      <div className="flex flex-col gap-1 px-2 py-1.5 rounded-md bg-surface-base border border-border-subtle">
        <label className="flex items-center justify-between gap-1 cursor-pointer">
          <span className="text-text-secondary text-[11px] font-medium">
            {tr('Física e sensores realistas', 'Realistic physics & sensors')}
          </span>
          <input
            type="checkbox"
            checked={Boolean(arenaConfig.realism?.enabled)}
            onChange={(e) =>
              onChange({
                ...arenaConfig,
                realism: {
                  ...DEFAULT_ARENA_REALISM,
                  ...arenaConfig.realism,
                  enabled: e.target.checked,
                },
              })
            }
          />
        </label>
        {arenaConfig.realism?.enabled && (() => {
          const r: ArenaRealismConfig = { ...DEFAULT_ARENA_REALISM, ...arenaConfig.realism };
          const updateRealism = (patch: Partial<ArenaRealismConfig>) =>
            onChange({ ...arenaConfig, realism: { ...r, ...patch } });
          return (
            <div className="flex flex-col gap-1 pt-0.5 text-[10.5px]">
              <label className="flex items-center justify-between cursor-pointer text-slate-200">
                <span>{tr('Ruído + eco rasante HC-SR04', 'HC-SR04 noise + grazing dropout')}</span>
                <input
                  type="checkbox"
                  checked={r.hcsr04Noise ?? true}
                  onChange={(e) => updateRealism({ hcsr04Noise: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-slate-200">
                <span>{tr('Deslizamento das rodas', 'Wheel slip (lower grip)')}</span>
                <input
                  type="checkbox"
                  checked={r.wheelSlip ?? true}
                  onChange={(e) => updateRealism({ wheelSlip: e.target.checked })}
                />
              </label>
              <div className="flex items-center justify-between gap-1 text-slate-300">
                <span>{tr('Assimetria motores', 'Motor mismatch')}</span>
                <div className="flex gap-0.5">
                  {[0, 2, 4, 8].map((pct) => (
                    <Button
                      key={pct}
                      size="xs"
                      onClick={() => updateRealism({ motorMismatchPct: pct })}
                      className={`px-1.5 py-0.5 text-[10px] ${(r.motorMismatchPct ?? 4) === pct ? 'bg-accent-solid text-white' : ''}`}
                    >
                      ±{pct}%
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Quick add buttons */}
      <div className="flex flex-wrap gap-1">
        <Button size="xs" onClick={addObstacle} className="text-[10.5px]">{tr('+ Obstáculo', '+ Obstacle')}</Button>
        <Button size="xs" onClick={addRamp} className="text-[10.5px]">{tr('+ Rampa 10°', '+ 10° Ramp')}</Button>
        <Button size="xs" onClick={() => addTerrain('ice')} className="text-[10.5px]">{tr('+ Gelo', '+ Ice')}</Button>
        <Button size="xs" onClick={() => addTerrain('grass')} className="text-[10.5px]">{tr('+ Grama', '+ Grass')}</Button>
        <Button size="xs" onClick={() => addGrabbable('cube')} className="text-[10.5px]">{tr('+ Cubo', '+ Cube')}</Button>
        <Button size="xs" onClick={() => addGrabbable('sphere')} className="text-[10.5px]">{tr('+ Esfera', '+ Sphere')}</Button>
      </div>

      {/* Editable obstacles */}
      <div className="flex flex-col gap-1">
        <span className="text-text-muted text-[11px]">
          {tr('Obstáculos', 'Obstacles')} ({editableObstacles.length})
        </span>
        {editableObstacles.map((o) => (
          <div
            key={o.id}
            className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-surface-base text-[10.5px]"
          >
            <span className="text-slate-200">
              {o.id} ({o.position[0].toFixed(1)}, {o.position[2].toFixed(1)})
            </span>
            <div className="flex gap-0.5">
              <Button size="xs" onClick={() => nudgeObstacle(o.id, -0.2, 0)} title={tr('Mover -X', 'Move -X')} aria-label={tr(`Mover ${o.id} para -X`, `Move ${o.id} to -X`)} className="px-1.5 py-0.5 text-[10.5px]">←</Button>
              <Button size="xs" onClick={() => nudgeObstacle(o.id, 0.2, 0)} title={tr('Mover +X', 'Move +X')} aria-label={tr(`Mover ${o.id} para +X`, `Move ${o.id} to +X`)} className="px-1.5 py-0.5 text-[10.5px]">→</Button>
              <Button size="xs" onClick={() => nudgeObstacle(o.id, 0, 0.2)} title={tr('Mover +Z', 'Move +Z')} aria-label={tr(`Mover ${o.id} para +Z`, `Move ${o.id} to +Z`)} className="px-1.5 py-0.5 text-[10.5px]">↑</Button>
              <Button size="xs" onClick={() => nudgeObstacle(o.id, 0, -0.2)} title={tr('Mover -Z', 'Move -Z')} aria-label={tr(`Mover ${o.id} para -Z`, `Move ${o.id} to -Z`)} className="px-1.5 py-0.5 text-[10.5px]">↓</Button>
              <Button
                size="xs"
                onClick={() =>
                  onChange({
                    ...arenaConfig,
                    obstacles: arenaConfig.obstacles.filter((x) => x.id !== o.id),
                  })
                }
                title={tr('Remover obstáculo', 'Remove obstacle')}
                aria-label={tr(`Remover obstáculo ${o.id}`, `Remove obstacle ${o.id}`)}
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
          {tr(
            `Blocos Pegáveis (${arenaConfig.grabbables.length}) · Rampas (${arenaConfig.ramps.length}) · Terrenos (${arenaConfig.terrains.length})`,
            `Grabbables (${arenaConfig.grabbables.length}) · Ramps (${arenaConfig.ramps.length}) · Terrains (${arenaConfig.terrains.length})`,
          )}
        </span>
        {arenaConfig.grabbables.map((g) => (
          <div
            key={g.id}
            className="flex items-center justify-between px-1.5 py-0.5 rounded bg-surface-base text-[10.5px]"
          >
            <span className="text-slate-200">
              {g.shape === 'cube' ? tr('Cubo', 'Cube') : tr('Esfera', 'Sphere')} {g.id}
            </span>
            <Button
              size="xs"
              onClick={() =>
                onChange({
                  ...arenaConfig,
                  grabbables: arenaConfig.grabbables.filter((x) => x.id !== g.id),
                })
              }
              aria-label={tr(
                `Remover ${g.shape === 'cube' ? 'cubo' : 'esfera'} ${g.id}`,
                `Remove ${g.shape === 'cube' ? 'cube' : 'sphere'} ${g.id}`,
              )}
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
