import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { MotorCommand } from '../../sim/hbridge';
import type { SimBridge } from '../../sim/simBridge';

function paintOledPixels(
  pixels: Uint8Array,
  tex: THREE.DataTexture,
  buffer: Uint8Array | undefined,
): void {
  for (let page = 0; page < 8; page++) {
    for (let col = 0; col < 128; col++) {
      const byte = buffer ? (buffer[page * 128 + col] ?? 0) : 0;
      for (let bit = 0; bit < 8; bit++) {
        const y = page * 8 + bit;
        const on = (byte & (1 << bit)) !== 0;
        const idx = (y * 128 + col) * 4;
        if (on) {
          // Classic dual-color 0.96" SSD1306 look (amber top 16px, cyan bottom 48px)
          pixels[idx] = y < 16 ? 250 : 56;
          pixels[idx + 1] = y < 16 ? 204 : 210;
          pixels[idx + 2] = y < 16 ? 21 : 248;
          pixels[idx + 3] = 255;
        } else {
          pixels[idx] = 6;
          pixels[idx + 1] = 10;
          pixels[idx + 2] = 18;
          pixels[idx + 3] = 255;
        }
      }
    }
  }
  tex.needsUpdate = true;
}

export function useOledTexture(
  buffer?: Uint8Array,
  bridge?: SimBridge,
  deviceId?: string,
): THREE.DataTexture {
  const { tex, pixels } = useMemo(() => {
    const px = new Uint8Array(128 * 64 * 4);
    const t = new THREE.DataTexture(px, 128, 64, THREE.RGBAFormat);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.flipY = true;
    t.needsUpdate = true;
    return { tex: t, pixels: px };
  }, []);

  const lastPaintedRef = useRef<Uint8Array | undefined | null>(null);

  useEffect(() => {
    if (lastPaintedRef.current === buffer) return;
    lastPaintedRef.current = buffer;
    paintOledPixels(pixels, tex, buffer);
  }, [buffer, pixels, tex]);

  useFrame(() => {
    if (!bridge || !deviceId) return;
    const liveBuf = bridge.latestSnapshot.oledBuffers[deviceId];
    if (liveBuf === lastPaintedRef.current) return;
    lastPaintedRef.current = liveBuf;
    paintOledPixels(pixels, tex, liveBuf);
  });

  return tex;
}

export function OledSsd1306Mesh({
  buffer,
  bridge,
  deviceId,
}: {
  buffer?: Uint8Array;
  bridge?: SimBridge;
  deviceId?: string;
}) {
  const tex = useOledTexture(buffer, bridge, deviceId);

  return (
    <group>
      <RoundedBox args={[0.032, 0.0032, 0.032]} radius={0.0008} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#0369a1" roughness={0.35} />
      </RoundedBox>
      <RoundedBox args={[0.029, 0.0022, 0.019]} radius={0.0006} smoothness={2} position={[0, 0.0064, 0.002]} castShadow>
        <meshPhysicalMaterial color="#020617" roughness={0.12} clearcoat={0.9} />
      </RoundedBox>
      <mesh position={[0, 0.0076, 0.002]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.025, 0.014]} />
        <meshBasicMaterial map={tex} />
      </mesh>
    </group>
  );
}

export function Mpu6050Mesh({ tiltX = 0, tiltZ = 0 }: { tiltX?: number; tiltZ?: number }) {
  return (
    <group rotation={[(tiltX * Math.PI) / 180, 0, (-tiltZ * Math.PI) / 180]}>
      <RoundedBox args={[0.024, 0.003, 0.018]} radius={0.0006} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#0284c7" roughness={0.35} />
      </RoundedBox>
      {/* MPU-6050 QFN-24 MEMS IC */}
      <mesh position={[0, 0.0062, -0.001]} castShadow>
        <boxGeometry args={[0.0048, 0.0014, 0.0048]} />
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </mesh>
      {/* Axes marker */}
      <mesh position={[0.006, 0.0058, -0.005]}>
        <boxGeometry args={[0.005, 0.0005, 0.001]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh position={[-0.008, 0.006, -0.005]}>
        <boxGeometry args={[0.002, 0.001, 0.0016]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.2} />
      </mesh>
    </group>
  );
}

export function LdrMesh({ lightLevel = 0.5 }: { lightLevel?: number }) {
  return (
    <group>
      <RoundedBox args={[0.022, 0.003, 0.026]} radius={0.0006} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#1e3a8a" roughness={0.38} />
      </RoundedBox>
      <mesh position={[0, 0.0065, -0.002]}>
        <boxGeometry args={[0.005, 0.0028, 0.005]} />
        <meshStandardMaterial color="#0284c7" />
      </mesh>
      {/* CdS photoresistor ceramic disc */}
      <mesh position={[0, 0.0072, 0.008]} castShadow>
        <cylinderGeometry args={[0.0048, 0.0048, 0.0024, 18]} />
        <meshStandardMaterial color="#d97706" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.0086, 0.008]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.0038, 16]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fde047"
          emissiveIntensity={lightLevel * 1.8}
        />
      </mesh>
    </group>
  );
}

