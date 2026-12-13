import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Lightformer, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { ComponentType, PlacedComponent, WireConnection } from '../catalog/components';
import { useI18n } from '../i18n';
import type { WorkspaceViewMode } from '../projects/projectStore';
import { resizeCanvasToThumbnail } from '../projects/thumbnail';
import type { SimBridge, SimTelemetry } from '../sim/simBridge';
import {
  type ArenaConfig,
  type ArenaGrabbable,
  type ArenaMode,
  DEFAULT_ARENA_CONFIG,
  shouldLoadPhysics,
} from './arenaConfig';
import { createTrackCanvas } from './lineTrack';
import { PendingWireStart, WorkbenchScene } from './WorkbenchScene';

const RobotChassis = lazy(() =>
  import('./RobotChassis').then((m) => ({ default: m.RobotChassis })),
);
const DynamicGrabbables = lazy(() =>
  import('./ArticulatedArmPhysics').then((m) => ({ default: m.DynamicGrabbables })),
);
const ArticulatedArmPhysics = lazy(() =>
  import('./ArticulatedArmPhysics').then((m) => ({ default: m.ArticulatedArmPhysics })),
);

interface SceneCanvasProps {
  viewMode: WorkspaceViewMode;
  components: PlacedComponent[];
  wires: WireConnection[];
  telemetry: SimTelemetry;
  bridge: SimBridge;
  resetCounter: number;
  arenaConfig?: ArenaConfig;
  workbenchPhysics?: boolean;
  selectedComponentId: string | null;
  selectedWireId: string | null;
  highlightedIds?: string[];
  highlightedTarget?: { componentType?: ComponentType; pinId?: string } | null;
  pendingWireStart: PendingWireStart | null;
  wireColor: string;
  onSelectComponent: (id: string | null) => void;
  onSelectWire: (id: string | null) => void;
  onMoveComponent: (id: string, pos: [number, number, number]) => void;
  onDragStart?: () => void;
  onDragEnd?: (moved: boolean) => void;
  onPinClick: (componentId: string, pinId: string) => void;
  onButtonPress: (componentId: string, pressed: boolean) => void;
  onKeypadPress?: (componentId: string, key: string | null) => void;
  onHoverPin: (text: string | null) => void;
  captureThumbnailRef?: React.MutableRefObject<(() => string | null) | null>;
}

const WORKBENCH_TEST_BLOCKS: ArenaGrabbable[] = [
  { id: 'wb-cube', shape: 'cube', position: [0.02, 0.014, -0.05], radius: 0.011, mass: 0.02, color: '#22c55e' },
  { id: 'wb-sphere', shape: 'sphere', position: [-0.03, 0.014, -0.06], radius: 0.011, mass: 0.02, color: '#38bdf8' },
];

type CameraPreset = 'perspective' | 'top';

function WorkbenchCameraRig({
  preset,
  presetSeq,
  controlsRef,
}: {
  preset: CameraPreset;
  presetSeq: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();
  useEffect(() => {
    if (presetSeq === 0) return;
    if (preset === 'top') {
      camera.position.set(0, 0.44, 0.001);
    } else {
      camera.position.set(0, 0.34, 0.24);
    }
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [preset, presetSeq, camera, controlsRef]);
  return null;
}

function ThumbnailCaptureBridge({
  captureRef,
}: {
  captureRef: React.MutableRefObject<(() => string | null) | null>;
}) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    captureRef.current = () => {
      try {
        gl.render(scene, camera);
        return resizeCanvasToThumbnail(gl.domElement);
      } catch {
        return null;
      }
    };
    return () => {
      captureRef.current = null;
    };
  }, [gl, scene, camera, captureRef]);
  return null;
}

