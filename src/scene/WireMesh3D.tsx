import { useEffect, useMemo, useState } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { getPinWorldPos, PlacedComponent, WireConnection } from '../catalog/components';
import { computeRouteLengthMm, computeWireRoute, type ObstacleAABB } from './wireRouting';
import { resolveMeshRaycast } from './breadboardWireHelper';

interface WireMesh3DProps {
  wire: WireConnection;
  components: PlacedComponent[];
  obstacles: ObstacleAABB[];
  selected: boolean;
  interactive?: boolean;
  onSelect: (wireId: string) => void;
}

export function WireMesh3D({
  wire,
  components,
  obstacles,
  selected,
  interactive = true,
  onSelect,
}: WireMesh3DProps) {
  const [hovered, setHovered] = useState(false);

  const routeInfo = useMemo(() => {
    const fromComp = components.find((c) => c.id === wire.fromComponentId);
    const toComp = components.find((c) => c.id === wire.toComponentId);
    if (!fromComp || !toComp) return null;

    const p1 = getPinWorldPos(fromComp, wire.fromPinId);
    const p2 = getPinWorldPos(toComp, wire.toPinId);
    const style = wire.routeStyle ?? 'curved';
    const points = computeWireRoute(
      p1,
      p2,
      obstacles,
      style,
      [wire.fromComponentId, wire.toComponentId],
      wire.routeLane ?? 0,
    );
    const vectors = points.map((pt) => new THREE.Vector3(...pt));
    const midPt = points[Math.floor(points.length / 2)] ?? p1;
    const lengthMm = computeRouteLengthMm(points);

    let geometry: THREE.TubeGeometry;
    if (style === 'orthogonal') {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 0; i < vectors.length - 1; i++) {
        if (vectors[i].distanceToSquared(vectors[i + 1]) > 1e-10) {
          path.add(new THREE.LineCurve3(vectors[i], vectors[i + 1]));
        }
      }
      geometry = new THREE.TubeGeometry(path, 28, selected ? 0.0016 : 0.0011, 8, false);
    } else {
      const curve = new THREE.CatmullRomCurve3(vectors);
      geometry = new THREE.TubeGeometry(curve, 22, selected ? 0.0016 : 0.0011, 8, false);
    }

    return {
      geometry,
      p1,
      p2,
      midPt,
      lengthMm,
      fromLabel: fromComp.label,
      toLabel: toComp.label,
      style,
    };
  }, [wire, components, obstacles, selected]);

  useEffect(() => {
    const geom = routeInfo?.geometry;
    return () => {
      geom?.dispose();
    };
  }, [routeInfo?.geometry]);

  if (!routeInfo) return null;

  const hasPinTargetAlongRay = (e: ThreeEvent<MouseEvent | PointerEvent>) =>
    e.intersections.some((hit) => Boolean(hit.object.userData?.isPinTarget));

  return (
    <group>
      <mesh
        geometry={routeInfo.geometry}
        raycast={resolveMeshRaycast(interactive)}
        onClick={(e) => {
          if (hasPinTargetAlongRay(e)) return;
          e.stopPropagation();
          onSelect(wire.id);
        }}
        onPointerOver={(e) => {
          if (hasPinTargetAlongRay(e)) return;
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
      {/* Dupont connector boots must not block shared pins or nearby breadboard holes */}
      <mesh position={routeInfo.p1} raycast={() => null}>
        <boxGeometry args={[0.0028, 0.006, 0.0028]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={routeInfo.p2} raycast={() => null}>
        <boxGeometry args={[0.0028, 0.006, 0.0028]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>

      {/* Discrete tooltip above selected wire, or compact always-visible bus label badge */}
      {selected ? (
        <Html
          position={[routeInfo.midPt[0], routeInfo.midPt[1] + 0.012, routeInfo.midPt[2]]}
          center
          distanceFactor={0.65}
          zIndexRange={[10, 0]}
        >
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.94)',
              color: '#e2e8f0',
              border: '1px solid #38bdf8',
              borderRadius: 5,
              padding: '2px 7px',
              fontSize: 10,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
            }}
          >
            {wire.label ? <strong style={{ color: '#38bdf8', marginRight: 5 }}>[{wire.label}]</strong> : null}
            {routeInfo.fromLabel}:{wire.fromPinId} ↔ {routeInfo.toLabel}:{wire.toPinId} · {routeInfo.lengthMm} mm
            {routeInfo.style === 'orthogonal' ? ' (90°)' : ''}
          </div>
        </Html>
      ) : wire.label ? (
        <Html
          position={[routeInfo.midPt[0], routeInfo.midPt[1] + 0.01, routeInfo.midPt[2]]}
          center
          distanceFactor={0.65}
          zIndexRange={[10, 0]}
        >
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.9)',
              color: '#f8fafc',
              border: `1px solid ${wire.color === '#111827' ? '#64748b' : wire.color}`,
              borderRadius: 4,
              padding: '1px 5px',
              fontSize: 9.5,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
            }}
          >
            {wire.label}
          </div>
        </Html>
      ) : null}
    </group>
  );
}
