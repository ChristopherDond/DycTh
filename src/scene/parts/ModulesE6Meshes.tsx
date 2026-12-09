import { RoundedBox } from '@react-three/drei';

export function MicroSdMesh() {
  return (
    <group>
      {/* Blue SPI MicroSD breakout PCB */}
      <RoundedBox args={[0.030, 0.0026, 0.024]} radius={0.0008} smoothness={3} position={[0, 0.0038, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#1d4ed8" roughness={0.35} metalness={0.08} />
      </RoundedBox>
      {/* Brushed metal MicroSD card cage */}
      <RoundedBox args={[0.016, 0.0028, 0.015]} radius={0.0004} smoothness={2} position={[0, 0.0065, -0.003]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
      </RoundedBox>
      {/* Inserted MicroSD card lip */}
      <mesh position={[0, 0.0062, -0.011]}>
        <boxGeometry args={[0.011, 0.0012, 0.003]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} />
      </mesh>
      {/* 3.3V Level Shifter IC */}
      <mesh position={[0.009, 0.0056, 0.004]}>
        <boxGeometry args={[0.005, 0.0014, 0.005]} />
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </mesh>
    </group>
  );
}

export function Nrf24Mesh() {
  return (
    <group>
      {/* Matte black nRF24L01+ RF board */}
      <RoundedBox args={[0.034, 0.0024, 0.020]} radius={0.0006} smoothness={3} position={[0, 0.0038, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.1} />
      </RoundedBox>
      {/* Nordic nRF24L01 QFN transceiver IC */}
      <mesh position={[-0.002, 0.0058, 0]} castShadow>
        <boxGeometry args={[0.0065, 0.0016, 0.0065]} />
        <meshStandardMaterial color="#1e293b" roughness={0.35} />
      </mesh>
      {/* 16 MHz SMD Crystal */}
      <mesh position={[-0.010, 0.006, -0.003]}>
        <boxGeometry args={[0.005, 0.002, 0.003]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* Gold PCB 2.4GHz Meander Antenna */}
      <mesh position={[0.011, 0.0052, 0]}>
        <boxGeometry args={[0.009, 0.0006, 0.015]} />
        <meshStandardMaterial color="#f59e0b" metalness={0.85} roughness={0.25} />
      </mesh>
    </group>
  );
}

export function BatteryLipoMesh({ voltage = 7.4 }: { voltage?: number }) {
  const is3s = voltage >= 10;
  return (
    <group>
      {/* Foil pouch cell body */}
      <RoundedBox args={[0.062, 0.014, 0.034]} radius={0.0025} smoothness={4} position={[0, 0.008, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={is3s ? '#1d4ed8' : '#334155'} roughness={0.28} metalness={0.45} />
      </RoundedBox>
      {/* High-visibility yellow LiPo warning band */}
      <mesh position={[0, 0.0152, 0]}>
        <boxGeometry args={[0.044, 0.0005, 0.012]} />
        <meshStandardMaterial color="#eab308" roughness={0.4} />
      </mesh>
      {/* JST Red (+) / Black (-) terminals */}
      <mesh position={[-0.012, 0.009, 0.016]}>
        <boxGeometry args={[0.005, 0.004, 0.004]} />
        <meshStandardMaterial color="#dc2626" roughness={0.4} />
      </mesh>
      <mesh position={[0.012, 0.009, 0.016]}>
        <boxGeometry args={[0.005, 0.004, 0.004]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} />
      </mesh>
    </group>
  );
}

export function Regulator7805Mesh() {
  return (
    <group>
      {/* TO-220 brushed aluminum heatsink tab */}
      <mesh position={[0, 0.015, -0.003]} castShadow>
        <boxGeometry args={[0.014, 0.012, 0.002]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.18} />
      </mesh>
      {/* Mounting hole dark center */}
      <mesh position={[0, 0.018, -0.0018]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.002, 0.002, 0.001, 12]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      {/* Epoxy TO-220 black body */}
      <RoundedBox args={[0.014, 0.011, 0.006]} radius={0.0008} smoothness={2} position={[0, 0.010, 0.001]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </RoundedBox>
      {/* 3 Silver leads: IN, GND, OUT */}
      {[-0.006, 0, 0.006].map((lx, i) => (
        <mesh key={i} position={[lx, 0.0035, 0.004]}>
          <boxGeometry args={[0.0012, 0.007, 0.0012]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}
