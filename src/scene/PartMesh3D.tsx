import { useEffect, useMemo, useRef, useState } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { COMPONENT_CATALOG, PlacedComponent } from '../catalog/components';
import type { SimTelemetry } from '../sim/simBridge';

interface PartMesh3DProps {
  component: PlacedComponent;
  telemetry: SimTelemetry;
  selected: boolean;
  wiringActive: boolean;
  onSelect: (id: string) => void;
  onStartDrag: (id: string) => void;
  onPinClick: (componentId: string, pinId: string) => void;
  onButtonPress: (componentId: string, pressed: boolean) => void;
  onHoverPin: (text: string | null) => void;
}

function SmokePuff() {
  const gRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!gRef.current) return;
    const t = clock.getElapsedTime();
    gRef.current.children.forEach((child, idx) => {
      const phase = (t * 1.4 + idx * 0.35) % 1;
      child.position.y = 0.015 + phase * 0.055;
      child.position.x = Math.sin(t * 3 + idx) * 0.005 * phase;
      const s = 0.5 + phase * 1.3;
      child.scale.setScalar(s);
    });
  });

  return (
    <group ref={gRef}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 0.02 + i * 0.012, 0]}>
          <sphereGeometry args={[0.006, 8, 8]} />
          <meshStandardMaterial color="#94a3b8" transparent opacity={0.45} />
        </mesh>
      ))}
    </group>
  );
}

function BreadboardHoles({
  compId,
  onPinClick,
  onHoverPin,
}: {
  compId: string;
  onPinClick: (cid: string, pid: string) => void;
  onHoverPin: (text: string | null) => void;
}) {
  const pins = COMPONENT_CATALOG.breadboard.pins;
  const instRef = useRef<THREE.InstancedMesh>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const mesh = instRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    pins.forEach((p, idx) => {
      dummy.position.set(p.localPos[0], p.localPos[1] - 0.0005, p.localPos[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [pins]);

  return (
    <group>
      <instancedMesh
        ref={instRef}
        args={[undefined, undefined, pins.length]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && pins[e.instanceId]) {
            onPinClick(compId, pins[e.instanceId].id);
          }
        }}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && pins[e.instanceId]) {
            setHoveredIdx(e.instanceId);
            onHoverPin(`Protoboard: ${pins[e.instanceId].label}`);
          }
        }}
        onPointerOut={() => {
          setHoveredIdx(null);
          onHoverPin(null);
        }}
      >
        <boxGeometry args={[0.0022, 0.0014, 0.0022]} />
        <meshStandardMaterial color="#1e293b" />
      </instancedMesh>
      {hoveredIdx !== null && pins[hoveredIdx] && (
        <mesh position={pins[hoveredIdx].localPos}>
          <sphereGeometry args={[0.0022, 10, 10]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>
      )}
    </group>
  );
}

function resistorBandColors(ohm: number): [string, string, string] {
  const val = Math.max(10, Math.round(ohm));
  const str = String(val);
  const palette = ['#0f172a', '#78350f', '#dc2626', '#f97316', '#eab308', '#16a34a', '#2563eb', '#9333ea', '#64748b', '#f8fafc'];
  const d1 = Number(str[0]) || 1;
  const d2 = Number(str[1]) || 0;
  const mult = Math.max(0, Math.min(9, str.length - 2));
  return [palette[d1], palette[d2], palette[mult]];
}

