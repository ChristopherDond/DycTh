import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { Lcd1602State } from '../../sim/i2c/lcd1602';
import type { SimBridge } from '../../sim/simBridge';

export function StepperNema17Mesh({ angleDeg = 0 }: { angleDeg?: number }) {
  const rad = (angleDeg * Math.PI) / 180;
  return (
    <group>
      {/* Black laminated stator core + silver end bells */}
      <RoundedBox args={[0.042, 0.024, 0.042]} radius={0.002} smoothness={2} position={[0, 0.015, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.3} />
      </RoundedBox>
      <RoundedBox args={[0.042, 0.006, 0.042]} radius={0.002} smoothness={2} position={[0, 0.030, 0]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
      </RoundedBox>
      <mesh position={[0, 0.034, 0]}>
        <cylinderGeometry args={[0.011, 0.011, 0.0025, 20]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
      </mesh>
      {/* Rotating shaft + high-contrast pointer bar */}
      <group position={[0, 0.036, 0]} rotation={[0, -rad, 0]}>
        <mesh position={[0, 0.006, 0]} castShadow>
          <cylinderGeometry args={[0.0028, 0.0028, 0.014, 14]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.95} roughness={0.15} />
        </mesh>
        <mesh position={[0.005, 0.011, 0]}>
          <boxGeometry args={[0.010, 0.0022, 0.0028]} />
          <meshStandardMaterial color="#f97316" roughness={0.35} />
        </mesh>
      </group>
    </group>
  );
}

export function A4988Mesh() {
  return (
    <group>
      <RoundedBox args={[0.022, 0.0026, 0.020]} radius={0.0006} smoothness={2} position={[0, 0.0038, 0]} castShadow>
        <meshStandardMaterial color="#dc2626" roughness={0.36} />
      </RoundedBox>
      {/* Finned aluminum heatsink */}
      <mesh position={[0, 0.0085, 0]} castShadow>
        <boxGeometry args={[0.009, 0.007, 0.009]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.2} />
      </mesh>
      {/* Current-limit silver trimpot */}
      <mesh position={[0, 0.0062, -0.0068]}>
        <cylinderGeometry args={[0.0018, 0.0018, 0.0018, 12]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
      </mesh>
    </group>
  );
}

export function Dht22Mesh() {
  return (
    <group>
      <RoundedBox args={[0.020, 0.024, 0.010]} radius={0.0012} smoothness={3} position={[0, 0.014, 0]} castShadow>
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </RoundedBox>
      {/* Perforated humidity vent grid */}
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => (
          <mesh key={`${r}-${c}`} position={[-0.0045 + c * 0.0045, 0.009 + r * 0.0045, 0.0052]}>
            <boxGeometry args={[0.0026, 0.0026, 0.0006]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
        )),
      )}
    </group>
  );
}

function paintLcdCanvas(
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  state?: Lcd1602State,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const lit = state ? state.backlight : true;
  ctx.fillStyle = lit ? '#84cc16' : '#365314';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle 16x2 character cell grid
  ctx.fillStyle = lit ? 'rgba(20, 83, 45, 0.14)' : 'rgba(2, 6, 23, 0.2)';
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 16; col++) {
      ctx.fillRect(8 + col * 15, 10 + row * 32, 12, 24);
    }
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px monospace';
  ctx.textBaseline = 'top';
  const line0 = state?.lines[0] ?? 'LCD 16x2 I2C    ';
  const line1 = state?.lines[1] ?? 'Addr 0x27 Ready ';
  for (let i = 0; i < 16; i++) {
    ctx.fillText(line0[i] ?? ' ', 9 + i * 15, 12);
    ctx.fillText(line1[i] ?? ' ', 9 + i * 15, 44);
  }
  tex.needsUpdate = true;
}

export function useLcd1602Texture(
  state?: Lcd1602State,
  bridge?: SimBridge,
  deviceId?: string,
): THREE.CanvasTexture {
  const { canvas, tex } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 80;
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return { canvas: c, tex: t };
  }, []);

  const lastPaintedRef = useRef<Lcd1602State | undefined | null>(null);

  useEffect(() => {
    if (lastPaintedRef.current === state) return;
    lastPaintedRef.current = state;
    paintLcdCanvas(canvas, tex, state);
  }, [state, canvas, tex]);

  useFrame(() => {
    if (!bridge || !deviceId) return;
    const liveState = bridge.latestSnapshot.lcdDisplays[deviceId];
    if (liveState === lastPaintedRef.current) return;
    lastPaintedRef.current = liveState;
    paintLcdCanvas(canvas, tex, liveState);
  });

  return tex;
}

