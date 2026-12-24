import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Lightformer, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { ComponentType, PlacedComponent, WireConnection } from '../catalog/components';
import { useI18n } from '../i18n';
import type { Note3D, WorkspaceViewMode } from '../projects/projectStore';
import { resizeCanvasToThumbnail } from '../projects/thumbnail';
import type { PinHoverTarget } from '../sim/pinXray';
import type { SimBridge, SimTelemetry } from '../sim/simBridge';
import {
  type ArenaConfig,
  type ArenaGrabbable,
  type ArenaMode,
  DEFAULT_ARENA_CONFIG,
  DOCK_BACKSTOP_HALF,
  DOCK_SENSOR_HALF,
  DOCK_SENSOR_X,
  DOCK_SENSOR_Y,
  DOCK_SMOOTH_HALF,
  shouldLoadPhysics,
} from './arenaConfig';
import type { DockingContactState, DockingPhysicsRig } from './PhysicsWorld';
import type { RobotAssemblySpec } from './robotAssembly';
import { createTrackCanvas } from './lineTrack';
import { PendingWireStart, WorkbenchScene } from './WorkbenchScene';
import { findComponentsInScreenRect, type ScreenRect } from './workbenchSelection';

const RobotChassis = lazy(() =>
  import('./RobotChassis').then((m) => ({ default: m.RobotChassis })),
);
const DynamicGrabbables = lazy(() =>
  import('./ArticulatedArmPhysics').then((m) => ({ default: m.DynamicGrabbables })),
);
const ArticulatedArmPhysics = lazy(() =>
  import('./ArticulatedArmPhysics').then((m) => ({ default: m.ArticulatedArmPhysics })),
);
const MechanicalAssemblyPhysics = lazy(() =>
  import('./MechanicalAssemblyPhysics').then((m) => ({ default: m.MechanicalAssemblyPhysics })),
);
const ArenaInteractiveProps = lazy(() =>
  import('./ArenaInteractiveProps').then((m) => ({ default: m.ArenaInteractiveProps })),
);

