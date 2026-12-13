import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { LedVisualState } from '../../sim/circuitSolver';

export function SmokePuff() {
  const gRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!gRef.current) return;
    const t = clock.getElapsedTime();
    gRef.current.children.forEach((child, idx) => {
      const phase = (t * 1.4 + idx * 0.35) % 1;
      child.position.y = 0.015 + phase * 0.055;
      child.position.x = Math.sin(t * 3 + idx) * 0.005 * phase;
      child.scale.setScalar(0.5 + phase * 1.3);
    });
  });

  return (
    <group ref={gRef}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 0.02 + i * 0.012, 0]} raycast={() => null}>
          <sphereGeometry args={[0.006, 8, 8]} />
          <meshStandardMaterial color="#94a3b8" transparent opacity={0.45} />
        </mesh>
      ))}
    </group>
  );
}

export function LedMesh({ color, ledState }: { color: string; ledState?: LedVisualState }) {
  const brightness = ledState?.brightness ?? 0;
  const burned = Boolean(ledState?.burnedOut);

  return (
    <group>
      {/* Tinned leads */}
      <mesh position={[-0.0035, 0.004, 0]}>
        <cylinderGeometry args={[0.00055, 0.00055, 0.0085, 8]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0.0035, 0.004, 0]}>
        <cylinderGeometry args={[0.00055, 0.00055, 0.0085, 8]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* Rim collar */}
      <mesh position={[0, 0.0085, 0]} castShadow>
        <cylinderGeometry args={[0.0062, 0.0062, 0.0018, 20]} />
        <meshPhysicalMaterial
          color={burned ? '#1e293b' : color}
          roughness={0.2}
          clearcoat={0.9}
          transparent
          opacity={0.9}
        />
      </mesh>
      {/* Epoxy cylindrical body + dome */}
      <mesh position={[0, 0.012, 0]} castShadow>
        <cylinderGeometry args={[0.0052, 0.0052, 0.006, 20]} />
        <meshPhysicalMaterial
          color={burned ? '#0f172a' : color}
          emissive={burned ? '#000000' : color}
          emissiveIntensity={brightness * 2.2}
          roughness={0.12}
          clearcoat={1.0}
          transparent
          opacity={burned ? 0.95 : 0.82}
        />
      </mesh>
      <mesh position={[0, 0.015, 0]} castShadow>
        <sphereGeometry args={[0.0052, 20, 20]} />
        <meshPhysicalMaterial
          color={burned ? '#0f172a' : color}
          emissive={burned ? '#000000' : color}
          emissiveIntensity={brightness * 2.6}
          roughness={0.1}
          clearcoat={1.0}
          transparent
          opacity={burned ? 0.95 : 0.84}
        />
      </mesh>
      {/* Inner glowing LED die */}
      {!burned && (
        <mesh position={[0, 0.0115, 0]}>
          <boxGeometry args={[0.0022, 0.002, 0.0022]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive={color}
            emissiveIntensity={0.4 + brightness * 4.0}
          />
        </mesh>
      )}
      {/* Subtle light halo when illuminated */}
      {!burned && brightness > 0.1 && (
        <mesh position={[0, 0.014, 0]}>
          <sphereGeometry args={[0.0095, 16, 16]} />
          <meshBasicMaterial color={color} transparent opacity={brightness * 0.22} depthWrite={false} />
        </mesh>
      )}
      {burned && <SmokePuff />}
    </group>
  );
}

export function resistorBandColors(ohm: number): [string, string, string] {
  const val = Math.max(10, Math.round(ohm));
  const str = String(val);
  const palette = ['#0f172a', '#78350f', '#dc2626', '#f97316', '#eab308', '#16a34a', '#2563eb', '#9333ea', '#64748b', '#f8fafc'];
  const d1 = Number(str[0]) || 1;
  const d2 = Number(str[1]) || 0;
  const mult = Math.max(0, Math.min(9, str.length - 2));
  return [palette[d1], palette[d2], palette[mult]];
}

export function ResistorMesh({ ohm }: { ohm: number }) {
  const bands = resistorBandColors(ohm);
  return (
    <group>
      {/* Tinned wire leads */}
      <mesh position={[0, 0.005, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.00055, 0.00055, 0.020, 8]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* Ceramic dog-bone body */}
      <mesh position={[0, 0.005, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.0024, 0.0024, 0.011, 16]} />
        <meshStandardMaterial color="#f5deb3" roughness={0.45} />
      </mesh>
      <mesh position={[-0.0052, 0.005, 0]}>
        <sphereGeometry args={[0.0027, 12, 12]} />
        <meshStandardMaterial color="#f5deb3" roughness={0.45} />
      </mesh>
      <mesh position={[0.0052, 0.005, 0]}>
        <sphereGeometry args={[0.0027, 12, 12]} />
        <meshStandardMaterial color="#f5deb3" roughness={0.45} />
      </mesh>
      {/* 3 Value bands + 1 Gold tolerance band */}
      {bands.map((col, idx) => (
        <mesh key={idx} position={[-0.0034 + idx * 0.0022, 0.005, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.00255, 0.00255, 0.001, 16]} />
          <meshStandardMaterial color={col} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0.0036, 0.005, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.00255, 0.00255, 0.001, 16]} />
        <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
      </mesh>
    </group>
  );
}

export function PushButtonMesh({
  pressed,
  onPress,
}: {
  pressed: boolean;
  onPress: (pressed: boolean) => void;
}) {
  return (
    <group>
      {/* Metallic bezel housing */}
      <RoundedBox args={[0.016, 0.0055, 0.016]} radius={0.001} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </RoundedBox>
      <mesh position={[0, 0.0069, 0]}>
        <boxGeometry args={[0.013, 0.0008, 0.013]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
      </mesh>
      {/* Corner rivets */}
      {[
        [-0.005, -0.005],
        [0.005, -0.005],
        [-0.005, 0.005],
        [0.005, 0.005],
      ].map(([rx, rz], i) => (
        <mesh key={i} position={[rx, 0.0074, rz]}>
          <cylinderGeometry args={[0.0009, 0.0009, 0.0006, 8]} />
          <meshStandardMaterial color="#334155" metalness={0.6} />
        </mesh>
      ))}
      {/* Clickable actuator plunger */}
      <mesh
        position={[0, pressed ? 0.0078 : 0.0098, 0]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onPress(true);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onPress(false);
        }}
        onPointerLeave={() => {
          if (pressed) onPress(false);
        }}
        castShadow
      >
        <cylinderGeometry args={[0.0046, 0.0048, 0.004, 18]} />
        <meshStandardMaterial color={pressed ? '#f87171' : '#dc2626'} roughness={0.35} />
      </mesh>
    </group>
  );
}

export function PotentiometerMesh({ potValue }: { potValue: number }) {
  const knobRot = (0.5 - potValue) * Math.PI * 1.5;
  return (
    <group>
      <RoundedBox args={[0.022, 0.009, 0.022]} radius={0.0014} smoothness={3} position={[0, 0.005, 0]} castShadow>
        <meshStandardMaterial color="#0284c7" roughness={0.38} />
      </RoundedBox>
      {/* Threaded metallic nut */}
      <mesh position={[0, 0.0102, 0]}>
        <cylinderGeometry args={[0.006, 0.006, 0.002, 6]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </mesh>
      {/* Rotating knurled dial */}
      <group position={[0, 0.0145, 0]} rotation={[0, knobRot, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.0065, 0.007, 0.0095, 20]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.005, 0.0032]}>
          <boxGeometry args={[0.0015, 0.001, 0.0048]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} />
        </mesh>
      </group>
    </group>
  );
}
