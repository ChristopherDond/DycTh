import { RoundedBox } from '@react-three/drei';
import type { McuPinDrive } from '../../sim/circuitSolver';
import {
  getEsp32S3ShieldTexture,
  getEsp32S3SilkTexture,
  getEsp32ShieldTexture,
  getEsp32SilkTexture,
  getMegaSilkTexture,
  getNanoSilkTexture,
  getPicoSilkTexture,
  getPicoWSilkTexture,
  getRpiSbcSilkTexture,
  getUnoSilkTexture,
} from './pcbTextures';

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

export function ArduinoNanoMesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const nanoTex = getNanoSilkTexture();
  const d13On = Boolean(mcuDrive?.D13?.high);
  return (
    <group>
      <RoundedBox args={[0.075, 0.0028, 0.022]} radius={0.0008} smoothness={3} position={[0, 0.004, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#006f8c" roughness={0.32} metalness={0.08} />
      </RoundedBox>
      <mesh position={[0, 0.0055, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.073, 0.0205]} />
        <meshStandardMaterial map={nanoTex} roughness={0.36} />
      </mesh>
      {/* Mini-USB metallic connector + recessed port opening */}
      <RoundedBox args={[0.011, 0.005, 0.0095]} radius={0.0008} smoothness={3} position={[-0.034, 0.0078, 0]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.16} />
      </RoundedBox>
      <mesh position={[-0.0394, 0.0078, 0]}>
        <boxGeometry args={[0.001, 0.0028, 0.0068]} />
        <meshStandardMaterial color="#020617" roughness={0.8} />
      </mesh>
      {/* ATmega328P TQFP-32 rotated 45 deg */}
      <mesh position={[0.002, 0.0064, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <boxGeometry args={[0.009, 0.002, 0.009]} />
        <meshStandardMaterial color="#0f172a" roughness={0.42} />
      </mesh>
      {/* Reset button */}
      <mesh position={[0.016, 0.0066, 0]}>
        <boxGeometry args={[0.0045, 0.0022, 0.0045]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.65} />
      </mesh>
      <mesh position={[0.016, 0.008, 0]}>
        <cylinderGeometry args={[0.0014, 0.0014, 0.0014, 10]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      {/* Dual breadboard pin headers */}
      <mesh position={[0, 0.0066, -0.0086]}>
        <boxGeometry args={[0.068, 0.0024, 0.0026]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={[0, 0.0066, 0.0094]}>
        <boxGeometry args={[0.068, 0.0024, 0.0026]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      {/* PWR & D13 LEDs */}
      <mesh position={[-0.016, 0.0062, -0.003]}>
        <boxGeometry args={[0.0022, 0.001, 0.0016]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.5} />
      </mesh>
      <mesh position={[-0.016, 0.0062, 0.003]}>
        <boxGeometry args={[0.0024, 0.0012, 0.0016]} />
        <meshStandardMaterial
          color={d13On ? '#fbbf24' : '#78350f'}
          emissive={d13On ? '#f59e0b' : '#000000'}
          emissiveIntensity={d13On ? 2.8 : 0}
        />
      </mesh>
    </group>
  );
}

export function ArduinoMegaMesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const megaTex = getMegaSilkTexture();
  const d13On = Boolean(mcuDrive?.D13?.high);
  return (
    <group>
      <RoundedBox args={[0.108, 0.0036, 0.056]} radius={0.0012} smoothness={4} position={[0, 0.0045, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#005f7a" roughness={0.32} metalness={0.08} />
      </RoundedBox>
      <mesh position={[0, 0.0064, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.106, 0.054]} />
        <meshStandardMaterial map={megaTex} roughness={0.35} />
      </mesh>
      {/* USB-B + recessed cavity & DC Barrel Jack */}
      <RoundedBox args={[0.017, 0.011, 0.014]} radius={0.001} smoothness={3} position={[-0.048, 0.0115, -0.008]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.16} />
      </RoundedBox>
      <mesh position={[-0.0564, 0.0115, -0.008]}>
        <boxGeometry args={[0.0012, 0.007, 0.009]} />
        <meshStandardMaterial color="#020617" roughness={0.8} />
      </mesh>
      <RoundedBox args={[0.016, 0.010, 0.010]} radius={0.001} smoothness={2} position={[-0.048, 0.0108, 0.016]} castShadow>
        <meshStandardMaterial color="#111827" roughness={0.45} />
      </RoundedBox>
      <mesh position={[-0.0558, 0.0108, 0.016]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.0032, 0.0032, 0.0016, 14]} />
        <meshStandardMaterial color="#020617" />
      </mesh>
      {/* ATmega2560 TQFP-100 Square IC */}
      <RoundedBox args={[0.018, 0.003, 0.018]} radius={0.0006} smoothness={2} position={[0.006, 0.008, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.42} />
      </RoundedBox>
      {/* Top, Bottom, and Right Extended Pin Header Strips */}
      <mesh position={[-0.004, 0.0096, -0.024]} castShadow>
        <boxGeometry args={[0.092, 0.006, 0.0042]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>
      <mesh position={[-0.004, 0.0096, 0.024]} castShadow>
        <boxGeometry args={[0.092, 0.006, 0.0042]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>
      <mesh position={[0.0462, 0.0096, 0]} castShadow>
        <boxGeometry args={[0.009, 0.006, 0.044]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>
      {/* Power & L LED */}
      <mesh position={[-0.020, 0.0074, 0.010]}>
        <boxGeometry args={[0.0024, 0.0012, 0.0016]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.6} />
      </mesh>
      <mesh position={[-0.020, 0.0074, -0.012]}>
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

export function RpiPicoWMesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const picoWTex = getPicoWSilkTexture();
  return (
    <group>
      <RpiPicoMesh mcuDrive={mcuDrive} />
      <mesh position={[0, 0.00565, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.076, 0.026]} />
        <meshStandardMaterial map={picoWTex} roughness={0.38} />
      </mesh>
      {/* CYW43439 Wireless RF Shield + Triangular PCB Antenna */}
      <RoundedBox args={[0.015, 0.0032, 0.013]} radius={0.0005} smoothness={2} position={[0.019, 0.0072, 0]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      <mesh position={[0.032, 0.0058, 0]}>
        <boxGeometry args={[0.008, 0.0008, 0.014]} />
        <meshStandardMaterial color="#d97706" metalness={0.85} roughness={0.25} />
      </mesh>
    </group>
  );
}

export function Esp32S3Mesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const s3Tex = getEsp32S3SilkTexture();
  const s3ShieldTex = getEsp32S3ShieldTexture();
  const rgbOn = Boolean(mcuDrive?.G48?.high || mcuDrive?.G2?.high);
  return (
    <group>
      <RoundedBox args={[0.082, 0.0032, 0.032]} radius={0.0008} smoothness={3} position={[0, 0.004, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.36} metalness={0.12} />
      </RoundedBox>
      <mesh position={[0, 0.0058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.080, 0.030]} />
        <meshStandardMaterial map={s3Tex} roughness={0.38} />
      </mesh>
      {/* ESP32-S3-WROOM-1 RF Shield + metallic label */}
      <RoundedBox args={[0.026, 0.0048, 0.020]} radius={0.0007} smoothness={3} position={[0.018, 0.008, 0]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      <mesh position={[0.018, 0.0105, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.024, 0.018]} />
        <meshStandardMaterial map={s3ShieldTex} metalness={0.75} roughness={0.26} />
      </mesh>
      {/* PCB Antenna */}
      <mesh position={[0.036, 0.006, 0]}>
        <boxGeometry args={[0.007, 0.001, 0.018]} />
        <meshStandardMaterial color="#d97706" metalness={0.85} roughness={0.25} />
      </mesh>
      {/* Dual USB-C ports (UART + Native USB) with dark slots */}
      <RoundedBox args={[0.009, 0.0038, 0.0085]} radius={0.0008} smoothness={3} position={[-0.038, 0.007, -0.0065]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.16} />
      </RoundedBox>
      <mesh position={[-0.0424, 0.007, -0.0065]}>
        <boxGeometry args={[0.0008, 0.0016, 0.0062]} />
        <meshStandardMaterial color="#020617" />
      </mesh>
      <RoundedBox args={[0.009, 0.0038, 0.0085]} radius={0.0008} smoothness={3} position={[-0.038, 0.007, 0.0065]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.16} />
      </RoundedBox>
      <mesh position={[-0.0424, 0.007, 0.0065]}>
        <boxGeometry args={[0.0008, 0.0016, 0.0062]} />
        <meshStandardMaterial color="#020617" />
      </mesh>
      {/* Header rails */}
      <mesh position={[0, 0.0068, -0.013]}>
        <boxGeometry args={[0.072, 0.0026, 0.0028]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      <mesh position={[0, 0.0068, 0.013]}>
        <boxGeometry args={[0.072, 0.0026, 0.0028]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      {/* Onboard RGB LED (G48) */}
      <mesh position={[-0.016, 0.0066, 0]}>
        <boxGeometry args={[0.0032, 0.0014, 0.0032]} />
        <meshStandardMaterial
          color={rgbOn ? '#c084fc' : '#312e81'}
          emissive={rgbOn ? '#a855f7' : '#000000'}
          emissiveIntensity={rgbOn ? 2.8 : 0}
        />
      </mesh>
    </group>
  );
}

export function RpiSbcMesh({ mcuDrive }: { mcuDrive?: Record<string, McuPinDrive> }) {
  const rpiTex = getRpiSbcSilkTexture();
  const actOn = Boolean(mcuDrive?.GPIO17?.high || mcuDrive?.GPIO18?.high);
  return (
    <group>
      {/* Raspberry Pi Green PCB + Silkscreen */}
      <RoundedBox args={[0.095, 0.0036, 0.062]} radius={0.0025} smoothness={4} position={[0, 0.0045, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#15803d" roughness={0.34} metalness={0.08} />
      </RoundedBox>
      <mesh position={[0, 0.0064, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.092, 0.059]} />
        <meshStandardMaterial map={rpiTex} roughness={0.36} />
      </mesh>
      {/* 40-pin Dual Row GPIO Header with gold pin tips */}
      <mesh position={[-0.005, 0.0088, -0.0228]} castShadow>
        <boxGeometry args={[0.066, 0.0048, 0.0066]} />
        <meshStandardMaterial color="#0f172a" roughness={0.55} />
      </mesh>
      <mesh position={[-0.005, 0.0114, -0.0245]}>
        <boxGeometry args={[0.062, 0.001, 0.0012]} />
        <meshStandardMaterial color="#fbbf24" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[-0.005, 0.0114, -0.021]}>
        <boxGeometry args={[0.062, 0.001, 0.0012]} />
        <meshStandardMaterial color="#fbbf24" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* Broadcom Metallic SoC + RAM */}
      <RoundedBox args={[0.017, 0.0032, 0.017]} radius={0.0006} smoothness={2} position={[-0.012, 0.008, 0.002]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </RoundedBox>
      <mesh position={[0.006, 0.0074, 0.002]} castShadow>
        <boxGeometry args={[0.012, 0.0022, 0.015]} />
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </mesh>
      {/* Wi-Fi/BT RF Shield */}
      <RoundedBox args={[0.014, 0.003, 0.012]} radius={0.0005} smoothness={2} position={[-0.034, 0.0078, -0.004]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      {/* Ethernet + Dual USB-A Metal Stacks on right edge */}
      <RoundedBox args={[0.018, 0.014, 0.016]} radius={0.0008} smoothness={2} position={[0.041, 0.013, -0.016]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </RoundedBox>
      <RoundedBox args={[0.017, 0.015, 0.014]} radius={0.0008} smoothness={2} position={[0.041, 0.0135, 0.003]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      <RoundedBox args={[0.017, 0.015, 0.014]} radius={0.0008} smoothness={2} position={[0.041, 0.0135, 0.020]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      {/* USB-C power & micro-HDMI along bottom edge */}
      <RoundedBox args={[0.010, 0.0045, 0.009]} radius={0.0006} smoothness={2} position={[-0.034, 0.0085, 0.027]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.18} />
      </RoundedBox>
      <RoundedBox args={[0.008, 0.004, 0.008]} radius={0.0005} smoothness={2} position={[-0.016, 0.0082, 0.027]} castShadow>
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      {/* PWR (Red) + ACT (Green) LEDs */}
      <mesh position={[-0.042, 0.007, 0.014]}>
        <boxGeometry args={[0.0024, 0.0012, 0.0018]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.6} />
      </mesh>
      <mesh position={[-0.042, 0.007, 0.018]}>
        <boxGeometry args={[0.0024, 0.0012, 0.0018]} />
        <meshStandardMaterial
          color={actOn ? '#4ade80' : '#14532d'}
          emissive={actOn ? '#22c55e' : '#000000'}
          emissiveIntensity={actOn ? 2.6 : 0}
        />
      </mesh>
    </group>
  );
}
