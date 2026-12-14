import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import type * as THREE from 'three';
import type { SimBridge } from '../../sim/simBridge';
import { stepSlewAngleDeg } from '../actuatorMotion';
import { getHcsr04Texture } from './pcbTextures';

export function BuzzerMesh({ freqHz }: { freqHz: number }) {
  const active = freqHz >= 40;
  return (
    <group>
      <mesh position={[0, 0.0065, 0]} castShadow>
        <cylinderGeometry args={[0.0105, 0.0105, 0.0115, 24]} />
        <meshStandardMaterial color="#0f172a" roughness={0.38} />
      </mesh>
      {/* Acoustic aperture revealing brass piezo disc */}
      <mesh position={[0, 0.0124, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.0032, 18]} />
        <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.0125, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.0035, 0.0052, 20]} />
        <meshStandardMaterial
          color={active ? '#a855f7' : '#334155'}
          emissive={active ? '#a855f7' : '#000000'}
          emissiveIntensity={active ? 1.5 : 0}
        />
      </mesh>
    </group>
  );
}

export function ServoMesh({
  angleDeg,
  bridge,
  componentId,
}: {
  angleDeg: number;
  bridge?: SimBridge;
  componentId?: string;
}) {
  const hornRef = useRef<THREE.Group>(null);
  const slewedDegRef = useRef(angleDeg);
  const rad = ((angleDeg - 90) * Math.PI) / 180;

  useFrame((_, delta) => {
    if (!hornRef.current || !bridge || !componentId) return;
    const targetDeg = bridge.latestSnapshot.servoAngles[componentId] ?? angleDeg;
    const nextDeg = stepSlewAngleDeg(
      slewedDegRef.current,
      targetDeg,
      Math.min(Math.max(delta, 0), 0.1),
    );
    slewedDegRef.current = nextDeg;
    hornRef.current.rotation.y = ((nextDeg - 90) * Math.PI) / 180;
  });

  return (
    <group>
      {/* Translucent blue SG90 body */}
      <RoundedBox args={[0.032, 0.018, 0.016]} radius={0.0012} smoothness={2} position={[0, 0.010, 0]} castShadow>
        <meshPhysicalMaterial color="#0284c7" roughness={0.28} clearcoat={0.6} transparent opacity={0.92} />
      </RoundedBox>
      {/* Mounting flange ears */}
      <mesh position={[0, 0.014, 0]} castShadow>
        <boxGeometry args={[0.042, 0.0022, 0.016]} />
        <meshPhysicalMaterial color="#0284c7" roughness={0.3} transparent opacity={0.9} />
      </mesh>
      {/* Top gearbox boss */}
      <mesh position={[0.006, 0.020, 0]} castShadow>
        <cylinderGeometry args={[0.0058, 0.0062, 0.004, 18]} />
        <meshPhysicalMaterial color="#0369a1" roughness={0.25} />
      </mesh>
      {/* Rotating white servo horn */}
      <group ref={hornRef} position={[0.006, 0.023, 0]} rotation={[0, rad, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.0038, 0.0038, 0.0032, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </mesh>
        <RoundedBox args={[0.020, 0.0022, 0.0048]} radius={0.0008} smoothness={2} position={[0.008, 0.0005, 0]} castShadow>
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </RoundedBox>
        <mesh position={[0.006, 0.0022, 0]}>
          <cylinderGeometry args={[0.0009, 0.0009, 0.001, 10]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.8} />
        </mesh>
      </group>
    </group>
  );
}

export function Hcsr04Mesh() {
  const tex = getHcsr04Texture();
  return (
    <group>
      <RoundedBox args={[0.045, 0.020, 0.0036]} radius={0.0008} smoothness={2} position={[0, 0.011, 0]} castShadow>
        <meshStandardMaterial color="#0369a1" roughness={0.35} />
      </RoundedBox>
      <mesh position={[0, 0.011, -0.0019]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.043, 0.018]} />
        <meshStandardMaterial map={tex} roughness={0.38} />
      </mesh>
      {/* Metal crystal */}
      <RoundedBox args={[0.009, 0.0035, 0.0025]} radius={0.001} smoothness={2} position={[0, 0.017, -0.0025]}>
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      {/* Twin aluminum transducers + dark acoustic grilles */}
      {[-0.012, 0.012].map((tx, i) => (
        <group key={i} position={[tx, 0.011, -0.0055]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.0072, 0.0072, 0.008, 20]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
          </mesh>
          <mesh position={[0, 0, -0.0042]} rotation={[Math.PI, 0, 0]}>
            <circleGeometry args={[0.0056, 16]} />
            <meshStandardMaterial color="#1e293b" roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function IrSensorMesh() {
  return (
    <group>
      <RoundedBox args={[0.022, 0.0032, 0.028]} radius={0.0006} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.4} />
      </RoundedBox>
      {/* Comparator IC */}
      <mesh position={[0, 0.0062, -0.003]}>
        <boxGeometry args={[0.005, 0.0018, 0.006]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      {/* Blue adjustment trimpot */}
      <mesh position={[0, 0.0068, -0.009]}>
        <boxGeometry args={[0.005, 0.003, 0.005]} />
        <meshStandardMaterial color="#0284c7" />
      </mesh>
      {/* IR Emitter & Photodiode */}
      <mesh position={[-0.004, 0.0072, 0.010]}>
        <boxGeometry args={[0.004, 0.004, 0.0055]} />
        <meshStandardMaterial color="#1e293b" roughness={0.3} />
      </mesh>
      <mesh position={[0.004, 0.0072, 0.010]}>
        <boxGeometry args={[0.004, 0.004, 0.0055]} />
        <meshPhysicalMaterial color="#38bdf8" roughness={0.15} clearcoat={1} />
      </mesh>
    </group>
  );
}

export function RobotChassisWorkbenchMesh() {
  return (
    <group>
      {/* Acrylic deck */}
      <RoundedBox args={[0.088, 0.005, 0.110]} radius={0.002} smoothness={2} position={[0, 0.008, 0]} castShadow>
        <meshPhysicalMaterial color="#1e293b" roughness={0.25} clearcoat={0.7} />
      </RoundedBox>
      {/* L298N Red Driver Board + Black Aluminum Heatsink */}
      <RoundedBox args={[0.044, 0.004, 0.036]} radius={0.0008} smoothness={2} position={[0, 0.0125, -0.022]} castShadow>
        <meshStandardMaterial color="#dc2626" roughness={0.35} />
      </RoundedBox>
      <mesh position={[0, 0.0185, -0.026]} castShadow>
        <boxGeometry args={[0.022, 0.010, 0.012]} />
        <meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.35} />
      </mesh>
      {/* Yellow gearmotors */}
      {[-0.032, 0.032].map((mx, i) => (
        <mesh key={i} position={[mx, 0.006, 0.018]}>
          <boxGeometry args={[0.016, 0.010, 0.032]} />
          <meshStandardMaterial color="#eab308" roughness={0.4} />
        </mesh>
      ))}
      {/* Rubber wheels + yellow hubs */}
      {[-0.048, 0.048].map((wx, i) => (
        <group key={i} position={[wx, 0.010, 0.018]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 0.009, 24]} />
            <meshStandardMaterial color="#0f172a" roughness={0.85} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.010, 0.010, 0.0096, 16]} />
            <meshStandardMaterial color="#eab308" roughness={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function Battery5vMesh() {
  return (
    <group>
      <RoundedBox args={[0.048, 0.014, 0.028]} radius={0.0018} smoothness={3} position={[0, 0.008, 0]} castShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </RoundedBox>
      <mesh position={[0.008, 0.0155, 0]}>
        <boxGeometry args={[0.024, 0.001, 0.020]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.3} />
      </mesh>
      <mesh position={[-0.016, 0.0155, -0.007]}>
        <sphereGeometry args={[0.0018, 10, 10]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.4} />
      </mesh>
    </group>
  );
}
