import { useMemo, useState } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { COMPONENT_CATALOG, getPinWorldPos, PlacedComponent } from '../catalog/components';
import type { SimTelemetry } from '../sim/simBridge';
import { BreadboardMesh } from './parts/BreadboardMesh';
import { GltfPart } from './parts/GltfPart';
import {
  ArduinoMegaMesh,
  ArduinoNanoMesh,
  ArduinoUnoMesh,
  Esp32DevkitMesh,
  Esp32S3Mesh,
  RpiPicoMesh,
  RpiPicoWMesh,
  RpiSbcMesh,
} from './parts/McuMeshes';
import {
  L298NModuleMesh,
  LdrMesh,
  Mpu6050Mesh,
  NeoPixelMesh,
  OledSsd1306Mesh,
  Relay5vMesh,
} from './parts/ModulesE3Meshes';
import { BatteryLipoMesh, MicroSdMesh, Nrf24Mesh, Regulator7805Mesh } from './parts/ModulesE6Meshes';
import {
  A4988Mesh,
  Dht22Mesh,
  Keypad4x4Mesh,
  Lcd1602Mesh,
  RobotArm3DofMesh,
  StepperNema17Mesh,
} from './parts/ModulesE7Meshes';
import { LedMesh, PotentiometerMesh, PushButtonMesh, ResistorMesh, SmokePuff } from './parts/PassiveMeshes';
import {
  Battery5vMesh,
  BuzzerMesh,
  Hcsr04Mesh,
  IrSensorMesh,
  RobotChassisWorkbenchMesh,
  ServoMesh,
} from './parts/SensorActuatorMeshes';

interface PartMesh3DProps {
  component: PlacedComponent;
  telemetry: SimTelemetry;
  selected: boolean;
  highlighted?: boolean;
  highlightedPinId?: string;
  activeWirePinId?: string;
  wiringActive: boolean;
  draggingActive?: boolean;
  onSelect: (id: string) => void;
  onStartDrag: (id: string, clientX: number, clientY: number) => void;
  onPinPointerDown?: (componentId: string, pinId: string, clientX: number, clientY: number) => void;
  onPinPointerUp?: (componentId: string, pinId: string) => void;
  onButtonPress: (componentId: string, pressed: boolean) => void;
  onKeypadPress?: (componentId: string, key: string | null) => void;
  onHoverPin: (text: string | null) => void;
  onHoverPinWorld?: (pos: [number, number, number] | null) => void;
}