export function PartMesh3D({
  component,
  telemetry,
  selected,
  wiringActive,
  onSelect,
  onStartDrag,
  onPinClick,
  onButtonPress,
  onHoverPin,
}: PartMesh3DProps) {
  const def = COMPONENT_CATALOG[component.type];
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);

  const hasFault = telemetry.faults.some((f) => f.componentId === component.id);
  const ledState = telemetry.ledStates[component.id];
  const servoAngle = telemetry.servoAngles[component.id] ?? 90;
  const buzzerFreq = telemetry.buzzerFreqs[component.id] ?? 0;
  const mcuDrive = telemetry.mcuOutputs[component.id];

  const handleBodyPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onSelect(component.id);
    if (!wiringActive && e.button === 0) {
      onStartDrag(component.id);
    }
  };

  const renderBody = () => {
    switch (component.type) {
      case 'arduino_uno': {
        const d13On = Boolean(mcuDrive?.D13?.high);
        return (
          <group>
            {/* Blue PCB */}
            <mesh position={[0, 0.005, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.085, 0.004, 0.056]} />
              <meshStandardMaterial color="#0284c7" roughness={0.35} />
            </mesh>
            {/* USB-B port */}
            <mesh position={[-0.038, 0.012, -0.008]} castShadow>
              <boxGeometry args={[0.018, 0.011, 0.014]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
            </mesh>
            {/* DC Barrel jack */}
            <mesh position={[-0.038, 0.011, 0.016]} castShadow>
              <boxGeometry args={[0.016, 0.010, 0.010]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
            {/* ATmega328P DIP */}
            <mesh position={[0.008, 0.009, 0.002]} castShadow>
              <boxGeometry args={[0.036, 0.005, 0.010]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
            {/* Pin headers */}
            <mesh position={[0.002, 0.0095, -0.024]}>
              <boxGeometry args={[0.074, 0.005, 0.004]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
            <mesh position={[0.002, 0.0095, 0.024]}>
              <boxGeometry args={[0.064, 0.005, 0.004]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
            {/* Power LED */}
            <mesh position={[0.032, 0.008, 0.006]}>
              <sphereGeometry args={[0.002, 8, 8]} />
              <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.2} />
            </mesh>
            {/* Built-in L LED (D13) */}
            <mesh position={[-0.015, 0.008, -0.014]}>
              <sphereGeometry args={[0.0022, 8, 8]} />
              <meshStandardMaterial
                color={d13On ? '#fbbf24' : '#78350f'}
                emissive={d13On ? '#f59e0b' : '#000000'}
                emissiveIntensity={d13On ? 2.0 : 0}
              />
            </mesh>
          </group>
        );
      }

      case 'rpi_pico': {
        const gp25On = Boolean(mcuDrive?.GP25?.high);
        return (
          <group>
            <mesh position={[0, 0.004, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.078, 0.003, 0.028]} />
              <meshStandardMaterial color="#15803d" roughness={0.4} />
            </mesh>
            {/* Micro-USB */}
            <mesh position={[-0.036, 0.007, 0]} castShadow>
              <boxGeometry args={[0.010, 0.004, 0.009]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
            </mesh>
            {/* RP2040 chip */}
            <mesh position={[0.002, 0.0065, 0]}>
              <boxGeometry args={[0.012, 0.0025, 0.012]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
            {/* BOOTSEL button */}
            <mesh position={[-0.018, 0.0068, 0]}>
              <boxGeometry args={[0.006, 0.003, 0.005]} />
              <meshStandardMaterial color="#f8fafc" />
            </mesh>
            {/* Onboard GP25 LED */}
            <mesh position={[-0.025, 0.0065, -0.006]}>
              <sphereGeometry args={[0.002, 8, 8]} />
              <meshStandardMaterial
                color={gp25On ? '#4ade80' : '#14532d'}
                emissive={gp25On ? '#22c55e' : '#000000'}
                emissiveIntensity={gp25On ? 2.2 : 0}
              />
            </mesh>
          </group>
        );
      }

      case 'esp32_devkit': {
        const g2On = Boolean(mcuDrive?.G2?.high);
        return (
          <group>
            <mesh position={[0, 0.004, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.078, 0.0035, 0.032]} />
              <meshStandardMaterial color="#0f172a" roughness={0.45} />
            </mesh>
            {/* Metallic RF shield */}
            <mesh position={[0.020, 0.008, 0]} castShadow>
              <boxGeometry args={[0.026, 0.005, 0.020]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.25} />
            </mesh>
            {/* Micro-USB */}
            <mesh position={[-0.036, 0.007, 0]}>
              <boxGeometry args={[0.010, 0.004, 0.009]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.8} />
            </mesh>
            {/* Onboard Blue LED G2 */}
            <mesh position={[-0.024, 0.007, 0.007]}>
              <sphereGeometry args={[0.002, 8, 8]} />
              <meshStandardMaterial
                color={g2On ? '#38bdf8' : '#0c4a6e'}
                emissive={g2On ? '#0ea5e9' : '#000000'}
                emissiveIntensity={g2On ? 2.2 : 0}
              />
            </mesh>
          </group>
        );
      }

      case 'breadboard':
        return (
          <group>
            <mesh position={[0, 0.003, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.16, 0.005, 0.064]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
            </mesh>
            {/* Red & blue rail stripes */}
            <mesh position={[0, 0.0057, -0.0295]}>
              <boxGeometry args={[0.15, 0.0005, 0.0012]} />
              <meshBasicMaterial color="#dc2626" />
            </mesh>
            <mesh position={[0, 0.0057, -0.021]}>
              <boxGeometry args={[0.15, 0.0005, 0.0012]} />
              <meshBasicMaterial color="#2563eb" />
            </mesh>
            <mesh position={[0, 0.0057, 0.021]}>
              <boxGeometry args={[0.15, 0.0005, 0.0012]} />
              <meshBasicMaterial color="#dc2626" />
            </mesh>
            <mesh position={[0, 0.0057, 0.0295]}>
              <boxGeometry args={[0.15, 0.0005, 0.0012]} />
              <meshBasicMaterial color="#2563eb" />
            </mesh>
            {/* Center trench */}
            <mesh position={[0, 0.0056, 0]}>
              <boxGeometry args={[0.155, 0.0006, 0.003]} />
              <meshStandardMaterial color="#cbd5e1" />
            </mesh>
            <BreadboardHoles compId={component.id} onPinClick={onPinClick} onHoverPin={onHoverPin} />
          </group>
        );

      case 'led': {
        const baseColor = component.props?.color ?? '#ef4444';
        const brightness = ledState?.brightness ?? 0;
        const burned = Boolean(ledState?.burnedOut);
        return (
          <group>
            {/* Leads */}
            <mesh position={[-0.0035, 0.004, 0]}>
              <cylinderGeometry args={[0.0006, 0.0006, 0.008, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.8} />
            </mesh>
            <mesh position={[0.0035, 0.004, 0]}>
              <cylinderGeometry args={[0.0006, 0.0006, 0.008, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.8} />
            </mesh>
            {/* Base & Dome */}
            <mesh position={[0, 0.011, 0]} castShadow>
              <cylinderGeometry args={[0.0055, 0.006, 0.006, 16]} />
              <meshStandardMaterial
                color={burned ? '#1e293b' : baseColor}
                emissive={burned ? '#000000' : baseColor}
                emissiveIntensity={brightness * 2.4}
                transparent
                opacity={burned ? 0.95 : 0.88}
              />
            </mesh>
            <mesh position={[0, 0.014, 0]} castShadow>
              <sphereGeometry args={[0.0055, 16, 16]} />
              <meshStandardMaterial
                color={burned ? '#0f172a' : baseColor}
                emissive={burned ? '#000000' : baseColor}
                emissiveIntensity={brightness * 2.8}
              />
            </mesh>
            {burned && <SmokePuff />}
          </group>
        );
      }

      case 'resistor': {
        const bands = resistorBandColors(component.props?.resistanceOhm ?? 220);
        return (
          <group>
            <mesh position={[0, 0.005, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.0006, 0.0006, 0.020, 8]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} />
            </mesh>
            <mesh position={[0, 0.005, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.0026, 0.0026, 0.011, 14]} />
              <meshStandardMaterial color="#fde68a" roughness={0.5} />
            </mesh>
            {bands.map((col, idx) => (
              <mesh key={idx} position={[-0.003 + idx * 0.0028, 0.005, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.00275, 0.00275, 0.0011, 14]} />
                <meshBasicMaterial color={col} />
              </mesh>
            ))}
          </group>
        );
      }

      case 'button': {
        const pressed = Boolean(component.props?.pressed);
        return (
          <group>
            <mesh position={[0, 0.004, 0]} castShadow>
              <boxGeometry args={[0.015, 0.006, 0.015]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
            <mesh
              position={[0, pressed ? 0.0072 : 0.0095, 0]}
              onPointerDown={(e) => {
                e.stopPropagation();
                onButtonPress(component.id, true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onButtonPress(component.id, false);
              }}
              onPointerLeave={() => {
                if (pressed) onButtonPress(component.id, false);
              }}
              castShadow
            >
              <cylinderGeometry args={[0.0045, 0.0045, 0.004, 14]} />
              <meshStandardMaterial color={pressed ? '#ef4444' : '#dc2626'} />
            </mesh>
          </group>
        );
      }

      case 'potentiometer': {
        const val = component.props?.potValue ?? 0.5;
        const knobRot = (0.5 - val) * Math.PI * 1.5;
        return (
          <group>
            <mesh position={[0, 0.005, 0]} castShadow>
              <boxGeometry args={[0.022, 0.009, 0.022]} />
              <meshStandardMaterial color="#0284c7" />
            </mesh>
            <group position={[0, 0.013, 0]} rotation={[0, knobRot, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.0065, 0.007, 0.009, 18]} />
                <meshStandardMaterial color="#1e293b" />
              </mesh>
              <mesh position={[0, 0.0048, 0.0035]}>
                <boxGeometry args={[0.0014, 0.001, 0.0045]} />
                <meshBasicMaterial color="#f8fafc" />
              </mesh>
            </group>
          </group>
        );
      }

      case 'buzzer': {
        const active = buzzerFreq >= 40;
        return (
          <group>
            <mesh position={[0, 0.006, 0]} castShadow>
              <cylinderGeometry args={[0.010, 0.010, 0.011, 20]} />
              <meshStandardMaterial color="#0f172a" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.0118, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.0018, 0.0035, 16]} />
              <meshBasicMaterial color={active ? '#a855f7' : '#475569'} />
            </mesh>
          </group>
        );
      }

      case 'servo': {
        const rad = ((servoAngle - 90) * Math.PI) / 180;
        return (
          <group>
            <mesh position={[0, 0.010, 0]} castShadow>
              <boxGeometry args={[0.032, 0.018, 0.016]} />
              <meshStandardMaterial color="#0284c7" />
            </mesh>
            <group position={[0.006, 0.021, 0]} rotation={[0, rad, 0]}>
              <mesh>
                <cylinderGeometry args={[0.004, 0.004, 0.004, 14]} />
                <meshStandardMaterial color="#f8fafc" />
              </mesh>
              <mesh position={[0.008, 0.001, 0]}>
                <boxGeometry args={[0.018, 0.0025, 0.005]} />
                <meshStandardMaterial color="#f8fafc" />
              </mesh>
            </group>
          </group>
        );
      }

      case 'hcsr04':
        return (
          <group>
            <mesh position={[0, 0.011, 0]} castShadow>
              <boxGeometry args={[0.045, 0.020, 0.004]} />
              <meshStandardMaterial color="#0284c7" />
            </mesh>
            <mesh position={[-0.012, 0.011, -0.005]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.007, 0.007, 0.008, 16]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh position={[0.012, 0.011, -0.005]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.007, 0.007, 0.008, 16]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
            </mesh>
          </group>
        );

      case 'ir_sensor':
        return (
          <group>
            <mesh position={[0, 0.004, 0]} castShadow>
              <boxGeometry args={[0.022, 0.004, 0.028]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
            <mesh position={[-0.004, 0.007, 0.010]}>
              <boxGeometry args={[0.004, 0.004, 0.005]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
            <mesh position={[0.004, 0.007, 0.010]}>
              <boxGeometry args={[0.004, 0.004, 0.005]} />
              <meshStandardMaterial color="#38bdf8" />
            </mesh>
          </group>
        );

      case 'robot_chassis':
        return (
          <group>
            <mesh position={[0, 0.008, 0]} castShadow>
              <boxGeometry args={[0.088, 0.006, 0.110]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
            {/* L298N red module */}
            <mesh position={[0, 0.013, -0.022]}>
              <boxGeometry args={[0.044, 0.006, 0.036]} />
              <meshStandardMaterial color="#dc2626" />
            </mesh>
            {/* Two wheels */}
            <mesh position={[-0.048, 0.010, 0.018]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.018, 0.018, 0.009, 18]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
            <mesh position={[0.048, 0.010, 0.018]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.018, 0.018, 0.009, 18]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
          </group>
        );

      case 'battery_5v':
        return (
          <group>
            <mesh position={[0, 0.008, 0]} castShadow>
              <boxGeometry args={[0.048, 0.014, 0.028]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
            <mesh position={[0.010, 0.0155, 0]}>
              <boxGeometry args={[0.022, 0.001, 0.020]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
          </group>
        );
    }
  };

  const outlineColor = useMemo(() => (selected ? '#38bdf8' : undefined), [selected]);

  return (
    <group
      position={component.position}
      rotation={[0, component.rotationY, 0]}
      onPointerDown={handleBodyPointerDown}
    >
      {renderBody()}

      {hasFault && <SmokePuff />}

      {/* Selection ring */}
      {outlineColor && (
        <mesh position={[0, 0.0015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[Math.max(def.size[0], def.size[2]) * 0.52, Math.max(def.size[0], def.size[2]) * 0.56, 32]} />
          <meshBasicMaterial color={outlineColor} />
        </mesh>
      )}

      {/* Clickable Pin Sockets (non-breadboard; breadboard uses instanced mesh above) */}
      {component.type !== 'breadboard' &&
        def.pins.map((pin) => {
          const isHov = hoveredPin === pin.id;
          const color =
            pin.role === 'power_5v' || pin.role === 'power_3v3'
              ? '#ef4444'
              : pin.role === 'gnd'
                ? '#334155'
                : isHov
                  ? '#38bdf8'
                  : '#fbbf24';
          return (
            <mesh
              key={pin.id}
              position={pin.localPos}
              onClick={(e) => {
                e.stopPropagation();
                onPinClick(component.id, pin.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredPin(pin.id);
                onHoverPin(`${component.label}: ${pin.label}`);
              }}
              onPointerOut={() => {
                setHoveredPin(null);
                onHoverPin(null);
              }}
            >
              <sphereGeometry args={[isHov ? 0.0024 : 0.0017, 10, 10]} />
              <meshStandardMaterial color={color} emissive={isHov ? '#38bdf8' : '#000000'} emissiveIntensity={0.8} />
            </mesh>
          );
        })}

      {selected && (
        <Html position={[0, def.size[1] + 0.022, 0]} center distanceFactor={0.6}>
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.92)',
              color: '#e2e8f0',
              border: '1px solid #38bdf8',
              borderRadius: 4,
              padding: '2px 6px',
              fontSize: 10,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {component.label}
          </div>
        </Html>
      )}
    </group>
  );
}