export function Lcd1602Mesh({
  state,
  bridge,
  deviceId,
}: {
  state?: Lcd1602State;
  bridge?: SimBridge;
  deviceId?: string;
}) {
  const tex = useLcd1602Texture(state, bridge, deviceId);

  return (
    <group>
      {/* Green LCD PCB */}
      <RoundedBox args={[0.080, 0.003, 0.036]} radius={0.0008} smoothness={2} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#15803d" roughness={0.38} />
      </RoundedBox>
      {/* Black metal bezel */}
      <RoundedBox args={[0.072, 0.007, 0.025]} radius={0.0008} smoothness={2} position={[0.002, 0.009, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.35} />
      </RoundedBox>
      {/* Live 16x2 LCD glass */}
      <mesh position={[0.002, 0.0127, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.064, 0.019]} />
        <meshBasicMaterial map={tex} />
      </mesh>
    </group>
  );
}

const KEYPAD_GRID = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

export function Keypad4x4Mesh({
  pressedKey,
  onKeyPress,
}: {
  pressedKey?: string | null;
  onKeyPress?: (key: string | null) => void;
}) {
  return (
    <group>
      <RoundedBox args={[0.068, 0.004, 0.072]} radius={0.0015} smoothness={3} position={[0, 0.004, 0]} castShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </RoundedBox>
      {KEYPAD_GRID.map((row, r) =>
        row.map((keyLabel, c) => {
          const isDown = pressedKey === keyLabel;
          const isAccent = c === 3 || keyLabel === '*' || keyLabel === '#';
          const x = -0.021 + c * 0.014;
          const z = -0.021 + r * 0.014;
          return (
            <mesh
              key={keyLabel}
              position={[x, isDown ? 0.0062 : 0.0074, z]}
              onPointerDown={(e) => {
                e.stopPropagation();
                onKeyPress?.(keyLabel);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onKeyPress?.(null);
              }}
              onPointerLeave={() => {
                if (isDown) onKeyPress?.(null);
              }}
              castShadow
            >
              <boxGeometry args={[0.0115, 0.0024, 0.0115]} />
              <meshStandardMaterial
                color={isDown ? '#38bdf8' : isAccent ? '#dc2626' : '#2563eb'}
                emissive={isDown ? '#38bdf8' : '#000000'}
                emissiveIntensity={isDown ? 0.9 : 0}
                roughness={0.35}
              />
            </mesh>
          );
        }),
      )}
    </group>
  );
}

export function RobotArm3DofMesh({
  baseDeg = 90,
  shoulderDeg = 90,
  elbowDeg = 90,
  gripDeg = 90,
}: {
  baseDeg?: number;
  shoulderDeg?: number;
  elbowDeg?: number;
  gripDeg?: number;
}) {
  const baseRad = ((baseDeg - 90) * Math.PI) / 180;
  const shoulderRad = ((shoulderDeg - 90) * Math.PI) / 180;
  const elbowRad = ((elbowDeg - 90) * Math.PI) / 180;
  const gripSpread = 0.005 + (gripDeg / 180) * 0.012;

  return (
    <group>
      {/* Heavy pedestal base */}
      <mesh position={[0, 0.007, 0]} castShadow>
        <cylinderGeometry args={[0.024, 0.028, 0.014, 20]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.3} />
      </mesh>
      {/* Base turret */}
      <group position={[0, 0.015, 0]} rotation={[0, baseRad, 0]}>
        <mesh position={[0, 0.007, 0]} castShadow>
          <cylinderGeometry args={[0.016, 0.018, 0.014, 18]} />
          <meshStandardMaterial color="#0284c7" roughness={0.35} />
        </mesh>
        {/* Shoulder joint + upper arm */}
        <group position={[0, 0.014, 0]} rotation={[shoulderRad, 0, 0]}>
          <mesh position={[0, 0.024, 0]} castShadow>
            <boxGeometry args={[0.010, 0.048, 0.010]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.35} />
          </mesh>
          {/* Elbow joint + forearm */}
          <group position={[0, 0.048, 0]} rotation={[elbowRad, 0, 0]}>
            <mesh position={[0, 0.020, 0]} castShadow>
              <boxGeometry args={[0.0085, 0.040, 0.0085]} />
              <meshStandardMaterial color="#38bdf8" roughness={0.35} />
            </mesh>
            {/* Parallel gripper */}
            <group position={[0, 0.041, 0]}>
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.028, 0.005, 0.009]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
              <mesh position={[-gripSpread, 0.012, 0]} castShadow>
                <boxGeometry args={[0.0035, 0.020, 0.006]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.25} />
              </mesh>
              <mesh position={[gripSpread, 0.012, 0]} castShadow>
                <boxGeometry args={[0.0035, 0.020, 0.006]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.25} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
