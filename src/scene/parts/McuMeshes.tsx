import { RoundedBox } from '@react-three/drei';
import type { McuPinDrive } from '../../sim/circuitSolver';
import { getEsp32ShieldTexture, getEsp32SilkTexture, getPicoSilkTexture, getUnoSilkTexture } from './pcbTextures';

export function ArduinoUnoMesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const unoTex = getUnoSilkTexture();
  const d13On = Boolean(mcuDrive?.D13?.high);

  return (
    <group>
      {/* Chamfered PCB base + silkscreen top surface */}
      <RoundedBox args={[0.085, 0.0036, 0.056]} radius={0.0012} smoothness={4} position={[0, 0.0045, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#006f8c" roughness={0.32} metalness={0.08} />
      </RoundedBox>
      <mesh position={[0, 0.0064, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.083, 0.054]} />
        <meshStandardMaterial map={unoTex} roughness={0.35} metalness={0.05} />
      </mesh>

      {/* Corner mounting holes */}
      {[
        [-0.038, -0.023],
        [0.038, -0.023],
        [-0.038, 0.023],
        [0.038, 0.023],
      ].map(([hx, hz], idx) => (
        <mesh key={idx} position={[hx, 0.0066, hz]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.001, 0.0018, 12]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* Brushed aluminum USB-B connector + inner recess */}
      <RoundedBox args={[0.017, 0.011, 0.014]} radius={0.001} smoothness={3} position={[-0.038, 0.0115, -0.008]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
      </RoundedBox>
      <mesh position={[-0.0462, 0.0115, -0.008]}>
        <boxGeometry args={[0.0015, 0.007, 0.009]} />
        <meshStandardMaterial color="#0f172a" roughness={0.8} />
      </mesh>

      {/* DC Barrel Jack */}
      <RoundedBox args={[0.016, 0.010, 0.010]} radius={0.001} smoothness={2} position={[-0.038, 0.0108, 0.016]} castShadow>
        <meshStandardMaterial color="#111827" roughness={0.45} />
      </RoundedBox>
      <mesh position={[-0.0458, 0.0108, 0.016]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.0032, 0.0032, 0.002, 14]} />
        <meshStandardMaterial color="#020617" />
      </mesh>

      {/* 16 MHz Metal Crystal Oscillator */}
      <RoundedBox args={[0.010, 0.0035, 0.0045]} radius={0.0014} smoothness={4} position={[-0.014, 0.008, -0.004]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.15} />
      </RoundedBox>

      {/* Reset tactile button */}
      <mesh position={[-0.037, 0.0082, -0.019]} castShadow>
        <boxGeometry args={[0.0055, 0.0035, 0.0055]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[-0.037, 0.0102, -0.019]}>
        <cylinderGeometry args={[0.0015, 0.0015, 0.0018, 10]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </mesh>

      {/* ATmega328P DIP-28 IC with socket */}
      <mesh position={[0.010, 0.0078, 0.003]} castShadow>
        <boxGeometry args={[0.036, 0.0024, 0.0105]} />
        <meshStandardMaterial color="#1e293b" roughness={0.55} />
      </mesh>
      <RoundedBox args={[0.034, 0.0035, 0.0082]} radius={0.0005} smoothness={2} position={[0.010, 0.0102, 0.003]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </RoundedBox>

      {/* ICSP 2x3 Header pins */}
      {[0, 1, 2].map((col) =>
        [0, 1].map((row) => (
          <mesh key={`${col}-${row}`} position={[0.036 + row * 0.003, 0.0095, -0.004 + col * 0.003]}>
            <cylinderGeometry args={[0.0006, 0.0006, 0.006, 6]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.9} roughness={0.2} />
          </mesh>
        )),
      )}

      {/* Female Pin Header Strips */}
      <mesh position={[-0.001, 0.0096, -0.024]} castShadow>
        <boxGeometry args={[0.078, 0.006, 0.0042]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>
      <mesh position={[0.003, 0.0096, 0.024]} castShadow>
        <boxGeometry args={[0.066, 0.006, 0.0042]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>

      {/* Power LED (Green ON) */}
      <mesh position={[0.031, 0.0074, 0.008]}>
        <boxGeometry args={[0.0024, 0.0012, 0.0016]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.6} />
      </mesh>

      {/* Built-in L LED (D13) */}
      <mesh position={[-0.015, 0.0074, -0.013]}>
        <boxGeometry args={[0.0026, 0.0012, 0.0018]} />
        <meshStandardMaterial
          color={d13On ? '#fbbf24' : '#78350f'}
          emissive={d13On ? '#f59e0b' : '#000000'}
          emissiveIntensity={d13On ? 2.8 : 0}
        />
      </mesh>
    </group>
  );
}

export function RpiPicoMesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const picoTex = getPicoSilkTexture();
  const gp25On = Boolean(mcuDrive?.GP25?.high);

  return (
    <group>
      <RoundedBox args={[0.078, 0.0028, 0.028]} radius={0.0008} smoothness={3} position={[0, 0.004, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#0f6a3b" roughness={0.34} metalness={0.08} />
      </RoundedBox>
      <mesh position={[0, 0.0056, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.076, 0.026]} />
        <meshStandardMaterial map={picoTex} roughness={0.38} />
      </mesh>

      {/* Micro-USB port */}
      <RoundedBox args={[0.010, 0.0042, 0.0095]} radius={0.0008} smoothness={3} position={[-0.036, 0.0072, 0]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
      </RoundedBox>

      {/* RP2040 QFN chip */}
      <mesh position={[0.001, 0.0066, 0]} castShadow>
        <boxGeometry args={[0.011, 0.0022, 0.011]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} />
      </mesh>

      {/* BOOTSEL tactile dome */}
      <mesh position={[-0.019, 0.0066, 0.002]} castShadow>
        <boxGeometry args={[0.0065, 0.0022, 0.005]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[-0.019, 0.0080, 0.002]}>
        <cylinderGeometry args={[0.0018, 0.0018, 0.0012, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>

      {/* Header strips */}
      <mesh position={[0.002, 0.0068, -0.011]}>
        <boxGeometry args={[0.068, 0.0026, 0.0028]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={[0.002, 0.0068, 0.011]}>
        <boxGeometry args={[0.068, 0.0026, 0.0028]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>

      {/* Onboard GP25 SMD LED */}
      <mesh position={[-0.025, 0.0066, -0.0065]}>
        <boxGeometry args={[0.0024, 0.0012, 0.0016]} />
        <meshStandardMaterial
          color={gp25On ? '#4ade80' : '#14532d'}
          emissive={gp25On ? '#22c55e' : '#000000'}
          emissiveIntensity={gp25On ? 2.8 : 0}
        />
      </mesh>
    </group>
  );
}

export function Esp32DevkitMesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const espTex = getEsp32SilkTexture();
  const shieldTex = getEsp32ShieldTexture();
  const g2On = Boolean(mcuDrive?.G2?.high);

  return (
    <group>
      <RoundedBox args={[0.078, 0.0032, 0.032]} radius={0.0008} smoothness={3} position={[0, 0.004, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#111827" roughness={0.38} metalness={0.1} />
      </RoundedBox>
      <mesh position={[0, 0.0058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.076, 0.030]} />
        <meshStandardMaterial map={espTex} roughness={0.4} />
      </mesh>

      {/* ESP-WROOM-32 Brushed Metallic RF Shield */}
      <RoundedBox args={[0.024, 0.0048, 0.020]} radius={0.0007} smoothness={3} position={[0.019, 0.008, 0]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </RoundedBox>
      <mesh position={[0.019, 0.0105, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.022, 0.018]} />
        <meshStandardMaterial map={shieldTex} metalness={0.75} roughness={0.28} />
      </mesh>

      {/* PCB Meander Wi-Fi Antenna end */}
      <mesh position={[0.0345, 0.006, 0]}>
        <boxGeometry args={[0.007, 0.001, 0.018]} />
        <meshStandardMaterial color="#d97706" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* CP2102 USB-UART & AMS1117 regulator */}
      <mesh position={[-0.018, 0.0066, 0]} castShadow>
        <boxGeometry args={[0.0065, 0.0018, 0.0065]} />
        <meshStandardMaterial color="#020617" roughness={0.45} />
      </mesh>
      <mesh position={[-0.006, 0.0068, 0.004]} castShadow>
        <boxGeometry args={[0.007, 0.0022, 0.005]} />
        <meshStandardMaterial color="#1e293b" roughness={0.5} />
      </mesh>

      {/* Micro-USB port */}
      <RoundedBox args={[0.010, 0.0042, 0.0095]} radius={0.0008} smoothness={3} position={[-0.036, 0.0072, 0]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
      </RoundedBox>

      {/* EN & BOOT buttons */}
      <mesh position={[-0.028, 0.007, -0.007]}>
        <boxGeometry args={[0.0045, 0.0025, 0.0035]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.6} />
      </mesh>
      <mesh position={[-0.028, 0.007, 0.007]}>
        <boxGeometry args={[0.0045, 0.0025, 0.0035]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.6} />
      </mesh>

      {/* Power LED (Red) + Onboard G2 LED (Blue) */}
      <mesh position={[-0.022, 0.0065, -0.007]}>
        <boxGeometry args={[0.0022, 0.001, 0.0016]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.3} />
      </mesh>
      <mesh position={[-0.022, 0.0065, 0.007]}>
        <boxGeometry args={[0.0024, 0.0012, 0.0018]} />
        <meshStandardMaterial
          color={g2On ? '#38bdf8' : '#0c4a6e'}
          emissive={g2On ? '#0ea5e9' : '#000000'}
          emissiveIntensity={g2On ? 2.8 : 0}
        />
      </mesh>
    </group>
  );
}
