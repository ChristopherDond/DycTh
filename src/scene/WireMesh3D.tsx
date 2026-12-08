import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { getPinWorldPos, PlacedComponent, WireConnection } from '../catalog/components';

interface WireMesh3DProps {
  wire: WireConnection;
  components: PlacedComponent[];
  selected: boolean;
  onSelect: (wireId: string) => void;
}

export function WireMesh3D({ wire, components, selected, onSelect }: WireMesh3DProps) {
  const [hovered, setHovered] = useState(false);

  const geometry = useMemo(() => {
    const fromComp = components.find((c) => c.id === wire.fromComponentId);
    const toComp = components.find((c) => c.id === wire.toComponentId);
    if (!fromComp || !toComp) return null;

    const p1 = new THREE.Vector3(...getPinWorldPos(fromComp, wire.fromPinId));
    const p2 = new THREE.Vector3(...getPinWorldPos(toComp, wire.toPinId));
    const dist = p1.distanceTo(p2);
    const archH = Math.max(0.016, Math.min(0.055, dist * 0.45));

    const c1 = new THREE.Vector3(p1.x, p1.y + archH, p1.z);
    const mid = p1.clone().lerp(p2, 0.5);
    mid.y += archH * 1.15;
    const c2 = new THREE.Vector3(p2.x, p2.y + archH, p2.z);

    const curve = new THREE.CatmullRomCurve3([p1, c1, mid, c2, p2]);
    return new THREE.TubeGeometry(curve, 20, selected ? 0.0016 : 0.0011, 8, false);
  }, [wire, components, selected]);

  const endpoints = useMemo(() => {
    const fromComp = components.find((c) => c.id === wire.fromComponentId);
    const toComp = components.find((c) => c.id === wire.toComponentId);
    if (!fromComp || !toComp) return null;
    return {
      p1: getPinWorldPos(fromComp, wire.fromPinId),
      p2: getPinWorldPos(toComp, wire.toPinId),
    };
  }, [wire, components]);

  if (!geometry || !endpoints) return null;

  return (
    <group>
      <mesh
        geometry={geometry}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(wire.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <meshStandardMaterial
          color={selected ? '#f8fafc' : wire.color}
          emissive={hovered || selected ? wire.color : '#000000'}
          emissiveIntensity={selected ? 0.8 : hovered ? 0.4 : 0}
          roughness={0.35}
        />
      </mesh>
      {/* Dupont connector boots */}
      <mesh position={endpoints.p1}>
        <boxGeometry args={[0.0028, 0.006, 0.0028]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={endpoints.p2}>
        <boxGeometry args={[0.0028, 0.006, 0.0028]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
    </group>
  );
}