export function PartMesh3D({
  component,
  telemetry,
  selected,
  highlighted = false,
  highlightedPinId,
  activeWirePinId,
  wiringActive,
  draggingActive,
  onSelect,
  onStartDrag,
  onPinPointerDown,
  onPinPointerUp,
  onButtonPress,
  onKeypadPress,
  onHoverPin,
  onHoverPinWorld,
}: PartMesh3DProps) {
  const def = COMPONENT_CATALOG[component.type];
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);
  const isCoarsePointer = useMemo(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches),
    [],
  );

  const hasFault = telemetry.faults.some((f) => f.componentId === component.id);
  const thermal = telemetry.thermalStates?.[component.id];
  const heatRatio = useMemo(() => {
    if (!thermal) return 0;
    const warmStart = Math.max(40, (telemetry.ambientTempC ?? 25) + 10);
    const span = Math.max(15, thermal.tMaxC - warmStart);
    return Math.max(0, Math.min(1, (thermal.tempC - warmStart) / span));
  }, [thermal, telemetry.ambientTempC]);
  const heatColor = heatRatio >= 0.9 || thermal?.overheating ? '#ef4444' : heatRatio >= 0.55 ? '#f97316' : '#f59e0b';
  const ledState = telemetry.ledStates[component.id];
  const servoAngle = telemetry.servoAngles[component.id] ?? 90;
  const buzzerFreq = telemetry.buzzerFreqs[component.id] ?? 0;
  const mcuDrive = telemetry.mcuOutputs[component.id];

  const handleBodyPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.intersections.some((hit) => Boolean(hit.object.userData?.isPinTarget))) return;
    e.stopPropagation();
    onSelect(component.id);
    if (!wiringActive && e.button === 0) {
      onStartDrag(component.id, e.clientX, e.clientY);
    }
  };

  const renderProceduralBody = () => {
    switch (component.type) {
      case 'arduino_uno':
        return <ArduinoUnoMesh mcuDrive={mcuDrive} />;
      case 'arduino_nano':
        return <ArduinoNanoMesh mcuDrive={mcuDrive} />;
      case 'arduino_mega':
        return <ArduinoMegaMesh mcuDrive={mcuDrive} />;
      case 'rpi_pico':
        return <RpiPicoMesh mcuDrive={mcuDrive} />;
      case 'rpi_pico_w':
        return <RpiPicoWMesh mcuDrive={mcuDrive} />;
      case 'esp32_devkit':
        return <Esp32DevkitMesh mcuDrive={mcuDrive} />;
      case 'esp32_s3':
        return <Esp32S3Mesh mcuDrive={mcuDrive} />;
      case 'rpi_sbc':
        return <RpiSbcMesh mcuDrive={mcuDrive} />;
      case 'breadboard':
        return (
          <BreadboardMesh
            compId={component.id}
            draggingActive={draggingActive}
            activeWirePinId={activeWirePinId}
            onPinPointerDown={onPinPointerDown}
            onPinPointerUp={onPinPointerUp}
            onHoverPin={onHoverPin}
            onHoverHole={(pinId) =>
              onHoverPinWorld?.(pinId ? getPinWorldPos(component, pinId) : null)
            }
          />
        );
      case 'led':
        return <LedMesh color={component.props?.color ?? '#ef4444'} ledState={ledState} />;
      case 'resistor':
        return <ResistorMesh ohm={component.props?.resistanceOhm ?? 220} />;
      case 'button':
        return (
          <PushButtonMesh
            pressed={Boolean(component.props?.pressed)}
            onPress={(pressed) => onButtonPress(component.id, pressed)}
          />
        );
      case 'potentiometer':
        return <PotentiometerMesh potValue={component.props?.potValue ?? 0.5} />;
      case 'buzzer':
        return <BuzzerMesh freqHz={buzzerFreq} />;
      case 'servo':
        return <ServoMesh angleDeg={servoAngle} />;
      case 'hcsr04':
        return <Hcsr04Mesh />;
      case 'ir_sensor':
        return <IrSensorMesh />;
      case 'robot_chassis':
        return <RobotChassisWorkbenchMesh />;
      case 'battery_5v':
        return <Battery5vMesh />;
      case 'battery_lipo':
        return <BatteryLipoMesh voltage={component.props?.batteryVoltage} />;
      case 'regulator_7805':
        return <Regulator7805Mesh />;
      case 'microsd_module':
        return <MicroSdMesh />;
      case 'nrf24_radio':
        return <Nrf24Mesh />;
      case 'stepper_nema17':
        return <StepperNema17Mesh angleDeg={telemetry.stepperAngles[component.id] ?? 0} />;
      case 'a4988':
        return <A4988Mesh />;
      case 'dht22':
        return <Dht22Mesh />;
      case 'lcd_16x2':
        return <Lcd1602Mesh state={telemetry.lcdDisplays[component.id]} />;
      case 'keypad_4x4':
        return (
          <Keypad4x4Mesh
            pressedKey={component.props?.pressedKey}
            onKeyPress={(k) => onKeypadPress?.(component.id, k)}
          />
        );
      case 'robot_arm_3dof': {
        const a = telemetry.armAngles[component.id];
        return (
          <RobotArm3DofMesh
            baseDeg={a?.baseDeg ?? 90}
            shoulderDeg={a?.shoulderDeg ?? 90}
            elbowDeg={a?.elbowDeg ?? 90}
            gripDeg={a?.gripDeg ?? 90}
          />
        );
      }
      case 'oled_ssd1306':
        return <OledSsd1306Mesh buffer={telemetry.oledBuffers[component.id]} />;
      case 'mpu6050':
        return <Mpu6050Mesh tiltX={component.props?.tiltX} tiltZ={component.props?.tiltZ} />;
      case 'ldr':
        return <LdrMesh lightLevel={component.props?.lightLevel} />;
      case 'neopixel':
        return <NeoPixelMesh colors={telemetry.neopixelColors[component.id]} />;
      case 'relay_5v':
        return <Relay5vMesh active={telemetry.relayStates[component.id]} />;
      case 'l298n_module':
        return <L298NModuleMesh motors={telemetry.l298nMotors[component.id]} />;
    }
  };

  const outlineColor = useMemo(
    () => (highlighted ? '#f59e0b' : selected ? '#38bdf8' : undefined),
    [highlighted, selected],
  );

  return (
    <group
      position={component.position}
      rotation={[0, component.rotationY, 0]}
      onPointerDown={handleBodyPointerDown}
      onClick={(e) => {
        if (e.intersections.some((hit) => Boolean(hit.object.userData?.isPinTarget))) return;
        e.stopPropagation();
      }}
    >
      <GltfPart
        modelUrl={def.modelUrl}
        modelScale={def.modelScale}
        modelOffset={def.modelOffset}
        fallback={renderProceduralBody()}
      />

      {heatRatio > 0.04 && (
        <mesh position={[0, def.size[1] * 0.5 + 0.002, 0]} raycast={() => null}>
          <boxGeometry args={[def.size[0] * 1.06, Math.max(0.006, def.size[1] * 1.08), def.size[2] * 1.06]} />
          <meshBasicMaterial
            color={heatColor}
            transparent
            opacity={0.12 + heatRatio * 0.28}
            depthWrite={false}
          />
        </mesh>
      )}

      {hasFault && <SmokePuff />}

      {/* Selection ring (non-raycasted so it never blocks nearby holes/pins) */}
      {outlineColor && (
        <mesh position={[0, 0.0015, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry
            args={[
              Math.max(def.size[0], def.size[2]) * 0.52,
              Math.max(def.size[0], def.size[2]) * 0.56,
              32,
            ]}
          />
          <meshBasicMaterial color={outlineColor} />
        </mesh>
      )}

      {/* Clickable Gold/Color Pin Sockets (non-breadboard; breadboard uses instanced mesh) */}
      {component.type !== 'breadboard' &&
        def.pins.map((pin) => {
          const isHov = hoveredPin === pin.id;
          const isPinHighlighted = highlightedPinId === pin.id;
          const isWireOrigin = activeWirePinId === pin.id;
          const color = isWireOrigin
            ? '#22c55e'
            : pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'power_vbat'
              ? '#ef4444'
              : pin.role === 'gnd'
                ? '#334155'
                : isPinHighlighted
                  ? '#f59e0b'
                  : isHov
                    ? '#38bdf8'
                    : '#fbbf24';
          const visualRadius = isWireOrigin
            ? 0.0026
            : isPinHighlighted || isCoarsePointer
              ? 0.0028
              : isHov
                ? 0.0024
                : 0.0017;
          const hitRadius = isPinHighlighted || wiringActive || isCoarsePointer ? 0.0036 : 0.003;
          return (
            <group key={pin.id} position={pin.localPos}>
              {/* Invisible generous hit target; pointerDown/pointerUp only (no onClick double-fire) */}
              <mesh
                userData={{ isPinTarget: true }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || draggingActive) return;
                  e.stopPropagation();
                  onPinPointerDown?.(component.id, pin.id, e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (e.button !== 0 || draggingActive) return;
                  e.stopPropagation();
                  onPinPointerUp?.(component.id, pin.id);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                onPointerOver={(e) => {
                  if (draggingActive) return;
                  e.stopPropagation();
                  setHoveredPin(pin.id);
                  onHoverPin(`${component.label}: ${pin.label}`);
                  onHoverPinWorld?.(getPinWorldPos(component, pin.id));
                }}
                onPointerOut={() => {
                  setHoveredPin(null);
                  onHoverPin(null);
                  onHoverPinWorld?.(null);
                }}
              >
                <sphereGeometry args={[hitRadius, 8, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              <mesh raycast={() => null}>
                <sphereGeometry args={[visualRadius, 10, 10]} />
                <meshStandardMaterial
                  color={color}
                  metalness={0.65}
                  roughness={0.25}
                  emissive={isWireOrigin ? '#22c55e' : isPinHighlighted ? '#f59e0b' : isHov ? '#38bdf8' : '#000000'}
                  emissiveIntensity={isWireOrigin || isPinHighlighted ? 1.4 : 0.8}
                />
              </mesh>
            </group>
          );
        })}

      {selected && !wiringActive && (
        <Html
          position={[0, def.size[1] + 0.022, 0]}
          center
          distanceFactor={0.6}
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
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
