import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { COMPONENT_CATALOG, type ComponentType, getPinWorldPos, PlacedComponent, WireConnection } from '../catalog/components';
import { tr } from '../i18n';
import type { Note3D } from '../projects/projectStore';
import type { PinHoverTarget } from '../sim/pinXray';
import type { SimBridge, SimTelemetry } from '../sim/simBridge';
import { snapComponentToBreadboards } from './breadboardSnap';
import {
  beginPinPress,
  computePreviewWireArch,
  endPinPress,
  movePinPress,
  PIN_DRAG_THRESHOLD_PX,
  projectPointerToWirePlane,
  type PinPressState,
} from './breadboardWireHelper';
import { Note3DMesh } from './Note3DMesh';
import { PartMesh3D } from './PartMesh3D';
import { WireMesh3D } from './WireMesh3D';
import { computeComponentAABBs } from './wireRouting';

export interface PendingWireStart {
  componentId: string;
  pinId: string;
}

interface WorkbenchSceneProps {
  components: PlacedComponent[];
  wires: WireConnection[];
  notes?: Note3D[];
  telemetry: SimTelemetry;
  bridge: SimBridge;
  selectedComponentId: string | null;
  selectedComponentIds?: string[];
  selectedWireId: string | null;
  boxSelectMode?: boolean;
  highlightedIds?: string[];
  highlightedTarget?: { componentType?: ComponentType; pinId?: string } | null;
  pendingWireStart: PendingWireStart | null;
  wireColor: string;
  onSelectComponent: (id: string | null, shiftKey?: boolean) => void;
  onSelectWire: (id: string | null) => void;
  onMoveComponent: (id: string, position: [number, number, number]) => void;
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
  onDraggingChange: (dragging: boolean) => void;
  onUpdateNote?: (id: string, patch: Partial<Note3D>) => void;
  onDeleteNote?: (id: string) => void;
}

const SNAP = 0.005;
const snapVal = (v: number) => Math.round(v / SNAP) * SNAP;

