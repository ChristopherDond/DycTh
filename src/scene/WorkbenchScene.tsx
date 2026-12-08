import { useMemo, useRef, useState } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getPinWorldPos, PlacedComponent, WireConnection } from '../catalog/components';
import type { SimBridge, SimTelemetry } from '../sim/simBridge';
import { PartMesh3D } from './PartMesh3D';
import { WireMesh3D } from './WireMesh3D';

export interface PendingWireStart {
  componentId: string;
  pinId: string;
}

interface WorkbenchSceneProps {
  components: PlacedComponent[];
  wires: WireConnection[];
  telemetry: SimTelemetry;
  bridge: SimBridge;
  selectedComponentId: string | null;
  selectedWireId: string | null;
  pendingWireStart: PendingWireStart | null;
  wireColor: string;
  onSelectComponent: (id: string | null) => void;
  onSelectWire: (id: string | null) => void;
  onMoveComponent: (id: string, position: [number, number, number]) => void;
  onPinClick: (componentId: string, pinId: string) => void;
  onButtonPress: (componentId: string, pressed: boolean) => void;
  onHoverPin: (text: string | null) => void;
  onDraggingChange: (dragging: boolean) => void;
}

const SNAP = 0.005;
const snapVal = (v: number) => Math.round(v / SNAP) * SNAP;

export function WorkbenchScene({
  components,
  wires,
  telemetry,
  bridge,
  selectedComponentId,
  selectedWireId,
  pendingWireStart,
  wireColor,
  onSelectComponent,
  onSelectWire,
  onMoveComponent,
  onPinClick,
  onButtonPress,
  onHoverPin,
  onDraggingChange,
}: WorkbenchSceneProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<[number, number, number] | null>(null);
  const [targetBlockPos, setTargetBlockPos] = useState<[number, number, number]>([0.06, 0.015, -0.22]);
  const [draggingTarget, setDraggingTarget] = useState(false);

  const hasSonar = components.some((c) => c.type === 'hcsr04');
  const tmpStart = useMemo(() => new THREE.Vector3(), []);
  const tmpEnd = useMemo(() => new THREE.Vector3(), []);

  // Compute preview wire geometry while connecting pins
  const previewGeom = useMemo(() => {
    if (!pendingWireStart || !cursorWorld) return null;
    const comp = components.find((c) => c.id === pendingWireStart.componentId);
    if (!comp) return null;
    tmpStart.set(...getPinWorldPos(comp, pendingWireStart.pinId));
    tmpEnd.set(...cursorWorld);
    const dist = tmpStart.distanceTo(tmpEnd);
    const arch = Math.max(0.015, dist * 0.4);
    const mid = tmpStart.clone().lerp(tmpEnd, 0.5);
    mid.y += arch;
    const curve = new THREE.CatmullRomCurve3([tmpStart.clone(), mid, tmpEnd.clone()]);
    return new THREE.TubeGeometry(curve, 16, 0.001, 6, false);
  }, [pendingWireStart, cursorWorld, components, tmpStart, tmpEnd]);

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
      }
    }
    bridge.stepFrame(delta, distances, {});
  });

  const handlePlanePointerMove = (e: ThreeEvent<PointerEvent>) => {
    const pt = e.point;
    if (pendingWireStart) {
      setCursorWorld([pt.x, 0.012, pt.z]);
    }
    if (draggingTarget) {
      setTargetBlockPos([snapVal(pt.x), 0.015, snapVal(pt.z)]);
      return;
    }
    if (draggingId) {
      const comp = components.find((c) => c.id === draggingId);
      const y = comp ? comp.position[1] : 0;
      onMoveComponent(draggingId, [
        Math.max(-0.26, Math.min(0.26, snapVal(pt.x))),
        y,
        Math.max(-0.19, Math.min(0.19, snapVal(pt.z))),
      ]);
    }
  };

  const stopDrag = () => {
    if (draggingId || draggingTarget) {
      setDraggingId(null);
      setDraggingTarget(false);
      onDraggingChange(false);
    }
  };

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
          e.stopPropagation();
          onSelectComponent(null);
          onSelectWire(null);
        }}
      >
        <planeGeometry args={[0.62, 0.46]} />
        <meshStandardMaterial color="#0f2922" roughness={0.85} />
      </mesh>
      <gridHelper args={[0.6, 30, '#1e4e42', '#153b32']} position={[0, 0, 0]} />

      {/* Placed 3D components */}
      {components.map((comp) => (
        <PartMesh3D
          key={comp.id}
          component={comp}
          telemetry={telemetry}
          selected={selectedComponentId === comp.id}
          wiringActive={Boolean(pendingWireStart)}
          onSelect={(id) => {
            onSelectWire(null);
            onSelectComponent(id);
          }}
          onStartDrag={(id) => {
            setDraggingId(id);
            onDraggingChange(true);
          }}
          onPinClick={onPinClick}
          onButtonPress={onButtonPress}
          onHoverPin={onHoverPin}
        />
      ))}

      {/* 3D Bézier Jumper Wires */}
      {wires.map((w) => (
        <WireMesh3D
          key={w.id}
          wire={w}
          components={components}
          selected={selectedWireId === w.id}
          onSelect={(wid) => {
            onSelectComponent(null);
            onSelectWire(wid);
          }}
        />
      ))}

      {/* Live Preview Wire */}
      {previewGeom && (
        <mesh geometry={previewGeom}>
          <meshBasicMaterial color={wireColor} transparent opacity={0.75} />
        </mesh>
      )}

      {/* Movable HC-SR04 target block when HC-SR04 is on workbench */}
      {hasSonar && (
        <mesh
          position={targetBlockPos}
          castShadow
          onPointerDown={(e) => {
            e.stopPropagation();
            setDraggingTarget(true);
            onDraggingChange(true);
          }}
        >
          <boxGeometry args={[0.04, 0.03, 0.02]} />
          <meshStandardMaterial color="#f97316" />
        </mesh>
      )}
    </group>
  );
}
