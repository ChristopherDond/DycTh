import { getPinWorldPos, type PlacedComponent } from '../../catalog/components';
import type { PinHoverTarget } from '../../sim/pinXray';
import type { SimBridge, SimTelemetry } from '../../sim/simBridge';
import { BreadboardMesh } from './BreadboardMesh';
import {
  ArduinoMegaMesh,
  ArduinoNanoMesh,
  ArduinoUnoMesh,
  Esp32DevkitMesh,
  Esp32S3Mesh,
  RpiPicoMesh,
  RpiPicoWMesh,
  RpiSbcMesh,
} from './McuMeshes';
import {
  L298NModuleMesh,
  LdrMesh,
  Mpu6050Mesh,
  NeoPixelMesh,
  OledSsd1306Mesh,
  Relay5vMesh,
} from './ModulesE3Meshes';
import { BatteryLipoMesh, MicroSdMesh, Nrf24Mesh, Regulator7805Mesh } from './ModulesE6Meshes';
import {
  A4988Mesh,
  Dht22Mesh,
  Keypad4x4Mesh,
  Lcd1602Mesh,
  RobotArm3DofMesh,
  StepperNema17Mesh,
} from './ModulesE7Meshes';
import { NeoPixelVariantMesh, PhaseBPartMesh } from './ModulesPhaseBMeshes';
import { LedMesh, PotentiometerMesh, PushButtonMesh, ResistorMesh } from './PassiveMeshes';
import {
  Battery5vMesh,
  BuzzerMesh,
  Hcsr04Mesh,
  IrSensorMesh,
  RobotChassisWorkbenchMesh,
  ServoMesh,
} from './SensorActuatorMeshes';

export interface ProceduralPartBodyProps {
  component: PlacedComponent;
  telemetry: SimTelemetry;
  bridge?: SimBridge;
  draggingActive?: boolean;
  activeWirePinId?: string;
  onPinPointerDown?: (componentId: string, pinId: string, clientX: number, clientY: number) => void;
  onPinPointerUp?: (componentId: string, pinId: string) => void;
  onHoverPin?: (text: string | null) => void;
  onHoverPinWorld?: (pos: [number, number, number] | null) => void;
  onHoverPinTarget?: (target: PinHoverTarget | null) => void;
  onButtonPress?: (componentId: string, pressed: boolean) => void;
  onKeypadPress?: (componentId: string, key: string | null) => void;
}

/**
 * Renders the procedural PBR mesh for any catalog component type.
 * Shared between the workbench scene and the 3D model inspection view.
 */
export function ProceduralPartBody({
  component,
  telemetry,
  bridge,
  draggingActive,
  activeWirePinId,
  onPinPointerDown,
  onPinPointerUp,
  onHoverPin,
  onHoverPinWorld,
  onHoverPinTarget,
  onButtonPress,
  onKeypadPress,
}: ProceduralPartBodyProps) {
  const ledState = telemetry.ledStates[component.id];
  const servoAngle = telemetry.servoAngles[component.id] ?? 90;
  const buzzerFreq = telemetry.buzzerFreqs[component.id] ?? 0;
  const mcuDrive = telemetry.mcuOutputs[component.id];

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
          onHoverPin={onHoverPin ?? (() => {})}
          onHoverHole={
            onHoverPinWorld || onHoverPinTarget
              ? (pinId) => {
                  onHoverPinWorld?.(pinId ? getPinWorldPos(component, pinId) : null);
                  onHoverPinTarget?.(pinId ? { componentId: component.id, pinId } : null);
                }
              : undefined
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
          onPress={(pressed) => onButtonPress?.(component.id, pressed)}
        />
      );
    case 'potentiometer':
      return <PotentiometerMesh potValue={component.props?.potValue ?? 0.5} />;
    case 'buzzer':
      return <BuzzerMesh freqHz={buzzerFreq} />;
    case 'servo':
      return <ServoMesh angleDeg={servoAngle} bridge={bridge} componentId={component.id} />;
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
      return (
        <Lcd1602Mesh
          state={telemetry.lcdDisplays[component.id]}
          bridge={bridge}
          deviceId={component.id}
        />
      );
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
      return (
        <OledSsd1306Mesh
          buffer={telemetry.oledBuffers[component.id]}
          bridge={bridge}
          deviceId={component.id}
        />
      );
    case 'mpu6050':
      return <Mpu6050Mesh tiltX={component.props?.tiltX} tiltZ={component.props?.tiltZ} />;
    case 'ldr':
      return <LdrMesh lightLevel={component.props?.lightLevel} />;
    case 'neopixel':
      return component.props?.neopixelLayout && component.props.neopixelLayout !== 'ring_8' ? (
        <NeoPixelVariantMesh
          layout={component.props.neopixelLayout}
          colors={telemetry.neopixelColors[component.id]}
        />
      ) : (
        <NeoPixelMesh colors={telemetry.neopixelColors[component.id]} />
      );
    case 'relay_5v':
      return <Relay5vMesh active={telemetry.relayStates[component.id]} />;
    case 'l298n_module':
      return <L298NModuleMesh motors={telemetry.l298nMotors[component.id]} />;
    default:
      return <PhaseBPartMesh component={component} telemetry={telemetry} />;
  }
}