export function WorkbenchScene({
  components,
  wires,
  notes = [],
  telemetry,
  bridge,
  selectedComponentId,
  selectedComponentIds = [],
  selectedWireId,
  boxSelectMode = false,
  highlightedIds = [],
  highlightedTarget = null,
  pendingWireStart,
  wireColor,
  onSelectComponent,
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
  onDraggingChange,
  onUpdateNote,
  onDeleteNote,
}: WorkbenchSceneProps) {
  const { camera, gl } = useThree();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [pointerPressed, setPointerPressed] = useState(false);
  const pendingDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    moved: boolean;
    wasInMultiSelect: boolean;
    groupIds: string[];
    startWorldXZ: [number, number] | null;
    baseComponents: PlacedComponent[] | null;
  } | null>(null);
  const wireDragRef = useRef<PinPressState | null>(null);
  const [isWirePressing, setIsWirePressing] = useState(false);
  const suppressClickRef = useRef(false);
  const [cursorWorld, setCursorWorld] = useState<[number, number, number] | null>(null);
  const [hoveredPinWorld, setHoveredPinWorld] = useState<[number, number, number] | null>(null);
  const [targetBlockPos, setTargetBlockPos] = useState<[number, number, number]>([0.06, 0.015, -0.22]);
  const [draggingTarget, setDraggingTarget] = useState(false);
  const [snapHoleMarkers, setSnapHoleMarkers] = useState<Array<[number, number, number]>>([]);

  const breadboards = useMemo(
    () => components.filter((c) => c.type === 'breadboard'),
    [components],
  );
  const obstacleAABBs = useMemo(() => computeComponentAABBs(components), [components]);
  const isDragging = Boolean(draggingId || draggingTarget);

  const hasSonar = components.some((c) => c.type === 'hcsr04');
  const hasPir = components.some((c) => c.type === 'pir_sensor');
  const showHand = showHandProxy || hasSonar || hasPir;
  const lastPirStateRef = useRef<Record<string, boolean>>({});
  const tmpStart = useMemo(() => new THREE.Vector3(), []);
  const tmpEnd = useMemo(() => new THREE.Vector3(), []);

  // Compute preview wire geometry while connecting pins (stays low over workbench plane)
  const previewEndWorld = hoveredPinWorld ?? cursorWorld;
  const previewGeom = useMemo(() => {
    if (!pendingWireStart || !previewEndWorld) return null;
    const comp = components.find((c) => c.id === pendingWireStart.componentId);
    if (!comp) return null;
    tmpStart.set(...getPinWorldPos(comp, pendingWireStart.pinId));
    tmpEnd.set(...previewEndWorld);
    const dist = tmpStart.distanceTo(tmpEnd);
    if (dist < 0.0015) return null;
    const arch = computePreviewWireArch(dist);
    const mid = tmpStart.clone().lerp(tmpEnd, 0.5);
    mid.y = Math.max(tmpStart.y, tmpEnd.y) + arch;
    const curve = new THREE.CatmullRomCurve3([tmpStart.clone(), mid, tmpEnd.clone()]);
    return new THREE.TubeGeometry(curve, 16, 0.001, 6, false);
  }, [pendingWireStart, previewEndWorld, components, tmpStart, tmpEnd]);

  useEffect(() => {
    if (!pendingWireStart) {
      setCursorWorld(null);
      setHoveredPinWorld(null);
    }
  }, [pendingWireStart]);

  useEffect(() => {
    return () => {
      previewGeom?.dispose();
    };
  }, [previewGeom]);

  // Step the multi-MCU simulation every frame
  const targetRef = useRef(targetBlockPos);
  targetRef.current = targetBlockPos;

  useFrame((_, delta) => {
    const distances: Record<string, number | null> = {};
    for (const comp of components) {
      if (comp.type === 'hcsr04') {
        const dx = targetRef.current[0] - comp.position[0];
        const dz = targetRef.current[2] - comp.position[2];
        distances[comp.id] = Math.max(0.03, Math.hypot(dx, dz));
      } else if (comp.type === 'pir_sensor' && showHand && onPirMotionChange) {
        const dx = targetRef.current[0] - comp.position[0];
        const dz = targetRef.current[2] - comp.position[2];
        const near = Math.hypot(dx, dz) <= 0.16;
        if (lastPirStateRef.current[comp.id] !== near) {
          lastPirStateRef.current[comp.id] = near;
          onPirMotionChange(comp.id, near);
        }
      }
    }
    bridge.stepFrame(delta, distances, {});
  });

  const handlePlanePointerMove = (e: ThreeEvent<PointerEvent>) => {
    const pt = e.point;
    if (hoveredPinWorld) {
      setHoveredPinWorld(null);
    }
    if (pendingWireStart) {
      setCursorWorld([pt.x, 0.01, pt.z]);
    }
    if (draggingTarget) {
      setTargetBlockPos([snapVal(pt.x), 0.015, snapVal(pt.z)]);
      return;
    }
    if (draggingId) {
      const pending = pendingDragRef.current;
      if (
        pending &&
        pending.groupIds.length > 1 &&
        pending.baseComponents &&
        onMoveSelectedComponents
      ) {
        if (!pending.startWorldXZ) {
          pending.startWorldXZ = [pt.x, pt.z];
        }
        const dx = pt.x - pending.startWorldXZ[0];
        const dz = pt.z - pending.startWorldXZ[1];
        onMoveSelectedComponents(pending.groupIds, dx, dz, pending.baseComponents);
        return;
      }

      const comp = components.find((c) => c.id === draggingId);
      if (!comp) return;
      const clampedX = Math.max(-0.26, Math.min(0.26, pt.x));
      const clampedZ = Math.max(-0.19, Math.min(0.19, pt.z));

      if (COMPONENT_CATALOG[comp.type].breadboardFootprint && breadboards.length > 0) {
        const snap = snapComponentToBreadboards(comp, [clampedX, clampedZ], breadboards);
        if (snap.snapped) {
          onMoveComponent(draggingId, snap.position);
          const markers = snap.contacts
            .map((ct) => {
              const bb = breadboards.find((b) => b.id === ct.breadboardId);
              return bb ? getPinWorldPos(bb, ct.breadboardPinId) : null;
            })
            .filter((m): m is [number, number, number] => m !== null);
          setSnapHoleMarkers(markers);
          onHoverPinTarget?.(null);
          onHoverPin(
            `${tr('Encaixe Protoboard:', 'Breadboard Snap:')} ${snap.contacts.map((c) => c.breadboardPinId).join(' ↔ ')}`,
          );
          return;
        }
        setSnapHoleMarkers([]);
        onHoverPin(null);
        onMoveComponent(draggingId, [snapVal(clampedX), 0, snapVal(clampedZ)]);
        return;
      }

      onMoveComponent(draggingId, [snapVal(clampedX), comp.position[1], snapVal(clampedZ)]);
    }
  };

  const scheduleClickUnsuppress = useCallback(() => {
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  }, []);

  const stopDrag = useCallback(() => {
    const pending = pendingDragRef.current;
    pendingDragRef.current = null;
    if (pending || draggingId || draggingTarget || pointerPressed) {
      setPointerPressed(false);
      setDraggingId(null);
      setDraggingTarget(false);
      setSnapHoleMarkers([]);
      onHoverPin(null);
      onHoverPinTarget?.(null);
      onDraggingChange(false);
      if (pending) {
        if (pending.moved) {
          scheduleClickUnsuppress();
        } else if (pending.wasInMultiSelect) {
          onSelectComponent(pending.id, false);
        }
        onDragEnd?.(pending.moved);
      }
    }
  }, [draggingId, draggingTarget, pointerPressed, onHoverPin, onHoverPinTarget, onDraggingChange, onDragEnd, onSelectComponent, scheduleClickUnsuppress]);

  useEffect(() => {
    if (!pointerPressed && !isDragging) return;
    const onWinMove = (ev: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (!pending || pending.moved) return;
      if (Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY) > PIN_DRAG_THRESHOLD_PX) {
        pending.moved = true;
        suppressClickRef.current = true;
        onDragStart?.();
        setDraggingId(pending.id);
      }
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', stopDrag);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', stopDrag);
    };
  }, [pointerPressed, isDragging, onDragStart, stopDrag]);

  useEffect(() => {
    const activeWiring = Boolean(pendingWireStart) || isWirePressing;
    if (!activeWiring) return;
    const canvasEl = gl.domElement;
    const onCanvasPointerMove = (ev: PointerEvent) => {
      const projected = projectPointerToWirePlane(
        ev.clientX,
        ev.clientY,
        canvasEl.getBoundingClientRect(),
        camera,
      );
      if (projected) {
        setCursorWorld(projected);
      }
    };
    canvasEl.addEventListener('pointermove', onCanvasPointerMove);
    return () => {
      canvasEl.removeEventListener('pointermove', onCanvasPointerMove);
    };
  }, [pendingWireStart, isWirePressing, gl, camera]);

  useEffect(() => {
    if (!isWirePressing) return;
    const onWinWireMove = (ev: PointerEvent) => {
      const press = wireDragRef.current;
      if (!press) return;
      const { nextState, startWireFrom } = movePinPress(
        press,
        ev.clientX,
        ev.clientY,
        Boolean(pendingWireStart),
      );
      wireDragRef.current = nextState;
      if (startWireFrom) {
        const projected = projectPointerToWirePlane(
          ev.clientX,
          ev.clientY,
          gl.domElement.getBoundingClientRect(),
          camera,
        );
        if (projected) {
          setCursorWorld(projected);
        }
        onPinClick(startWireFrom.componentId, startWireFrom.pinId);
      }
    };
    const clearWirePress = () => {
      const press = wireDragRef.current;
      wireDragRef.current = null;
      setIsWirePressing(false);
      onDraggingChange(false);
      if (press?.moved) {
        scheduleClickUnsuppress();
      }
    };
    window.addEventListener('pointermove', onWinWireMove);
    window.addEventListener('pointerup', clearWirePress);
    window.addEventListener('pointercancel', clearWirePress);
    window.addEventListener('blur', clearWirePress);
    return () => {
      window.removeEventListener('pointermove', onWinWireMove);
      window.removeEventListener('pointerup', clearWirePress);
      window.removeEventListener('pointercancel', clearWirePress);
      window.removeEventListener('blur', clearWirePress);
    };
  }, [isWirePressing, pendingWireStart, gl, camera, onPinClick, onDraggingChange, scheduleClickUnsuppress]);

  const handlePinPointerDown = useCallback(
    (componentId: string, pinId: string, clientX: number, clientY: number) => {
      if (draggingId || draggingTarget) return;
      wireDragRef.current = beginPinPress({ componentId, pinId }, clientX, clientY);
      setIsWirePressing(true);
      onDraggingChange(true);
      if (!pendingWireStart) {
        const comp = components.find((c) => c.id === componentId);
        if (comp) {
          setCursorWorld(getPinWorldPos(comp, pinId));
        }
      }
    },
    [draggingId, draggingTarget, pendingWireStart, components, onDraggingChange],
  );

  const handlePinPointerUp = useCallback(
    (componentId: string, pinId: string) => {
      if (draggingId || draggingTarget) return;
      const press = wireDragRef.current;
      wireDragRef.current = null;
      setIsWirePressing(false);
      onDraggingChange(false);
      const res = endPinPress(press, { componentId, pinId }, Boolean(pendingWireStart));
      if (res.action !== 'none' && res.target) {
        setHoveredPinWorld(null);
        onPinClick(res.target.componentId, res.target.pinId);
      }
    },
    [draggingId, draggingTarget, pendingWireStart, onPinClick, onDraggingChange],
  );

  return (
    <group>
      {/* Anti-static dark green/slate workbench mat */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.001, 0]}
        receiveShadow
        onPointerMove={handlePlanePointerMove}
        onPointerUp={stopDrag}
        onClick={(e) => {
          if (suppressClickRef.current || e.delta > PIN_DRAG_THRESHOLD_PX) return;
          e.stopPropagation();
          onSelectComponent(null);
          onSelectWire(null);
        }}
      >
        <planeGeometry args={[0.62, 0.46]} />
        <meshStandardMaterial color="#0f2922" roughness={0.85} />
      </mesh>
      <gridHelper args={[0.6, 30, '#1e4e42', '#153b32']} position={[0, 0, 0]} raycast={() => null} />

      {/* Invisible drag capture overlay so holes/meshes never swallow pointermove while dragging */}
      {isDragging && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.03, 0]}
          onPointerMove={handlePlanePointerMove}
          onPointerUp={stopDrag}
        >
          <planeGeometry args={[1.2, 1.0]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Placed 3D components */}
      {components.map((comp) => {
        const matchesTargetType = Boolean(highlightedTarget?.componentType && comp.type === highlightedTarget.componentType);
        const isHighlighted = highlightedIds.includes(comp.id) || matchesTargetType;
        const isSelected = selectedComponentId === comp.id || selectedComponentIds.includes(comp.id);
        return (
          <PartMesh3D
            key={comp.id}
            component={comp}
            telemetry={telemetry}
            bridge={bridge}
            selected={isSelected}
            highlighted={isHighlighted}
            highlightedPinId={matchesTargetType ? highlightedTarget?.pinId : undefined}
            activeWirePinId={pendingWireStart?.componentId === comp.id ? pendingWireStart.pinId : undefined}
            wiringActive={Boolean(pendingWireStart)}
            draggingActive={isDragging}
            onSelect={(id, shiftKey) => {
              if (boxSelectMode) return;
              onSelectWire(null);
              if (!shiftKey && selectedComponentIds.length > 1 && selectedComponentIds.includes(id)) {
                return;
              }
              onSelectComponent(id, shiftKey);
            }}
            onStartDrag={(id, clientX, clientY) => {
              if (boxSelectMode) return;
              const isGroupDrag = selectedComponentIds.length > 1 && selectedComponentIds.includes(id);
              const projected = projectPointerToWirePlane(
                clientX,
                clientY,
                gl.domElement.getBoundingClientRect(),
                camera,
              );
              pendingDragRef.current = {
                id,
                startX: clientX,
                startY: clientY,
                moved: false,
                wasInMultiSelect: isGroupDrag,
                groupIds: isGroupDrag ? [...selectedComponentIds] : [id],
                startWorldXZ: projected ? [projected[0], projected[2]] : null,
                baseComponents: isGroupDrag ? components : null,
              };
              setPointerPressed(true);
              onHoverPinTarget?.(null);
              onDraggingChange(true);
            }}
            onPinPointerDown={handlePinPointerDown}
            onPinPointerUp={handlePinPointerUp}
            onButtonPress={onButtonPress}
            onKeypadPress={onKeypadPress}
            onHoverPin={onHoverPin}
            onHoverPinWorld={setHoveredPinWorld}
            onHoverPinTarget={onHoverPinTarget}
          />
        );
      })}

      {/* Target breadboard hole highlights while snapping */}
      {snapHoleMarkers.map((pos, idx) => (
        <mesh key={idx} position={[pos[0], pos[1] + 0.001, pos[2]]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[0.0014, 0.0024, 16]} />
          <meshBasicMaterial color="#22c55e" />
        </mesh>
      ))}

      {/* 3D Routed Jumper Wires */}
      {wires.map((w) => (
        <WireMesh3D
          key={w.id}
          wire={w}
          components={components}
          obstacles={obstacleAABBs}
          selected={selectedWireId === w.id}
          interactive={!pendingWireStart && !isWirePressing}
          onSelect={(wid) => {
            onSelectComponent(null);
            onSelectWire(wid);
          }}
        />
      ))}

      {/* 3D Sticky-Note Annotations (D4) */}
      {onUpdateNote &&
        onDeleteNote &&
        notes.map((n) => (
          <Note3DMesh
            key={n.id}
            note={n}
            components={components}
            onUpdateNote={onUpdateNote}
            onDeleteNote={onDeleteNote}
          />
        ))}

      {/* Live Preview Wire (never intercept raycasts when targeting pins) */}
      {previewGeom && (
        <mesh geometry={previewGeom} raycast={() => null}>
          <meshBasicMaterial color={wireColor} transparent opacity={0.75} />
        </mesh>
      )}

      {/* Movable 3D Hand / Obstacle proxy for HC-SR04 & PIR on workbench (C3) */}
      {showHand && (
        <group
          position={targetBlockPos}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDraggingTarget(true);
            onDraggingChange(true);
          }}
          onPointerOver={() => {
            onHoverPinTarget?.(null);
            onHoverPin(tr('Mão / Obstáculo 3D (arraste perto de HC-SR04 ou PIR)', '3D Hand / Obstacle (drag near HC-SR04 or PIR)'));
          }}
          onPointerOut={() => {
            onHoverPin(null);
          }}
        >
          {/* Palm */}
          <mesh position={[0, 0.008, 0]} castShadow>
            <boxGeometry args={[0.036, 0.026, 0.012]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.55} />
          </mesh>
          {/* Four fingers silhouette */}
          {[-0.012, -0.004, 0.004, 0.012].map((fx, i) => (
            <mesh key={i} position={[fx, 0.026 + (i === 1 || i === 2 ? 0.002 : 0), 0]} castShadow>
              <boxGeometry args={[0.006, 0.016, 0.009]} />
              <meshStandardMaterial color="#fbbf24" roughness={0.5} />
            </mesh>
          ))}
          {/* Base stand ring */}
          <mesh position={[0, -0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.014, 0.02, 24]} />
            <meshBasicMaterial color="#f97316" side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
    </group>
  );
}