interface SceneCanvasProps {
  viewMode: WorkspaceViewMode;
  components: PlacedComponent[];
  wires: WireConnection[];
  notes?: Note3D[];
  telemetry: SimTelemetry;
  bridge: SimBridge;
  resetCounter: number;
  arenaConfig?: ArenaConfig;
  robotAssembly?: RobotAssemblySpec | null;
  workbenchPhysics?: boolean;
  selectedComponentId: string | null;
  selectedComponentIds?: string[];
  selectedWireId: string | null;
  boxSelectMode?: boolean;
  cameraPresetRequest?: { preset: 'perspective' | 'top'; seq: number };
  highlightedIds?: string[];
  highlightedTarget?: { componentType?: ComponentType; pinId?: string } | null;
  pendingWireStart: PendingWireStart | null;
  wireColor: string;
  onSelectComponent: (id: string | null, shiftKey?: boolean) => void;
  onBoxSelectComponents?: (ids: string[]) => void;
  onSelectWire: (id: string | null) => void;
  onMoveComponent: (id: string, pos: [number, number, number]) => void;
  onMoveSelectedComponents?: (
    selectedIds: string[],
    deltaX: number,
    deltaZ: number,
    baseComponents: PlacedComponent[],
  ) => void;
  onDragStart?: () => void;
  onDragEnd?: (moved: boolean) => void;
  onPinClick: (componentId: string, pinId: string) => void;
  onButtonPress: (componentId: string, pressed: boolean) => void;
  onKeypadPress?: (componentId: string, key: string | null) => void;
  onPirMotionChange?: (componentId: string, motionDetected: boolean) => void;
  showHandProxy?: boolean;
  onHoverPin: (text: string | null) => void;
  onHoverPinTarget?: (target: PinHoverTarget | null) => void;
  onUpdateNote?: (id: string, patch: Partial<Note3D>) => void;
  onDeleteNote?: (id: string) => void;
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

function ProjectPointBridge({
  projectRef,
}: {
  projectRef: React.MutableRefObject<
    ((pos: [number, number, number]) => { x: number; y: number } | null) | null
  >;
}) {
  const { camera, size } = useThree();
  useEffect(() => {
    const vec = new THREE.Vector3();
    projectRef.current = (pos: [number, number, number]) => {
      vec.set(pos[0], pos[1], pos[2]).project(camera);
      if (vec.z < -1 || vec.z > 1) return null;
      return {
        x: (vec.x + 1) * 0.5 * size.width,
        y: (1 - vec.y) * 0.5 * size.height,
      };
    };
    return () => {
      projectRef.current = null;
    };
  }, [camera, size.width, size.height, projectRef]);
  return null;
}

export function SceneCanvas({
  viewMode,
  components,
  wires,
  notes = [],
  telemetry,
  bridge,
  resetCounter,
  arenaConfig,
  robotAssembly = null,
  workbenchPhysics = false,
  selectedComponentId,
  selectedComponentIds = [],
  selectedWireId,
  boxSelectMode = false,
  cameraPresetRequest,
  highlightedIds = [],
  highlightedTarget = null,
  pendingWireStart,
  wireColor,
  onSelectComponent,
  onBoxSelectComponents,
  onSelectWire,
  onMoveComponent,
  onMoveSelectedComponents,
  onDragStart,
  onDragEnd,
  onPinClick,
  onButtonPress,
  onKeypadPress,
  onPirMotionChange,
  showHandProxy = false,
  onHoverPin,
  onHoverPinTarget,
  onUpdateNote,
  onDeleteNote,
  captureThumbnailRef,
}: SceneCanvasProps) {
  const { tr } = useI18n();
  const [dragging, setDragging] = useState(false);
  const [boxPointerActive, setBoxPointerActive] = useState(false);
  const [boxRect, setBoxRect] = useState<ScreenRect | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const projectPointRef = useRef<
    ((pos: [number, number, number]) => { x: number; y: number } | null) | null
  >(null);
  const boxDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    rectLeft: number;
    rectTop: number;
    moved: boolean;
    rect: ScreenRect;
  } | null>(null);
  const componentsRef = useRef(components);
  componentsRef.current = components;
  const onBoxSelectRef = useRef(onBoxSelectComponents);
  onBoxSelectRef.current = onBoxSelectComponents;

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('perspective');
  const [cameraPresetSeq, setCameraPresetSeq] = useState(0);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);

  useEffect(() => {
    if (!cameraPresetRequest || cameraPresetRequest.seq === 0) return;
    setCameraPreset(cameraPresetRequest.preset);
    setCameraPresetSeq((n) => n + 1);
  }, [cameraPresetRequest]);

  useEffect(() => {
    if (!boxPointerActive) return;
    const onWinMove = (ev: PointerEvent) => {
      const drag = boxDragRef.current;
      if (!drag) return;
      const dist = Math.hypot(ev.clientX - drag.startClientX, ev.clientY - drag.startClientY);
      const nextRect: ScreenRect = {
        x1: drag.rect.x1,
        y1: drag.rect.y1,
        x2: ev.clientX - drag.rectLeft,
        y2: ev.clientY - drag.rectTop,
      };
      drag.rect = nextRect;
      if (dist > 6) {
        drag.moved = true;
        setBoxRect(nextRect);
      }
    };
    const finishBoxDrag = () => {
      const drag = boxDragRef.current;
      boxDragRef.current = null;
      setBoxPointerActive(false);
      setBoxRect(null);
      if (drag?.moved && projectPointRef.current && onBoxSelectRef.current) {
        const matched = findComponentsInScreenRect(
          drag.rect,
          componentsRef.current,
          projectPointRef.current,
        );
        onBoxSelectRef.current(matched);
      }
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', finishBoxDrag);
    window.addEventListener('pointercancel', finishBoxDrag);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', finishBoxDrag);
      window.removeEventListener('pointercancel', finishBoxDrag);
    };
  }, [boxPointerActive]);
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
    dockRig: DockingPhysicsRig | null;
  } | null>(null);
  const [dockState, setDockState] = useState<DockingContactState | null>(null);
  const [chassisBody, setChassisBody] = useState<RAPIER.RigidBody | null>(null);
  const armTouchRef = useRef<Record<string, boolean>>({});

  const trackTexture = useMemo(() => {
    const canvas = createTrackCanvas(1024, activeArena.customLineTrack);
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    return tex;
  }, [activeArena.customLineTrack]);

  useEffect(() => {
    return () => {
      trackTexture.dispose();
    };
  }, [trackTexture]);

  useEffect(() => {
    const needPhysics = shouldLoadPhysics(viewMode, workbenchPhysics);
    if (!needPhysics) {
      setRapierState(null);
      setDockState(null);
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
      const dockRig =
        viewMode !== 'workbench' && activeArena.dockingStation
          ? pw.attachDockingStation(rapier, createdWorld, activeArena.dockingStation)
          : null;
      setDockState(dockRig ? { left: false, right: false, docked: false, yawErrorDeg: 0 } : null);
      setRapierState({ rapier, world: createdWorld, dockRig });
    });

    return () => {
      active = false;
      setRapierState(null);
      setDockState(null);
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
    viewMode === 'workbench'
      ? [0, 0.34, 0.24]
      : viewMode === 'line-track'
        ? [0, 2.9, 2.35]
        : [2.2, 2.2, 2.6];

  return (
    <div
      ref={wrapperRef}
      onPointerDownCapture={(e) => {
        if (viewMode !== 'workbench' || e.button !== 0 || pendingWireStart) return;
        if (!e.shiftKey && !boxSelectMode) return;
        if (!(e.target instanceof HTMLCanvasElement)) return;
        const bounds = wrapperRef.current?.getBoundingClientRect();
        if (!bounds) return;
        const x1 = e.clientX - bounds.left;
        const y1 = e.clientY - bounds.top;
        boxDragRef.current = {
          startClientX: e.clientX,
          startClientY: e.clientY,
          rectLeft: bounds.left,
          rectTop: bounds.top,
          moved: false,
          rect: { x1, y1, x2: x1, y2: y1 },
        };
        if (orbitRef.current) orbitRef.current.enabled = false;
        setBoxPointerActive(true);
      }}
      style={{
        flex: 1,
        height: '100%',
        position: 'relative',
        background: '#0b1120',
        touchAction: 'none',
        cursor: viewMode === 'workbench' && boxSelectMode ? 'crosshair' : undefined,
      }}
    >
      <Canvas
        key={viewMode === 'workbench' ? 'cam-wb' : 'cam-arena'}
        shadows
        dpr={[1, 2]}
        camera={{ position: cameraPos, fov: 48, near: 0.01, far: 40 }}
      >
        <color attach="background" args={['#0b1120']} />
        {captureThumbnailRef && <ThumbnailCaptureBridge captureRef={captureThumbnailRef} />}
        {viewMode === 'workbench' && <ProjectPointBridge projectRef={projectPointRef} />}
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
              notes={notes}
              telemetry={telemetry}
              bridge={bridge}
              selectedComponentId={selectedComponentId}
              selectedComponentIds={selectedComponentIds}
              selectedWireId={selectedWireId}
              boxSelectMode={boxSelectMode}
              highlightedIds={highlightedIds}
              highlightedTarget={highlightedTarget}
              pendingWireStart={pendingWireStart}
              wireColor={wireColor}
              onSelectComponent={onSelectComponent}
              onSelectWire={onSelectWire}
              onMoveComponent={onMoveComponent}
              onMoveSelectedComponents={onMoveSelectedComponents}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onPinClick={onPinClick}
              onButtonPress={onButtonPress}
              onKeypadPress={onKeypadPress}
              onPirMotionChange={onPirMotionChange}
              showHandProxy={showHandProxy}
              onHoverPin={onHoverPin}
              onHoverPinTarget={onHoverPinTarget}
              onDraggingChange={setDragging}
              onUpdateNote={onUpdateNote}
              onDeleteNote={onDeleteNote}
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
                  bridge={bridge}
                />
                {armComp && (
                  <ArticulatedArmPhysics
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    origin={[armComp.position[0], 0, armComp.position[2]]}
                    scale={0.32}
                    bridge={bridge}
                    armId={armComp.id}
                    jointLimitsDeg={armComp.props?.jointLimitsDeg}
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
            {activeArena.dockingStation && (() => {
              const dock = activeArena.dockingStation;
              const leftOn = Boolean(dockState?.left);
              const rightOn = Boolean(dockState?.right);
              const bothOn = leftOn && rightOn;
              const oneSide = leftOn !== rightOn;
              return (
                <group position={dock.position} rotation={[0, dock.rotationY, 0]}>
                  {/* Optional low-friction smooth approach pad (translucent so line track stays visible) */}
                  {dock.smoothApproach && (
                    <mesh position={[0, 0.0015, -DOCK_SMOOTH_HALF[1]]} receiveShadow>
                      <boxGeometry args={[DOCK_SMOOTH_HALF[0] * 2, 0.002, DOCK_SMOOTH_HALF[1] * 2]} />
                      <meshStandardMaterial
                        color="#bae6fd"
                        roughness={0.08}
                        metalness={0.18}
                        transparent
                        opacity={0.28}
                      />
                    </mesh>
                  )}
                  {/* Dock backstop wall */}
                  <mesh
                    position={[0, DOCK_BACKSTOP_HALF[1], DOCK_BACKSTOP_HALF[2]]}
                    castShadow
                    receiveShadow
                  >
                    <boxGeometry
                      args={[
                        DOCK_BACKSTOP_HALF[0] * 2,
                        DOCK_BACKSTOP_HALF[1] * 2,
                        DOCK_BACKSTOP_HALF[2] * 2,
                      ]}
                    />
                    <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.35} />
                  </mesh>
                  {/* Top status LED bar */}
                  <mesh position={[0, DOCK_BACKSTOP_HALF[1] * 2 + 0.006, DOCK_BACKSTOP_HALF[2]]}>
                    <boxGeometry args={[DOCK_BACKSTOP_HALF[0] * 1.5, 0.012, 0.022]} />
                    <meshStandardMaterial
                      color={bothOn ? '#22c55e' : oneSide ? '#f59e0b' : '#475569'}
                      emissive={bothOn ? '#22c55e' : oneSide ? '#f59e0b' : '#000000'}
                      emissiveIntensity={bothOn || oneSide ? 0.9 : 0}
                    />
                  </mesh>
                  {/* Left & Right contact sensor pads */}
                  {([
                    [-DOCK_SENSOR_X, leftOn, 'dock-sensor-l'],
                    [DOCK_SENSOR_X, rightOn, 'dock-sensor-r'],
                  ] as const).map(([sx, closed, key]) => (
                    <mesh
                      key={key}
                      position={[sx, DOCK_SENSOR_Y, -DOCK_SENSOR_HALF[2]]}
                      castShadow
                    >
                      <boxGeometry
                        args={[
                          DOCK_SENSOR_HALF[0] * 2,
                          DOCK_SENSOR_HALF[1] * 2,
                          DOCK_SENSOR_HALF[2] * 2,
                        ]}
                      />
                      <meshStandardMaterial
                        color={closed ? '#22c55e' : '#eab308'}
                        emissive={closed ? '#16a34a' : '#000000'}
                        emissiveIntensity={closed ? 1.1 : 0}
                        roughness={0.3}
                        metalness={0.5}
                      />
                    </mesh>
                  ))}
                </group>
              );
            })()}
            {rapierState && (
              <Suspense fallback={null}>
                {hasChassis && (
                  <RobotChassis
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    bridge={bridge}
                    telemetry={telemetry}
                    components={components}
                    resetCounter={resetCounter}
                    arenaMode={arenaMode}
                    arenaTerrains={activeArena.terrains}
                    arenaRealism={activeArena.realism}
                    customLineTrack={activeArena.customLineTrack}
                    dockRig={rapierState.dockRig}
                    onDockStateChange={setDockState}
                    onChassisBodyReady={setChassisBody}
                    armTouchRef={armTouchRef}
                  />
                )}
                {robotAssembly && (
                  <MechanicalAssemblyPhysics
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    spec={robotAssembly}
                    telemetry={telemetry}
                    bridge={bridge}
                    resetCounter={resetCounter}
                    stepWorldSelf={!hasChassis}
                  />
                )}
                {arenaMode === 'obstacles' &&
                  ((activeArena.gates?.length ?? 0) > 0 ||
                    (activeArena.plates?.length ?? 0) > 0 ||
                    (activeArena.conveyors?.length ?? 0) > 0) && (
                    <ArenaInteractiveProps
                      rapier={rapierState.rapier}
                      world={rapierState.world}
                      gates={activeArena.gates}
                      plates={activeArena.plates}
                      conveyors={activeArena.conveyors}
                      resetCounter={resetCounter}
                    />
                  )}
                {arenaMode === 'obstacles' && activeArena.grabbables.length > 0 && (
                  <DynamicGrabbables
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    grabbables={activeArena.grabbables}
                    resetCounter={resetCounter}
                    stepWorldSelf={!hasChassis && !robotAssembly}
                    running={telemetry.running}
                    bridge={bridge}
                  />
                )}
                {armComp && (armComp.props?.mountOnChassis ? Boolean(chassisBody) : arenaMode === 'obstacles') && (
                  <ArticulatedArmPhysics
                    rapier={rapierState.rapier}
                    world={rapierState.world}
                    origin={[0.35, 0, 0.35]}
                    scale={armComp.props?.mountOnChassis ? 0.68 : 1.0}
                    parentBody={armComp.props?.mountOnChassis ? chassisBody : null}
                    bridge={bridge}
                    armId={armComp.id}
                    jointLimitsDeg={armComp.props?.jointLimitsDeg}
                    angles={
                      telemetry.armAngles[armComp.id] ?? {
                        baseDeg: 90,
                        shoulderDeg: 90,
                        elbowDeg: 90,
                        gripDeg: 90,
                      }
                    }
                    resetCounter={resetCounter}
                    onGripTouchChange={(touched) => {
                      armTouchRef.current[armComp.id] = touched;
                    }}
                  />
                )}
              </Suspense>
            )}
          </>
        )}

        <OrbitControls
          ref={orbitRef}
          makeDefault
          enabled={!dragging && !boxPointerActive}
          touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
          maxPolarAngle={Math.PI / 2 - 0.04}
          minDistance={viewMode === 'workbench' ? 0.08 : 0.5}
          maxDistance={viewMode === 'workbench' ? 1.4 : 12}
        />
      </Canvas>

      {/* Box Select Marquee Overlay */}
      {boxRect && (
        <div
          aria-hidden="true"
          className="absolute z-20 border border-accent bg-accent/15 pointer-events-none rounded-[2px]"
          style={{
            left: Math.min(boxRect.x1, boxRect.x2),
            top: Math.min(boxRect.y1, boxRect.y2),
            width: Math.abs(boxRect.x2 - boxRect.x1),
            height: Math.abs(boxRect.y2 - boxRect.y1),
          }}
        />
      )}

      {/* Live Docking Station Contact Telemetry */}
      {viewMode !== 'workbench' && activeArena.dockingStation && dockState && (
        <div
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 15,
            background: 'rgba(15, 23, 42, 0.92)',
            border: `1px solid ${dockState.docked ? '#22c55e' : dockState.left !== dockState.right ? '#f59e0b' : '#334155'}`,
            borderRadius: 8,
            padding: '8px 10px',
            color: '#f8fafc',
            fontSize: 11.5,
            minWidth: 205,
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 4, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span>{tr('Estação de Acoplamento', 'Docking Station')}</span>
            <span style={{ color: '#94a3b8', fontWeight: 500 }}>
              {activeArena.dockingStation.smoothApproach
                ? tr(`Liso μ=${(activeArena.dockingStation.smoothFriction ?? 0.06).toFixed(2)}`, `Smooth μ=${(activeArena.dockingStation.smoothFriction ?? 0.06).toFixed(2)}`)
                : tr('Piso padrão', 'Standard floor')}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 4 }}>
            <span style={{ color: dockState.left ? '#4ade80' : '#94a3b8' }}>
              ● {tr('Esq', 'Left')}: {dockState.left ? tr('FECHADO', 'CLOSED') : tr('ABERTO', 'OPEN')}
            </span>
            <span style={{ color: dockState.right ? '#4ade80' : '#94a3b8' }}>
              ● {tr('Dir', 'Right')}: {dockState.right ? tr('FECHADO', 'CLOSED') : tr('ABERTO', 'OPEN')}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
            <span
              style={{
                fontWeight: 600,
                color: dockState.docked ? '#4ade80' : dockState.left !== dockState.right ? '#fbbf24' : '#cbd5e1',
              }}
            >
              {dockState.docked
                ? tr('ACOPLADO (L + R)', 'DOCKED (L + R)')
                : dockState.left
                  ? tr('EMPURRANDO LADO ESQ', 'PUSHING LEFT SIDE ONLY')
                  : dockState.right
                    ? tr('EMPURRANDO LADO DIR', 'PUSHING RIGHT SIDE ONLY')
                    : tr('APROXIMANDO...', 'APPROACHING...')}
            </span>
            <span style={{ color: '#94a3b8' }}>Δyaw {dockState.yawErrorDeg.toFixed(1)}°</span>
          </div>
        </div>
      )}

      {/* Quick Workbench Camera Presets */}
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
