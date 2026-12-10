import { useMemo, useState } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { COMPONENT_CATALOG, PlacedComponent } from '../catalog/components';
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
  wiringActive: boolean;
  draggingActive?: boolean;
  onSelect: (id: string) => void;
  onStartDrag: (id: string, clientX: number, clientY: number) => void;
  onPinClick: (componentId: string, pinId: string) => void;
  onButtonPress: (componentId: string, pressed: boolean) => void;
  onKeypadPress?: (componentId: string, key: string | null) => void;
  onHoverPin: (text: string | null) => void;
}

export function PartMesh3D({
  component,
  telemetry,
  selected,
  highlighted = false,
  highlightedPinId,
  wiringActive,
  draggingActive,
  onSelect,
  onStartDrag,
  onPinClick,
  onButtonPress,
  onKeypadPress,
  onHoverPin,
}: PartMesh3DProps) {
  const def = COMPONENT_CATALOG[component.type];
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);
  const isCoarsePointer = useMemo(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches),
    [],
  );

  const hasFault = telemetry.faults.some((f) => f.componentId === component.id);
  const ledState = telemetry.ledStates[component.id];
  const servoAngle = telemetry.servoAngles[component.id] ?? 90;
  const buzzerFreq = telemetry.buzzerFreqs[component.id] ?? 0;
  const mcuDrive = telemetry.mcuOutputs[component.id];

  const handleBodyPointerDown = (e: ThreeEvent<PointerEvent>) => {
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
            onPinClick={onPinClick}
            onHoverPin={onHoverPin}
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
        e.stopPropagation();
      }}
    >
      <GltfPart
        modelUrl={def.modelUrl}
        modelScale={def.modelScale}
        modelOffset={def.modelOffset}
        fallback={renderProceduralBody()}
      />

      {hasFault && <SmokePuff />}

      {/* Selection ring */}
      {outlineColor && (
        <mesh position={[0, 0.0015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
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
          const color =
            pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'power_vbat'
              ? '#ef4444'
              : pin.role === 'gnd'
                ? '#334155'
                : isPinHighlighted
                  ? '#f59e0b'
                  : isHov
                    ? '#38bdf8'
                    : '#fbbf24';
          return (
            <mesh
              key={pin.id}
              position={pin.localPos}
              onClick={(e) => {
                e.stopPropagation();
                if (draggingActive || e.delta > 4) return;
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
              <sphereGeometry args={[isPinHighlighted || isCoarsePointer ? 0.0028 : isHov ? 0.0024 : 0.0017, 10, 10]} />
              <meshStandardMaterial
                color={color}
                metalness={0.65}
                roughness={0.25}
                emissive={isPinHighlighted ? '#f59e0b' : isHov ? '#38bdf8' : '#000000'}
                emissiveIntensity={isPinHighlighted ? 1.4 : 0.8}
              />
            </mesh>
          );
        })}

      {selected && (
        <Html position={[0, def.size[1] + 0.022, 0]} center distanceFactor={0.6} zIndexRange={[10, 0]}>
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