export function NeoPixelMesh({ colors = [] }: { colors?: string[] }) {
  const count = 8;
  return (
    <group>
      <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
        <ringGeometry args={[0.009, 0.0175, 24]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.0034, 0]} castShadow>
        <cylinderGeometry args={[0.0175, 0.0175, 0.0016, 24]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      {Array.from({ length: count }, (_, idx) => {
        const angle = (idx / count) * Math.PI * 2;
        const r = 0.0132;
        const col = colors[idx] ?? '#1e293b';
        const lit = Boolean(colors[idx] && colors[idx] !== '#000000');
        return (
          <group key={idx} position={[Math.cos(angle) * r, 0.005, Math.sin(angle) * r]} rotation={[0, -angle, 0]}>
            <mesh>
              <boxGeometry args={[0.0036, 0.0014, 0.0036]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.001, 0]}>
              <cylinderGeometry args={[0.0013, 0.0013, 0.0008, 12]} />
              <meshStandardMaterial
                color={col}
                emissive={lit ? col : '#000000'}
                emissiveIntensity={lit ? 2.4 : 0}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export function Relay5vMesh({ active = false }: { active?: boolean }) {
  return (
    <group>
      <RoundedBox args={[0.038, 0.0032, 0.028]} radius={0.0008} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#1d4ed8" roughness={0.38} />
      </RoundedBox>
      {/* Iconic Songle blue relay cube */}
      <RoundedBox args={[0.018, 0.014, 0.015]} radius={0.0008} smoothness={2} position={[-0.002, 0.0125, 0]} castShadow>
        <meshStandardMaterial color="#0284c7" roughness={0.32} />
      </RoundedBox>
      {/* Green 3-way screw terminal block */}
      <RoundedBox args={[0.008, 0.009, 0.020]} radius={0.0005} smoothness={2} position={[0.013, 0.010, 0]} castShadow>
        <meshStandardMaterial color="#15803d" roughness={0.4} />
      </RoundedBox>
      {/* Active relay coil indicator LED */}
      <mesh position={[-0.014, 0.0064, 0.009]}>
        <boxGeometry args={[0.0022, 0.0012, 0.0016]} />
        <meshStandardMaterial
          color={active ? '#22c55e' : '#7f1d1d'}
          emissive={active ? '#22c55e' : '#ef4444'}
          emissiveIntensity={active ? 2.6 : 0.4}
        />
      </mesh>
    </group>
  );
}

export function L298NModuleMesh({ motors }: { motors?: MotorCommand }) {
  const mA = motors?.left ?? 0;
  const mB = motors?.right ?? 0;
  return (
    <group>
      <RoundedBox args={[0.048, 0.0035, 0.048]} radius={0.001} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#dc2626" roughness={0.35} />
      </RoundedBox>
      {/* Aluminum heatsink */}
      <mesh position={[0, 0.014, 0.004]} castShadow>
        <boxGeometry args={[0.022, 0.016, 0.015]} />
        <meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.3} />
      </mesh>
      {/* Side motor terminal blocks */}
      {[-0.019, 0.019].map((tx, idx) => (
        <mesh key={idx} position={[tx, 0.0095, 0.004]} castShadow>
          <boxGeometry args={[0.008, 0.008, 0.014]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.4} />
        </mesh>
      ))}
      {/* Channel A/B active LEDs */}
      <mesh position={[-0.010, 0.0065, -0.014]}>
        <sphereGeometry args={[0.0018, 10, 10]} />
        <meshStandardMaterial
          color={Math.abs(mA) > 0.05 ? (mA > 0 ? '#22c55e' : '#f59e0b') : '#334155'}
          emissive={Math.abs(mA) > 0.05 ? (mA > 0 ? '#22c55e' : '#f59e0b') : '#000000'}
          emissiveIntensity={1.8}
        />
      </mesh>
      <mesh position={[0.010, 0.0065, -0.014]}>
        <sphereGeometry args={[0.0018, 10, 10]} />
        <meshStandardMaterial
          color={Math.abs(mB) > 0.05 ? (mB > 0 ? '#22c55e' : '#f59e0b') : '#334155'}
          emissive={Math.abs(mB) > 0.05 ? (mB > 0 ? '#22c55e' : '#f59e0b') : '#000000'}
          emissiveIntensity={1.8}
        />
      </mesh>
    </group>
  );
}