export function SceneCanvas({
  viewMode,
  components,
  wires,
  telemetry,
  bridge,
  resetCounter,
  arenaConfig,
  workbenchPhysics = false,
  selectedComponentId,
  selectedWireId,
  highlightedIds = [],
  highlightedTarget = null,
  pendingWireStart,
  wireColor,
  onSelectComponent,
  onSelectWire,
  onMoveComponent,
  onDragStart,
  onDragEnd,
  onPinClick,
  onButtonPress,
  onKeypadPress,
  onHoverPin,
  captureThumbnailRef,
}: SceneCanvasProps) {
  const { tr } = useI18n();
  const [dragging, setDragging] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('perspective');
  const [cameraPresetSeq, setCameraPresetSeq] = useState(0);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const arenaMode: ArenaMode = viewMode === 'line-track' ? 'line-track' : 'obstacles';
  const activeArena = arenaConfig ?? DEFAULT_ARENA_CONFIG;
  const armComp = useMemo(() => components.find((c) => c.type === 'robot_arm_3dof') ?? null, [components]);
  const hasChassis = useMemo(() => components.some((c) => c.type === 'robot_chassis'), [components]);
  const contactShadowKey = useMemo(
    () =>
      components
        .map((c) => `${c.id}:${c.position[0].toFixed(3)},${c.position[2].toFixed(3)},${c.rotationY.toFixed(2)}`)
        .join('|'),
    [components],
  );

  const [rapierState, setRapierState] = useState<{
    rapier: typeof RAPIER;
    world: RAPIER.World;
  } | null>(null);

  const trackTexture = useMemo(() => {
    const canvas = createTrackCanvas(1024);
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    return tex;
  }, []);

  useEffect(() => {
    const needPhysics = shouldLoadPhysics(viewMode, workbenchPhysics);
    if (!needPhysics) {
      setRapierState(null);
      return;
    }
    let active = true;
    let createdWorld: RAPIER.World | null = null;
    let physicsMod: typeof import('./PhysicsWorld') | null = null;

    import('./PhysicsWorld').then(async (pw) => {
      physicsMod = pw;
      const rapier = await pw.initRapier();
      if (!active) return;
      createdWorld =
        viewMode === 'workbench'
          ? pw.createWorkbenchPhysicsWorld(rapier)
          : pw.createArenaWorld(rapier, arenaMode, activeArena);
      setRapierState({ rapier, world: createdWorld });
    });

    return () => {
      active = false;
      setRapierState(null);
      const w = createdWorld;
      createdWorld = null;
      if (w && physicsMod) {
        physicsMod.markWorldFreed(w);
        queueMicrotask(() => w.free());
      }
    };
  }, [viewMode, arenaMode, workbenchPhysics, activeArena]);

  const visibleObstacles =
    arenaMode === 'obstacles'
      ? activeArena.obstacles
      : activeArena.obstacles.filter((o) => o.id.startsWith('wall-'));

  const cameraPos: [number, number, number] =
    viewMode === 'workbench' ? [0, 0.34, 0.24] : [1.8, 1.8, 2.2];

  return (
    <div style={{ flex: 1, height: '100%', position: 'relative', background: '#0b1120', touchAction: 'none' }}>
      <Canvas
        key={viewMode === 'workbench' ? 'cam-wb' : 'cam-arena'}
        shadows
        dpr={[1, 2]}
        camera={{ position: cameraPos, fov: 48, near: 0.01, far: 40 }}
      >
        <color attach="background" args={['#0b1120']} />
        {captureThumbnailRef && <ThumbnailCaptureBridge captureRef={captureThumbnailRef} />}
        <ambientLight intensity={0.45} />
        <directionalLight
          position={viewMode === 'workbench' ? [0.4, 0.85, 0.5] : [4, 6, 3]}
          intensity={1.35}
          castShadow
        />
        <Environment resolution={256}>
          <Lightformer form="rect" intensity={2.2} position={[0, 5, 2]} rotation={[Math.PI / 2, 0, 0]} scale={[8, 4, 1]} color="#f8fafc" />
          <Lightformer form="rect" intensity={1.4} position={[-4, 3, -2]} rotation={[0, Math.PI / 3, 0]} scale={[5, 3, 1]} color="#bae6fd" />
          <Lightformer form="rect" intensity={1.1} position={[4, 2, -2]} rotation={[0, -Math.PI / 3, 0]} scale={[5, 3, 1]} color="#fde68a" />
        </Environment>

        {viewMode === 'workbench' ? (
          <>
            <WorkbenchCameraRig
              preset={cameraPreset}
              presetSeq={cameraPresetSeq}
              controlsRef={orbitRef}
            />
            <WorkbenchScene
              components={components}
              wires={wires}
              telemetry={telemetry}
              bridge={bridge}
              selectedComponentId={selectedComponentId}
              selectedWireId={selectedWireId}
              highlightedIds={highlightedIds}
              highlightedTarget={highlightedTarget}
              pendingWireStart={pendingWireStart}
              wireColor={wireColor}
              onSelectComponent={onSelectComponent}
              onSelectWire={onSelectWire}
              onMoveComponent={onMoveComponent}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onPinClick={onPinClick}
              onButtonPress={onButtonPress}
              onKeypadPress={onKeypadPress}
              onHoverPin={onHoverPin}
              onDraggingChange={setDragging}
            />
            {workbenchPhysics && rapierState && (
              <Suspense fallback={null}>
                <DynamicGrabbables
                  rapier={rapierState.rapier}
                  world={rapierState.world}
                  grabbables={WORKBENCH_TEST_BLOCKS}
                  resetCounter={resetCounter}
                  stepWorldSelf
                  running={telemetry.running}
                />
                {armComp && (
                  <ArticulatedArmPhysics
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    origin={[armComp.position[0], 0, armComp.position[2]]}
                    scale={0.32}
                    angles={
                      telemetry.armAngles[armComp.id] ?? {
                        baseDeg: 90,
                        shoulderDeg: 90,
                        elbowDeg: 90,
                        gripDeg: 90,
                      }
                    }
                    resetCounter={resetCounter}
                  />
                )}
              </Suspense>
            )}
            <ContactShadows
              key={contactShadowKey}
              frames={1}
              resolution={256}
              position={[0, 0.0005, 0]}
              opacity={0.45}
              scale={0.75}
              blur={1.8}
              far={0.15}
            />
          </>
        ) : (
          <>
            {arenaMode === 'obstacles' && (
              <Grid
                args={[6, 6]}
                cellSize={0.25}
                cellColor="#1e293b"
                sectionSize={1}
                sectionColor="#334155"
                fadeDistance={10}
              />
            )}
            <mesh key={`ground-${arenaMode}`} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
              <planeGeometry args={[6, 6]} />
              {arenaMode === 'line-track' ? (
                <meshStandardMaterial key="mat-track" map={trackTexture} roughness={0.9} />
              ) : (
                <meshStandardMaterial key="mat-obs" color="#0f172a" roughness={0.9} />
              )}
            </mesh>
            {visibleObstacles.map((obs) => (
              <mesh key={obs.id} position={obs.position} castShadow receiveShadow>
                <boxGeometry
                  args={[obs.halfExtents[0] * 2, obs.halfExtents[1] * 2, obs.halfExtents[2] * 2]}
                />
                <meshStandardMaterial color={obs.color} roughness={0.6} />
              </mesh>
            ))}
            {arenaMode === 'obstacles' &&
              activeArena.terrains.map((zone) => (
                <mesh
                  key={zone.id}
                  position={[zone.center[0], 0.001, zone.center[1]]}
                  receiveShadow
                >
                  <boxGeometry args={[zone.halfExtents[0] * 2, 0.002, zone.halfExtents[1] * 2]} />
                  <meshStandardMaterial
                    color={zone.color}
                    roughness={zone.kind === 'ice' ? 0.12 : zone.kind === 'grass' ? 0.95 : 0.78}
                    metalness={zone.kind === 'ice' ? 0.15 : 0}
                    transparent={zone.kind === 'ice'}
                    opacity={zone.kind === 'ice' ? 0.85 : 1}
                  />
                </mesh>
              ))}
            {arenaMode === 'obstacles' &&
              activeArena.ramps.map((ramp) => (
                <mesh
                  key={ramp.id}
                  position={ramp.position}
                  rotation={ramp.rotationEuler}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry
                    args={[ramp.halfExtents[0] * 2, ramp.halfExtents[1] * 2, ramp.halfExtents[2] * 2]}
                  />
                  <meshStandardMaterial color={ramp.color} roughness={0.65} />
                </mesh>
              ))}
            {rapierState && (
              <Suspense fallback={null}>
                <RobotChassis
                  rapier={rapierState.rapier}
                  world={rapierState.world}
                  bridge={bridge}
                  telemetry={telemetry}
                  components={components}
                  resetCounter={resetCounter}
                  arenaMode={arenaMode}
                  arenaTerrains={activeArena.terrains}
                />
                {arenaMode === 'obstacles' && activeArena.grabbables.length > 0 && (
                  <DynamicGrabbables
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    grabbables={activeArena.grabbables}
                    resetCounter={resetCounter}
                    stepWorldSelf={!hasChassis}
                    running={telemetry.running}
                  />
                )}
                {arenaMode === 'obstacles' && armComp && (
                  <ArticulatedArmPhysics
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    origin={[0.35, 0, 0.35]}
                    scale={1.0}
                    angles={
                      telemetry.armAngles[armComp.id] ?? {
                        baseDeg: 90,
                        shoulderDeg: 90,
                        elbowDeg: 90,
                        gripDeg: 90,
                      }
                    }
                    resetCounter={resetCounter}
                  />
                )}
              </Suspense>
            )}
          </>
        )}

        <OrbitControls
          ref={orbitRef}
          makeDefault
          enabled={!dragging}
          touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
          maxPolarAngle={Math.PI / 2 - 0.04}
          minDistance={viewMode === 'workbench' ? 0.08 : 0.5}
          maxDistance={viewMode === 'workbench' ? 1.4 : 12}
        />
      </Canvas>

      {/* Quick Workbench Camera Presets (E8) */}
      {viewMode === 'workbench' && (
        <div
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 15,
            display: 'flex',
            gap: 4,
          }}
        >
          {(
            [
              ['perspective', tr('Perspectiva', 'Perspective')],
              ['top', tr('Topo 2D', 'Top 2D')],
            ] as const
          ).map(([preset, label]) => (
            <button
              key={preset}
              onClick={() => {
                setCameraPreset(preset);
                setCameraPresetSeq((n) => n + 1);
              }}
              style={{
                padding: '4px 8px',
                borderRadius: 5,
                border: '1px solid #334155',
                background:
                  cameraPreset === preset && cameraPresetSeq > 0
                    ? 'rgba(2, 132, 199, 0.92)'
                    : 'rgba(15, 23, 42, 0.88)',
                color: '#f8fafc',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
