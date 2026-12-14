import { useEffect, useRef, useState } from 'react';
import type { PlacedComponent } from '../catalog/components';
import {
  type ArenaConfig,
  type ArenaConveyorZone,
  type ArenaGrabbable,
  type ArenaHingedGate,
  type ArenaPressurePlate,
  type ArenaRealismConfig,
  createDefaultArenaConfig,
  DEFAULT_ARENA_REALISM,
  DEFAULT_DOCKING_STATION,
  type ObstacleBox,
  type RampSpec,
  type TerrainKind,
  type TerrainZone,
} from '../scene/arenaConfig';
import {
  ARENA_SIZE_M,
  createFigure8Track,
  createSCurveTrack,
  createTrackCanvas,
} from '../scene/lineTrack';
import {
  addChildLinkToAssembly,
  type AssemblyActuatorKind,
  type AssemblyJointKind,
  type AssemblySnapFace,
  createAssemblyTemplate,
  removeLinkFromAssembly,
  type RobotAssemblySpec,
} from '../scene/robotAssembly';
import { useI18n } from '../i18n';
import { Button, Panel } from '../ui';

interface ArenaEditorPanelProps {
  arenaConfig: ArenaConfig;
  robotAssembly?: RobotAssemblySpec | null;
  components?: PlacedComponent[];
  workbenchPhysics: boolean;
  onChange: (next: ArenaConfig) => void;
  onRobotAssemblyChange?: (next: RobotAssemblySpec | null) => void;
  onToggleWorkbenchPhysics: (enabled: boolean) => void;
}

const TERRAIN_PRESETS: Record<TerrainKind, Omit<TerrainZone, 'id' | 'center' | 'halfExtents'>> = {
  asphalt: { kind: 'asphalt', label: 'Asfalto', friction: 1.2, rollingDragFactor: 1.0, linearDamping: 0.6, color: '#1e293b' },
  grass: { kind: 'grass', label: 'Grama', friction: 0.65, rollingDragFactor: 0.72, linearDamping: 2.4, color: '#166534' },
  ice: { kind: 'ice', label: 'Gelo', friction: 0.04, rollingDragFactor: 1.0, linearDamping: 0.15, color: '#bae6fd' },
};

