import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { COMPONENT_CATALOG } from '../../catalog/components';
import { tr } from '../../i18n';
import { getConnectedBreadboardPinIndices } from '../breadboardWireHelper';
import { getBreadboardTopTexture } from './pcbTextures';

interface BreadboardMeshProps {
  compId: string;
  draggingActive?: boolean;
  activeWirePinId?: string;
  holesOnly?: boolean;
  onPinPointerDown?: (cid: string, pid: string, clientX: number, clientY: number) => void;
  onPinPointerUp?: (cid: string, pid: string) => void;
  onHoverPin: (text: string | null) => void;
  onHoverHole?: (pinId: string | null) => void;
}

export function BreadboardMesh({
  compId,
  draggingActive,
  activeWirePinId,
  holesOnly = false,
  onPinPointerDown,
  onPinPointerUp,
  onHoverPin,
  onHoverHole,
}: BreadboardMeshProps) {
  const pins = COMPONENT_CATALOG.breadboard.pins;
  const visualInstRef = useRef<THREE.InstancedMesh>(null);
  const hitInstRef = useRef<THREE.InstancedMesh>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const topTex = getBreadboardTopTexture();

  useLayoutEffect(() => {
    const visualMesh = visualInstRef.current;
    const hitMesh = hitInstRef.current;
    const dummy = new THREE.Object3D();
    pins.forEach((p, idx) => {
      if (visualMesh) {
        dummy.position.set(p.localPos[0], p.localPos[1] - 0.0004, p.localPos[2]);
        dummy.updateMatrix();
        visualMesh.setMatrixAt(idx, dummy.matrix);
      }
      if (hitMesh) {
        dummy.position.set(p.localPos[0], p.localPos[1] + 0.0004, p.localPos[2]);
        dummy.updateMatrix();
        hitMesh.setMatrixAt(idx, dummy.matrix);
      }
    });
    if (visualMesh) {
      visualMesh.instanceMatrix.needsUpdate = true;
      visualMesh.computeBoundingSphere();
    }
    if (hitMesh) {
      hitMesh.instanceMatrix.needsUpdate = true;
      hitMesh.computeBoundingSphere();
    }
  }, [pins]);

  const connectedIndices = useMemo(() => {
    if (draggingActive || hoveredIdx === null || !pins[hoveredIdx]) return [];
    return getConnectedBreadboardPinIndices(pins[hoveredIdx].id);
  }, [draggingActive, hoveredIdx, pins]);

  const activeStartPin = useMemo(
    () => (activeWirePinId ? pins.find((p) => p.id === activeWirePinId) ?? null : null),
    [activeWirePinId, pins],
  );

  return (
    <group>
      {!holesOnly && (
        <>
          {/* ABS Plastic Breadboard Body */}
          <RoundedBox
            args={[0.16, 0.0052, 0.064]}
            radius={0.0012}
            smoothness={3}
            position={[0, 0.003, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#f1f5f9" roughness={0.42} />
          </RoundedBox>
          {/* Top Silkscreen (1-30, a-j, +/-) */}
          <mesh position={[0, 0.0057, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[0.157, 0.061]} />
            <meshStandardMaterial map={topTex} roughness={0.45} />
          </mesh>
          {/* Center DIP Channel */}
          <mesh position={[0, 0.0055, 0]}>
            <boxGeometry args={[0.152, 0.0008, 0.0032]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
          </mesh>

          {/* 420 Instanced Visual Holes (non-raycasted so hitInstRef handles all events) */}
          <instancedMesh
            ref={visualInstRef}
            args={[undefined, undefined, pins.length]}
            raycast={() => null}
          >
            <boxGeometry args={[0.0022, 0.0014, 0.0022]} />
            <meshStandardMaterial color="#0f172a" roughness={0.7} />
          </instancedMesh>
        </>
      )}

      {/* 420 Instanced Invisible Wider Hit Targets (pointerDown/pointerUp only — no onClick double-fire) */}
      <instancedMesh
        ref={hitInstRef}
        args={[undefined, undefined, pins.length]}
        userData={{ isPinTarget: true }}
        onPointerDown={(e) => {
          if (e.button !== 0 || draggingActive) return;
          if (e.instanceId === undefined || !pins[e.instanceId]) return;
          e.stopPropagation();
          onPinPointerDown?.(compId, pins[e.instanceId].id, e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.button !== 0 || draggingActive) return;
          if (e.instanceId === undefined || !pins[e.instanceId]) return;
          e.stopPropagation();
          onPinPointerUp?.(compId, pins[e.instanceId].id);
        }}
        onClick={(e) => {
          e.stopPropagation();
        }}
        onPointerMove={(e) => {
          if (draggingActive) return;
          e.stopPropagation();
          if (e.instanceId !== undefined && pins[e.instanceId]) {
            const pin = pins[e.instanceId];
            setHoveredIdx(e.instanceId);
            onHoverPin(`${tr('Protoboard:', 'Breadboard:')} ${pin.label}`);
            onHoverHole?.(pin.id);
          }
        }}
        onPointerOut={() => {
          if (draggingActive) return;
          setHoveredIdx(null);
          onHoverPin(null);
          onHoverHole?.(null);
        }}
      >
        <boxGeometry args={[0.004, 0.003, 0.0029]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </instancedMesh>

      {/* Connected strip/rail highlights (never intercept raycasts) */}
      {connectedIndices.map((idx) => {
        const p = pins[idx];
        return (
          <mesh
            key={p.id}
            position={[p.localPos[0], p.localPos[1] + 0.0003, p.localPos[2]]}
            rotation={[-Math.PI / 2, 0, 0]}
            raycast={() => null}
          >
            <ringGeometry args={[0.0012, 0.0019, 12]} />
            <meshBasicMaterial color="#0ea5e9" transparent opacity={0.65} />
          </mesh>
        );
      })}

      {/* Active wire origin hole highlight */}
      {activeStartPin && (
        <mesh position={activeStartPin.localPos} raycast={() => null}>
          <sphereGeometry args={[0.002, 12, 12]} />
          <meshBasicMaterial color="#22c55e" />
        </mesh>
      )}

      {/* Hovered hole marker (never intercept raycasts so clicks pass to hitInstRef) */}
      {!draggingActive && hoveredIdx !== null && pins[hoveredIdx] && (
        <mesh position={pins[hoveredIdx].localPos} raycast={() => null}>
          <sphereGeometry args={[0.0019, 12, 12]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>
      )}
    </group>
  );
}
