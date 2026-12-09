import { useEffect, useRef, useState } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { COMPONENT_CATALOG } from '../../catalog/components';
import { getBreadboardTopTexture } from './pcbTextures';

interface BreadboardMeshProps {
  compId: string;
  draggingActive?: boolean;
  onPinClick: (cid: string, pid: string) => void;
  onHoverPin: (text: string | null) => void;
}

const DRAG_THRESHOLD_PX = 4;

export function BreadboardMesh({ compId, draggingActive, onPinClick, onHoverPin }: BreadboardMeshProps) {
  const pins = COMPONENT_CATALOG.breadboard.pins;
  const instRef = useRef<THREE.InstancedMesh>(null);
  const holeDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const topTex = getBreadboardTopTexture();

  useEffect(() => {
    const mesh = instRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    pins.forEach((p, idx) => {
      dummy.position.set(p.localPos[0], p.localPos[1] - 0.0004, p.localPos[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [pins]);

  return (
    <group>
      {/* ABS Plastic Breadboard Body */}
      <RoundedBox args={[0.16, 0.0052, 0.064]} radius={0.0012} smoothness={3} position={[0, 0.003, 0]} castShadow receiveShadow>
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

      {/* 420 Instanced Holes in 1 Draw Call */}
      <instancedMesh
        ref={instRef}
        args={[undefined, undefined, pins.length]}
        onPointerDown={(e) => {
          if (e.button === 0) {
            holeDownPosRef.current = { x: e.clientX, y: e.clientY };
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          const down = holeDownPosRef.current;
          holeDownPosRef.current = null;
          const distPx = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : e.delta;
          if (draggingActive || distPx > DRAG_THRESHOLD_PX || e.delta > DRAG_THRESHOLD_PX) return;
          if (e.instanceId !== undefined && pins[e.instanceId]) {
            onPinClick(compId, pins[e.instanceId].id);
          }
        }}
        onPointerMove={(e) => {
          if (draggingActive) return;
          e.stopPropagation();
          if (e.instanceId !== undefined && pins[e.instanceId]) {
            setHoveredIdx(e.instanceId);
            onHoverPin(`Protoboard: ${pins[e.instanceId].label}`);
          }
        }}
        onPointerOut={() => {
          if (draggingActive) return;
          setHoveredIdx(null);
          onHoverPin(null);
        }}
      >
        <boxGeometry args={[0.0022, 0.0014, 0.0022]} />
        <meshStandardMaterial color="#0f172a" roughness={0.7} />
      </instancedMesh>

      {!draggingActive && hoveredIdx !== null && pins[hoveredIdx] && (
        <mesh position={pins[hoveredIdx].localPos}>
          <sphereGeometry args={[0.0022, 12, 12]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>
      )}
    </group>
  );
}
