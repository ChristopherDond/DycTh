import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMPONENT_CATALOG, type NeoPixelLayout, type PlacedComponent } from '../../catalog/components';
import { getNeoPixelLedCount } from '../../sim/digitalLogic';
import type { SimTelemetry } from '../../sim/simBridge';
import type { TftDisplayState } from '../../sim/spi/phaseBSpiDevices';

/** Multi-layout WS2812B NeoPixel overlay/mesh (single, ring_8/12/16, strip_8, matrix_4x4) with emissive Three.js glow. */
export function NeoPixelVariantMesh({
  layout = 'ring_8',
  colors = [],
}: {
  layout?: NeoPixelLayout;
  colors?: string[];
}) {
  const count = getNeoPixelLedCount(layout);
  const positions: Array<[number, number, number]> = useMemo(() => {
    if (layout === 'single') return [[0, 0.0042, 0]];
    if (layout === 'strip_8') {
      return Array.from({ length: 8 }, (_, i) => [-0.0175 + i * 0.005, 0.0042, 0]);
    }
    if (layout === 'matrix_4x4') {
      const out: Array<[number, number, number]> = [];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          out.push([-0.009 + c * 0.006, 0.0042, -0.009 + r * 0.006]);
        }
      }
      return out;
    }
    const r = layout === 'ring_16' ? 0.0145 : layout === 'ring_12' ? 0.0135 : 0.0115;
    return Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2;
      return [Math.cos(a) * r, 0.0042, Math.sin(a) * r];
    });
  }, [layout, count]);

  return (
    <group>
      {positions.map((pos, idx) => {
        const hex = colors[idx] ?? '#1e293b';
        const lit = hex.toLowerCase() !== '#000000' && hex.toLowerCase() !== '#1e293b';
        return (
          <mesh key={idx} position={pos}>
            <boxGeometry args={[0.0034, 0.0018, 0.0034]} />
            <meshStandardMaterial
              color={hex}
              emissive={lit ? hex : '#000000'}
              emissiveIntensity={lit ? 2.4 : 0}
              roughness={0.3}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/** Live RGB888 CanvasTexture overlay for ILI9341 color SPI TFT displays. */
export function TftLiveScreenOverlay({
  state,
  y = 0.0112,
}: {
  state?: TftDisplayState;
  y?: number;
}) {
  const tex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    return t;
  }, []);

  const canvas = tex.image as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (!state || !state.on) {
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 8px monospace';
      ctx.fillText('ILI9341', 12, 26);
    } else {
      const img = ctx.createImageData(state.width, state.height);
      for (let i = 0, j = 0; i < state.rgb.length; i += 3, j += 4) {
        img.data[j] = state.rgb[i];
        img.data[j + 1] = state.rgb[i + 1];
        img.data[j + 2] = state.rgb[i + 2];
        img.data[j + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }
    tex.needsUpdate = true;
  }

  return (
    <mesh position={[0, y, -0.002]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} userData={{ ignoreInspection: true }}>
      <planeGeometry args={[0.052, 0.032]} />
      <meshBasicMaterial map={tex} />
    </mesh>
  );
}

/** Procedural fallback PBR mesh for all 34 Phase B components. */
export function PhaseBPartMesh({
  component,
  telemetry,
}: {
  component: PlacedComponent;
  telemetry: SimTelemetry;
}) {
  const def = COMPONENT_CATALOG[component.type];
  const [w, h, d] = def.size;
  const shaftRef = useRef<THREE.Mesh>(null);
  const dcSpeed = telemetry.dcMotorSpeeds?.[component.id] ?? 0;

  useFrame((_, delta) => {
    if (shaftRef.current && Math.abs(dcSpeed) > 0.01) {
      shaftRef.current.rotation.y += dcSpeed * 12 * Math.min(delta, 0.1);
    }
  });

  if (component.type === 'dc_motor') {
    return (
      <group>
        <mesh position={[w * 0.19, h / 2, 0]} castShadow>
          <boxGeometry args={[w * 0.62, h, d * 0.82]} />
          <meshStandardMaterial color="#eab308" roughness={0.42} />
        </mesh>
        <mesh position={[-w * 0.31, h / 2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[d * 0.42, d * 0.42, w * 0.38, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.28} />
        </mesh>
        <mesh ref={shaftRef} position={[0.012, h / 2, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.003, 0.003, d, 12]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </mesh>
      </group>
    );
  }

  if (component.type === 'tft_ili9341') {
    return (
      <group>
        <mesh position={[0, h / 2, 0]} castShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#dc2626" roughness={0.45} />
        </mesh>
        <TftLiveScreenOverlay state={telemetry.tftDisplays?.[component.id]} y={h + 0.0003} />
      </group>
    );
  }

  const bodyColor =
    component.type === 'max7219_matrix' || component.type === 'seven_seg_1' || component.type === 'seven_seg_4'
      ? '#111827'
      : component.type === 'tm1637_display' || component.type === 'relay_2ch' || component.type === 'mq2_gas'
        ? '#1e3a8a'
        : component.type === 'lcd_20x4' || component.type === 'pir_sensor' || component.type === 'regulator_ams1117'
          ? '#15803d'
          : component.type === 'dht11'
            ? '#0284c7'
            : component.type === 'bme280'
              ? '#6d28d9'
              : component.type === 'rfid_mfrc522' || component.type === 'capacitor'
                ? '#1d4ed8'
                : component.type === 'dip_switch_8' || component.type === 'tb6612fng'
                  ? '#dc2626'
                  : '#1e293b';

  return (
    <group>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={bodyColor} roughness={0.48} metalness={0.12} />
      </mesh>
    </group>
  );
}