export function ArenaEditorPanel({
  arenaConfig,
  robotAssembly = null,
  components = [],
  workbenchPhysics,
  onChange,
  onRobotAssemblyChange,
  onToggleWorkbenchPhysics,
}: ArenaEditorPanelProps) {
  const { tr } = useI18n();
  const [snapParentId, setSnapParentId] = useState<string>('');
  const [snapFace, setSnapFace] = useState<AssemblySnapFace>('top');
  const [snapJoint, setSnapJoint] = useState<AssemblyJointKind>('revolute');
  const trackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingTrackRef = useRef(false);
  const draftTrackPtsRef = useRef<Array<[number, number]>>([]);

  useEffect(() => {
    const canvas = trackCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const preview = createTrackCanvas(180, arenaConfig.customLineTrack);
    ctx.clearRect(0, 0, 180, 180);
    ctx.drawImage(preview, 0, 0, 180, 180);
    // Mark robot origin (0, 0)
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(90, 90, 4, 0, Math.PI * 2);
    ctx.fill();
  }, [arenaConfig.customLineTrack]);

  const canvasEventToArenaPoint = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const nz = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const wx = +(nx * ARENA_SIZE_M - ARENA_SIZE_M / 2).toFixed(3);
    const wz = +(nz * ARENA_SIZE_M - ARENA_SIZE_M / 2).toFixed(3);
    return [Math.max(-2.6, Math.min(2.6, wx)), Math.max(-2.6, Math.min(2.6, wz))];
  };
  const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 6)}`;
  const servoComps = components.filter((c) => c.type === 'servo');
  const stepperComps = components.filter((c) => c.type === 'stepper_nema17');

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

  const addGrabbable = (shape: 'cube' | 'sphere', heavy = false) => {
    const idx = arenaConfig.grabbables.length;
    const item: ArenaGrabbable = {
      id: uid(`grab-${heavy ? 'heavy' : shape}`),
      shape,
      position: [-0.2 + (idx % 4) * 0.14, heavy ? 0.06 : 0.05, 0.5],
      radius: heavy ? 0.05 : 0.035,
      mass: heavy ? 0.35 : 0.07,
      friction: heavy ? 1.5 : 1.2,
      color: heavy ? '#b45309' : shape === 'cube' ? '#22c55e' : '#38bdf8',
    };
    onChange({ ...arenaConfig, grabbables: [...arenaConfig.grabbables, item] });
  };

  const addGate = () => {
    const existing = arenaConfig.gates ?? [];
    const gate: ArenaHingedGate = {
      id: uid('gate'),
      pivot: [-0.3, 0, 0.95 + existing.length * 0.35],
      width: 0.6,
      height: 0.22,
      thickness: 0.03,
      rotationY: 0,
      openAngleRad: Math.PI / 2,
      springReturn: true,
      color: '#eab308',
    };
    onChange({ ...arenaConfig, gates: [...existing, gate] });
  };

  const addPlate = () => {
    const existing = arenaConfig.plates ?? [];
    const lastGate = (arenaConfig.gates ?? []).slice(-1)[0];
    const plate: ArenaPressurePlate = {
      id: uid('plate'),
      position: [0, 0.45 + existing.length * 0.3],
      halfExtents: [0.18, 0.18],
      ...(lastGate ? { linkedGateId: lastGate.id } : {}),
      color: '#f97316',
    };
    onChange({ ...arenaConfig, plates: [...existing, plate] });
  };

  const addConveyor = () => {
    const existing = arenaConfig.conveyors ?? [];
    const conv: ArenaConveyorZone = {
      id: uid('conv'),
      center: [0.75, 0.4 + existing.length * 0.4],
      halfExtents: [0.22, 0.55],
      velocity: [0, 0.45],
      color: '#1e293b',
    };
    onChange({ ...arenaConfig, conveyors: [...existing, conv] });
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

      {/* Modular Mechanism Builder (Links + Free Joints) */}
      {onRobotAssemblyChange && (
        <div className="flex flex-col gap-1.5 px-2 py-1.5 rounded-md bg-surface-base border border-border-subtle">
          <div className="flex items-center justify-between gap-1">
            <span className="text-text-secondary text-[11px] font-medium">
              {tr('Construtor de Mecanismo (Elos + Juntas)', 'Mechanism Builder (Links + Joints)')}
            </span>
            {robotAssembly && (
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(null)}
                className="text-[10px] text-red-400"
              >
                {tr('Remover', 'Remove')}
              </Button>
            )}
          </div>
          {!robotAssembly ? (
            <div className="flex flex-wrap gap-1">
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(createAssemblyTemplate('linear-elevator', servoComps.map((s) => s.id)))}
                className="text-[10.5px]"
              >
                {tr('+ Elevador Linear', '+ Linear Elevator')}
              </Button>
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(createAssemblyTemplate('arm-4dof', servoComps.map((s) => s.id)))}
                className="text-[10.5px]"
              >
                {tr('+ Braço 4-DOF', '+ 4-DOF Arm')}
              </Button>
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(createAssemblyTemplate('quadruped-4servo', servoComps.map((s) => s.id)))}
                className="text-[10.5px]"
              >
                {tr('+ Quadrúpede 4× Servo', '+ 4× Servo Quadruped')}
              </Button>
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(createAssemblyTemplate('pan-tilt-turret', servoComps.map((s) => s.id)))}
                className="text-[10.5px]"
              >
                {tr('+ Torre Pan-Tilt', '+ Pan-Tilt Turret')}
              </Button>
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(createAssemblyTemplate('scissor-gripper', servoComps.map((s) => s.id)))}
                className="text-[10.5px]"
              >
                {tr('+ Garra Paralela', '+ Parallel Gripper')}
              </Button>
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(createAssemblyTemplate('rover-4wd-modular'))}
                className="text-[10.5px]"
              >
                {tr('+ Rover 4WD Modular', '+ Modular 4WD Rover')}
              </Button>
              <Button
                size="xs"
                onClick={() => onRobotAssemblyChange(createAssemblyTemplate('empty-base'))}
                className="text-[10.5px]"
              >
                {tr('+ Base Vazia', '+ Empty Base')}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 text-[10.5px]">
              <div className="flex justify-between text-slate-300">
                <strong>{robotAssembly.name}</strong>
                <span>
                  {robotAssembly.links.length} {tr('elos', 'links')} · {robotAssembly.joints.length} {tr('juntas', 'joints')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <select
                  aria-label={tr('Elo pai', 'Parent link')}
                  value={
                    robotAssembly.links.some((l) => l.id === snapParentId)
                      ? snapParentId
                      : (robotAssembly.links[robotAssembly.links.length - 1]?.id ?? '')
                  }
                  onChange={(e) => setSnapParentId(e.target.value)}
                  className="bg-surface-elevated border border-border-strong rounded px-1 py-0.5 text-[10px] text-text-primary"
                >
                  {robotAssembly.links.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={tr('Face de encaixe', 'Snap face')}
                  value={snapFace}
                  onChange={(e) => setSnapFace(e.target.value as AssemblySnapFace)}
                  className="bg-surface-elevated border border-border-strong rounded px-1 py-0.5 text-[10px] text-text-primary"
                >
                  <option value="top">{tr('Topo', 'Top')}</option>
                  <option value="front">{tr('Frente', 'Front')}</option>
                  <option value="rear">{tr('Trás', 'Rear')}</option>
                  <option value="left">{tr('Esq', 'Left')}</option>
                  <option value="right">{tr('Dir', 'Right')}</option>
                </select>
                <select
                  aria-label={tr('Tipo de junta', 'Joint kind')}
                  value={snapJoint}
                  onChange={(e) => setSnapJoint(e.target.value as AssemblyJointKind)}
                  className="bg-surface-elevated border border-border-strong rounded px-1 py-0.5 text-[10px] text-text-primary"
                >
                  <option value="revolute">{tr('Rotativa', 'Revolute')}</option>
                  <option value="prismatic">{tr('Linear', 'Prismatic')}</option>
                  <option value="fixed">{tr('Fixa', 'Fixed')}</option>
                </select>
                <Button
                  size="xs"
                  onClick={() => {
                    const parentId =
                      robotAssembly.links.some((l) => l.id === snapParentId)
                        ? snapParentId
                        : (robotAssembly.links[robotAssembly.links.length - 1]?.id ?? '');
                    if (!parentId) return;
                    onRobotAssemblyChange(
                      addChildLinkToAssembly(robotAssembly, parentId, snapFace, snapJoint, {
                        actuatorComponentId: servoComps[0]?.id,
                      }),
                    );
                  }}
                  className="text-[10px]"
                >
                  {tr('+ Elo', '+ Link')}
                </Button>
              </div>
              {robotAssembly.joints
                .filter((j) => j.kind !== 'fixed')
                .map((j) => {
                  const val =
                    j.actuatorKind === 'servo' && j.actuatorComponentId
                      ? `servo:${j.actuatorComponentId}`
                      : j.actuatorKind === 'stepper' && j.actuatorComponentId
                        ? `stepper:${j.actuatorComponentId}`
                        : (j.actuatorKind ?? 'none');
                  return (
                    <div key={j.id} className="flex items-center justify-between gap-1 text-slate-300">
                      <span className="truncate">{j.label}</span>
                      <div className="flex items-center gap-0.5">
                        <select
                          aria-label={tr(`Atuador da junta ${j.label}`, `Joint ${j.label} actuator`)}
                          value={val}
                          onChange={(e) => {
                            const raw = e.target.value;
                            let actuatorKind: AssemblyActuatorKind = 'none';
                            let actuatorComponentId: string | undefined;
                            if (raw.startsWith('servo:')) {
                              actuatorKind = 'servo';
                              actuatorComponentId = raw.slice(6);
                            } else if (raw.startsWith('stepper:')) {
                              actuatorKind = 'stepper';
                              actuatorComponentId = raw.slice(8);
                            } else if (raw === 'motor_left' || raw === 'motor_right') {
                              actuatorKind = raw;
                            }
                            onRobotAssemblyChange({
                              ...robotAssembly,
                              joints: robotAssembly.joints.map((item) =>
                                item.id === j.id
                                  ? { ...item, actuatorKind, actuatorComponentId }
                                  : item,
                              ),
                            });
                          }}
                          className="bg-surface-elevated border border-border-strong rounded px-1 py-0.5 text-[10px] text-text-primary max-w-[115px]"
                        >
                          <option value="none">{tr('Livre', 'Free')}</option>
                          <option value="motor_left">{tr('Motor Esq', 'Left Motor')}</option>
                          <option value="motor_right">{tr('Motor Dir', 'Right Motor')}</option>
                          {servoComps.map((s) => (
                            <option key={s.id} value={`servo:${s.id}`}>
                              Servo: {s.label}
                            </option>
                          ))}
                          {stepperComps.map((s) => (
                            <option key={s.id} value={`stepper:${s.id}`}>
                              Stepper: {s.label}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="xs"
                          onClick={() => onRobotAssemblyChange(removeLinkFromAssembly(robotAssembly, j.childLinkId))}
                          title={tr('Remover elo e sub-elos', 'Remove link and children')}
                          aria-label={tr(`Remover elo ${j.childLinkId}`, `Remove link ${j.childLinkId}`)}
                          className="px-1 py-0.5 text-[10px] text-red-400"
                        >
                          ×
                        </Button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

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
              <label className="flex items-center justify-between cursor-pointer text-slate-200">
                <span>{tr('Queda de tensão / Brownout', 'Battery voltage sag / Brownout')}</span>
                <input
                  type="checkbox"
                  checked={r.batterySag ?? true}
                  onChange={(e) => updateRealism({ batterySag: e.target.checked })}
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

      {/* Freehand Line-Follower Track Editor (C4) */}
      <div className="flex flex-col gap-1.5 px-2 py-1.5 rounded-md bg-surface-base border border-border-subtle">
        <div className="flex items-center justify-between gap-1">
          <span className="text-text-secondary text-[11px] font-medium">
            {tr('Pista Seguidor de Linha (Desenho Livre)', 'Line-Follower Track (Freehand)')}
          </span>
          {arenaConfig.customLineTrack && (
            <Button
              size="xs"
              onClick={() => onChange({ ...arenaConfig, customLineTrack: null })}
              className="text-[10px] text-amber-300"
            >
              {tr('Padrão', 'Default')}
            </Button>
          )}
        </div>
        <div className="flex items-start gap-2">
          <canvas
            ref={trackCanvasRef}
            width={180}
            height={180}
            aria-label={tr('Desenhar pista do seguidor de linha', 'Draw line-follower track')}
            className="w-[120px] h-[120px] rounded border border-border-strong cursor-crosshair touch-none shrink-0"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drawingTrackRef.current = true;
              const pt = canvasEventToArenaPoint(e);
              draftTrackPtsRef.current = [pt];
            }}
            onPointerMove={(e) => {
              if (!drawingTrackRef.current) return;
              const pt = canvasEventToArenaPoint(e);
              const pts = draftTrackPtsRef.current;
              const last = pts[pts.length - 1];
              if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 0.08) {
                pts.push(pt);
                if (pts.length >= 2) {
                  onChange({
                    ...arenaConfig,
                    customLineTrack: {
                      points: pts.slice(0, 480),
                      lineWidthM: arenaConfig.customLineTrack?.lineWidthM ?? 0.08,
                      closed: arenaConfig.customLineTrack?.closed ?? false,
                    },
                  });
                }
              }
            }}
            onPointerUp={() => {
              drawingTrackRef.current = false;
            }}
          />
          <div className="flex flex-col gap-1 flex-1 min-w-0 text-[10.5px]">
            <span className="text-text-muted leading-tight">
              {tr(
                'Desenhe com o mouse/toque. Ponto azul = início do robô.',
                'Draw with mouse/touch. Blue dot = robot start.',
              )}
            </span>
            <div className="flex flex-wrap gap-1">
              <Button
                size="xs"
                onClick={() => onChange({ ...arenaConfig, customLineTrack: createFigure8Track() })}
                className="text-[10px]"
              >
                {tr('Pista 8', 'Figure-8')}
              </Button>
              <Button
                size="xs"
                onClick={() => onChange({ ...arenaConfig, customLineTrack: createSCurveTrack() })}
                className="text-[10px]"
              >
                {tr('Curva S', 'S-Curve')}
              </Button>
              {arenaConfig.customLineTrack && (
                <Button
                  size="xs"
                  onClick={() =>
                    onChange({
                      ...arenaConfig,
                      customLineTrack: {
                        ...arenaConfig.customLineTrack!,
                        closed: !arenaConfig.customLineTrack!.closed,
                      },
                    })
                  }
                  className="text-[10px]"
                >
                  {arenaConfig.customLineTrack.closed ? tr('Abrir', 'Open') : tr('Fechar', 'Close')}
                </Button>
              )}
            </div>
            {arenaConfig.customLineTrack && (
              <label className="flex items-center justify-between gap-1 text-[10px] text-slate-300">
                <span>
                  {tr('Largura', 'Width')}: {Math.round((arenaConfig.customLineTrack.lineWidthM ?? 0.08) * 100)} cm
                </span>
                <input
                  type="range"
                  min={4}
                  max={16}
                  step={1}
                  value={Math.round((arenaConfig.customLineTrack.lineWidthM ?? 0.08) * 100)}
                  onChange={(e) =>
                    onChange({
                      ...arenaConfig,
                      customLineTrack: {
                        ...arenaConfig.customLineTrack!,
                        lineWidthM: Number(e.target.value) / 100,
                      },
                    })
                  }
                  className="w-16"
                />
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Quick add buttons */}
      <div className="flex flex-wrap gap-1">
        <Button size="xs" onClick={addObstacle} className="text-[10.5px]">{tr('+ Obstáculo', '+ Obstacle')}</Button>
        <Button size="xs" onClick={addRamp} className="text-[10.5px]">{tr('+ Rampa 10°', '+ 10° Ramp')}</Button>
        <Button size="xs" onClick={() => addTerrain('ice')} className="text-[10.5px]">{tr('+ Gelo', '+ Ice')}</Button>
        <Button size="xs" onClick={() => addTerrain('grass')} className="text-[10.5px]">{tr('+ Grama', '+ Grass')}</Button>
        <Button size="xs" onClick={() => addGrabbable('cube')} className="text-[10.5px]">{tr('+ Cubo', '+ Cube')}</Button>
        <Button size="xs" onClick={() => addGrabbable('cube', true)} className="text-[10.5px]">{tr('+ Caixa Pesada', '+ Heavy Crate')}</Button>
        <Button size="xs" onClick={() => addGrabbable('sphere')} className="text-[10.5px]">{tr('+ Esfera', '+ Sphere')}</Button>
        <Button size="xs" onClick={addGate} className="text-[10.5px]">{tr('+ Cancela', '+ Hinged Gate')}</Button>
        <Button size="xs" onClick={addPlate} className="text-[10.5px]">{tr('+ Botão Chão', '+ Floor Plate')}</Button>
        <Button size="xs" onClick={addConveyor} className="text-[10.5px]">{tr('+ Esteira', '+ Conveyor')}</Button>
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
            `Pegáveis (${arenaConfig.grabbables.length}) · Cancelas (${arenaConfig.gates?.length ?? 0}) · Botões (${arenaConfig.plates?.length ?? 0}) · Esteiras (${arenaConfig.conveyors?.length ?? 0})`,
            `Grabbables (${arenaConfig.grabbables.length}) · Gates (${arenaConfig.gates?.length ?? 0}) · Plates (${arenaConfig.plates?.length ?? 0}) · Conveyors (${arenaConfig.conveyors?.length ?? 0})`,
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
        {(arenaConfig.gates ?? []).map((g) => (
          <div key={g.id} className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-surface-base text-[10.5px]">
            <span className="text-slate-200 truncate">
              {tr('Cancela', 'Gate')} {g.id} ({g.pivot[0].toFixed(1)}, {g.pivot[2].toFixed(1)})
            </span>
            <div className="flex gap-0.5">
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, gates: (arenaConfig.gates ?? []).map((x) => x.id === g.id ? { ...x, pivot: [+(x.pivot[0] - 0.15).toFixed(2), x.pivot[1], x.pivot[2]] } : x) })} className="px-1 py-0.5 text-[10px]">←</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, gates: (arenaConfig.gates ?? []).map((x) => x.id === g.id ? { ...x, pivot: [+(x.pivot[0] + 0.15).toFixed(2), x.pivot[1], x.pivot[2]] } : x) })} className="px-1 py-0.5 text-[10px]">→</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, gates: (arenaConfig.gates ?? []).map((x) => x.id === g.id ? { ...x, pivot: [x.pivot[0], x.pivot[1], +(x.pivot[2] + 0.15).toFixed(2)] } : x) })} className="px-1 py-0.5 text-[10px]">↑</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, gates: (arenaConfig.gates ?? []).map((x) => x.id === g.id ? { ...x, pivot: [x.pivot[0], x.pivot[1], +(x.pivot[2] - 0.15).toFixed(2)] } : x) })} className="px-1 py-0.5 text-[10px]">↓</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, gates: (arenaConfig.gates ?? []).filter((x) => x.id !== g.id) })} aria-label={tr(`Remover cancela ${g.id}`, `Remove gate ${g.id}`)} className="px-1 py-0.5 text-[10px] text-red-400">×</Button>
            </div>
          </div>
        ))}
        {(arenaConfig.plates ?? []).map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-surface-base text-[10.5px]">
            <span className="text-slate-200 truncate">
              {tr('Botão', 'Plate')} {p.id} ({p.position[0].toFixed(1)}, {p.position[1].toFixed(1)})
            </span>
            <div className="flex gap-0.5">
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, plates: (arenaConfig.plates ?? []).map((x) => x.id === p.id ? { ...x, position: [+(x.position[0] - 0.15).toFixed(2), x.position[1]] } : x) })} className="px-1 py-0.5 text-[10px]">←</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, plates: (arenaConfig.plates ?? []).map((x) => x.id === p.id ? { ...x, position: [+(x.position[0] + 0.15).toFixed(2), x.position[1]] } : x) })} className="px-1 py-0.5 text-[10px]">→</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, plates: (arenaConfig.plates ?? []).map((x) => x.id === p.id ? { ...x, position: [x.position[0], +(x.position[1] + 0.15).toFixed(2)] } : x) })} className="px-1 py-0.5 text-[10px]">↑</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, plates: (arenaConfig.plates ?? []).map((x) => x.id === p.id ? { ...x, position: [x.position[0], +(x.position[1] - 0.15).toFixed(2)] } : x) })} className="px-1 py-0.5 text-[10px]">↓</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, plates: (arenaConfig.plates ?? []).filter((x) => x.id !== p.id) })} aria-label={tr(`Remover botão ${p.id}`, `Remove plate ${p.id}`)} className="px-1 py-0.5 text-[10px] text-red-400">×</Button>
            </div>
          </div>
        ))}
        {(arenaConfig.conveyors ?? []).map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-surface-base text-[10.5px]">
            <span className="text-slate-200 truncate">
              {tr('Esteira', 'Conveyor')} {c.id} ({c.center[0].toFixed(1)}, {c.center[1].toFixed(1)})
            </span>
            <div className="flex gap-0.5">
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, conveyors: (arenaConfig.conveyors ?? []).map((x) => x.id === c.id ? { ...x, center: [+(x.center[0] - 0.15).toFixed(2), x.center[1]] } : x) })} className="px-1 py-0.5 text-[10px]">←</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, conveyors: (arenaConfig.conveyors ?? []).map((x) => x.id === c.id ? { ...x, center: [+(x.center[0] + 0.15).toFixed(2), x.center[1]] } : x) })} className="px-1 py-0.5 text-[10px]">→</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, conveyors: (arenaConfig.conveyors ?? []).map((x) => x.id === c.id ? { ...x, center: [x.center[0], +(x.center[1] + 0.15).toFixed(2)] } : x) })} className="px-1 py-0.5 text-[10px]">↑</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, conveyors: (arenaConfig.conveyors ?? []).map((x) => x.id === c.id ? { ...x, center: [x.center[0], +(x.center[1] - 0.15).toFixed(2)] } : x) })} className="px-1 py-0.5 text-[10px]">↓</Button>
              <Button size="xs" onClick={() => onChange({ ...arenaConfig, conveyors: (arenaConfig.conveyors ?? []).filter((x) => x.id !== c.id) })} aria-label={tr(`Remover esteira ${c.id}`, `Remove conveyor ${c.id}`)} className="px-1 py-0.5 text-[10px] text-red-400">×</Button>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
