import {
  COMPONENT_CATALOG,
  type ComponentDefinition,
  type ComponentType,
  type PinDefinition,
  type PinRole,
  type PlacedComponent,
  type WireConnection,
} from '../catalog/components';
import type { SabotageFault } from './sabotage';
import type { SimTelemetry } from './simBridge';
import { buildCircuitGraph } from './solver/graph';
import type { McuPinDrive } from './solver/types';

export interface PinHoverTarget {
  componentId: string;
  pinId: string;
}

export type PinLogicState = 'HIGH' | 'LOW' | 'PWM' | 'FLOATING';

export interface PinXrayInfo {
  componentId: string;
  componentLabel: string;
  pinId: string;
  pinLabel: string;
  role: PinRole;
  voltageV: number | null;
  currentMa: number | null;
  logicState: PinLogicState;
  pwmDutyPct: number | null;
  activeFunction: string | null;
}

const I2C_PINS_BY_MCU: Partial<Record<ComponentType, readonly string[]>> = {
  arduino_uno: ['A4', 'A5'],
  arduino_nano: ['A4', 'A5'],
  arduino_mega: ['D20', 'D21'],
  rpi_pico: ['GP4', 'GP5'],
  rpi_pico_w: ['GP4', 'GP5'],
  esp32_devkit: ['G21', 'G22'],
  esp32_s3: ['G8', 'G9'],
  rpi_sbc: ['GPIO2', 'GPIO3'],
};

const SPI_PINS_BY_MCU: Partial<Record<ComponentType, readonly string[]>> = {
  arduino_uno: ['D10', 'D11', 'D12', 'D13'],
  arduino_nano: ['D10', 'D11', 'D12', 'D13'],
  arduino_mega: ['D50', 'D51', 'D52', 'D53'],
  rpi_pico: ['GP16', 'GP17', 'GP18', 'GP19'],
  rpi_pico_w: ['GP16', 'GP17', 'GP18', 'GP19'],
  esp32_devkit: ['G18', 'G19', 'G23', 'G5'],
  esp32_s3: ['G10', 'G11', 'G12', 'G13'],
  rpi_sbc: ['GPIO8', 'GPIO9', 'GPIO10', 'GPIO11'],
};

const MOTOR_SIGNAL_PINS = new Set([
  'IN1',
  'IN2',
  'IN3',
  'IN4',
  'ENA',
  'ENB',
  'OUT1',
  'OUT2',
  'OUT3',
  'OUT4',
  'M+',
  'M-',
]);

function resolveActiveFunction(
  comp: PlacedComponent,
  def: ComponentDefinition,
  pinDef: PinDefinition,
  logicState: PinLogicState,
  telemetry: SimTelemetry,
  connectedMcu: { mcuId: string; pinId: string } | undefined,
  compById: Map<string, PlacedComponent>,
): string | null {
  if (pinDef.role === 'power_5v') return '5V';
  if (pinDef.role === 'power_3v3') return '3.3V';
  if (pinDef.role === 'power_vbat') return 'VBAT';
  if (pinDef.role === 'gnd') return 'GND';

  const mcuId = def.isMcu ? comp.id : connectedMcu?.mcuId;
  const mcuPinId = def.isMcu ? pinDef.id : connectedMcu?.pinId;
  const mcuType = mcuId ? compById.get(mcuId)?.type : undefined;

  if (
    (mcuId &&
      mcuPinId &&
      mcuType &&
      telemetry.i2cBindings.some((b) => b.mcuId === mcuId) &&
      I2C_PINS_BY_MCU[mcuType]?.includes(mcuPinId)) ||
    pinDef.id === 'SDA' ||
    pinDef.id === 'SCL' ||
    (pinDef.role !== 'adc' && /\b(SDA\d*|SCL\d*)\b/i.test(pinDef.label))
  ) {
    return 'I2C';
  }

  const hasMcuSpi = Boolean(mcuId && telemetry.spiBindings.some((b) => b.mcuId === mcuId));
  if (
    (mcuId &&
      mcuPinId &&
      telemetry.spiBindings.some((b) => b.mcuId === mcuId && (b.csPin === mcuPinId || b.dcPin === mcuPinId))) ||
    (hasMcuSpi && mcuPinId && mcuType && SPI_PINS_BY_MCU[mcuType]?.includes(mcuPinId)) ||
    (hasMcuSpi && ['MOSI', 'MISO', 'SCK', 'SS', 'CS', 'CSN', 'DC'].includes(pinDef.id)) ||
    (!def.isMcu && (pinDef.id === 'MOSI' || pinDef.id === 'MISO'))
  ) {
    return 'SPI';
  }

  if (
    (mcuId &&
      mcuPinId &&
      telemetry.uartLinks.some(
        (u) =>
          (u.fromMcuId === mcuId && u.fromTxPin === mcuPinId) ||
          (u.toMcuId === mcuId && u.toRxPin === mcuPinId),
      )) ||
    pinDef.id === 'TX' ||
    pinDef.id === 'RX' ||
    /\b(TX\d*|RX\d*|TXD|RXD)\b/i.test(pinDef.label)
  ) {
    return 'UART';
  }

  if (
    (mcuId && mcuPinId && telemetry.servoBindings.some((b) => b.mcuId === mcuId && b.sigPin === mcuPinId)) ||
    (comp.type === 'servo' && pinDef.id === 'SIG')
  ) {
    return 'PWM / Servo';
  }
  if (logicState === 'PWM') {
    return 'PWM';
  }

  if (
    (mcuId && mcuPinId && telemetry.neopixelBindings.some((b) => b.mcuId === mcuId && b.dinPin === mcuPinId)) ||
    (comp.type === 'neopixel' && (pinDef.id === 'DIN' || pinDef.id === 'DOUT'))
  ) {
    return 'NeoPixel';
  }
  if (
    (mcuId &&
      mcuPinId &&
      telemetry.hcsr04Bindings.some((b) => b.mcuId === mcuId && (b.trigPin === mcuPinId || b.echoPin === mcuPinId))) ||
    (comp.type === 'hcsr04' && (pinDef.id === 'TRIG' || pinDef.id === 'ECHO'))
  ) {
    return 'HC-SR04';
  }
  if (
    (mcuId && mcuPinId && telemetry.irBindings.some((b) => b.mcuId === mcuId && b.outPin === mcuPinId)) ||
    (comp.type === 'ir_sensor' && pinDef.id === 'OUT')
  ) {
    return 'IR';
  }
  if (
    (mcuId &&
      mcuPinId &&
      telemetry.robotBindings.mcuId === mcuId &&
      telemetry.robotBindings.pins &&
      Object.values(telemetry.robotBindings.pins).includes(mcuPinId)) ||
    ((comp.type === 'robot_chassis' || comp.type === 'l298n_module' || comp.type === 'dc_motor') &&
      MOTOR_SIGNAL_PINS.has(pinDef.id))
  ) {
    return 'Motor';
  }

  const mcuPinDef =
    mcuType && mcuPinId ? COMPONENT_CATALOG[mcuType]?.pins.find((p) => p.id === mcuPinId) : undefined;
  if (pinDef.role === 'adc' || mcuPinDef?.role === 'adc') {
    return 'ADC';
  }

  if (def.isMcu && (pinDef.role === 'gpio' || pinDef.role === 'pwm')) {
    return 'GPIO';
  }

  return null;
}

/**
 * Computes real-time electrical inspection metrics (voltage, current, logic/PWM state,
 * and active bus/peripheral function) for a hovered pin or breadboard hole.
 */
export function computePinXray(
  target: PinHoverTarget,
  components: PlacedComponent[],
  wires: WireConnection[],
  telemetry: SimTelemetry,
  sabotageFaults?: SabotageFault[],
): PinXrayInfo | null {
  const comp = components.find((c) => c.id === target.componentId);
  if (!comp) return null;
  const def = COMPONENT_CATALOG[comp.type];
  if (!def) return null;
  const pinDef = def.pins.find((p) => p.id === target.pinId);
  if (!pinDef) return null;

  const { base, hasRelays, getPinNet, effectiveSource } = buildCircuitGraph(
    components,
    wires,
    telemetry.mcuOutputs,
    true,
    sabotageFaults,
  );
  const net = getPinNet(comp.id, pinDef.id);
  const src = effectiveSource(net);
  const compById = new Map(components.map((c) => [c.id, c]));

  let connectedMcu: { mcuId: string; pinId: string } | undefined;
  if (!hasRelays) {
    connectedMcu = base.netToMcuPin.get(net);
  } else {
    for (const c of components) {
      const cDef = COMPONENT_CATALOG[c.type];
      if (!cDef?.isMcu) continue;
      for (const p of cDef.pins) {
        if (p.role === 'power_5v' || p.role === 'power_3v3' || p.role === 'gnd') continue;
        if (getPinNet(c.id, p.id) === net) {
          connectedMcu = { mcuId: c.id, pinId: p.id };
          break;
        }
      }
      if (connectedMcu) break;
    }
  }

  const directDrive: McuPinDrive | undefined = def.isMcu
    ? telemetry.mcuOutputs[comp.id]?.[pinDef.id]
    : undefined;
  const drive: McuPinDrive | undefined =
    directDrive ?? (connectedMcu ? telemetry.mcuOutputs[connectedMcu.mcuId]?.[connectedMcu.pinId] : undefined);

  const voltageV = directDrive?.outputActive ? directDrive.voltage : (src?.voltage ?? null);

  let currentMa: number | null = null;
  if (comp.type === 'led') {
    currentMa = telemetry.ledStates[comp.id]?.currentMa ?? null;
  } else if (comp.type === 'resistor') {
    const v1 = effectiveSource(getPinNet(comp.id, 'P1'))?.voltage;
    const v2 = effectiveSource(getPinNet(comp.id, 'P2'))?.voltage;
    const driftedOhm = sabotageFaults?.find(
      (f): f is Extract<SabotageFault, { kind: 'resistor_drift' }> =>
        f.kind === 'resistor_drift' && f.componentId === comp.id,
    )?.actualOhm;
    const ohm = Math.max(1, driftedOhm ?? comp.props?.resistanceOhm ?? 220);
    if (v1 !== undefined && v2 !== undefined) {
      currentMa = (Math.abs(v1 - v2) / ohm) * 1000;
    }
  } else {
    const powerW = telemetry.thermalStates?.[comp.id]?.powerW ?? 0;
    if (powerW > 0 && voltageV !== null && voltageV > 0.1 && pinDef.role !== 'gnd' && pinDef.role !== 'passive') {
      currentMa = (powerW / voltageV) * 1000;
    }
  }

  let logicState: PinLogicState;
  let pwmDutyPct: number | null = null;
  if (drive?.outputActive && drive.duty > 0.02 && drive.duty < 0.98) {
    logicState = 'PWM';
    pwmDutyPct = Math.round(drive.duty * 100);
  } else if (drive?.outputActive) {
    logicState = drive.high ? 'HIGH' : 'LOW';
  } else if (voltageV === null) {
    logicState = 'FLOATING';
  } else {
    const refMcuType = def.isMcu
      ? comp.type
      : connectedMcu
        ? compById.get(connectedMcu.mcuId)?.type
        : src?.driver
          ? compById.get(src.driver.componentId)?.type
          : undefined;
    const logicV =
      (refMcuType ? COMPONENT_CATALOG[refMcuType]?.logicVoltage : undefined) ??
      (src?.driver?.kind === '3v3' ? 3.3 : 5);
    const highThresh = logicV <= 3.6 ? 1.65 : 2.0;
    const lowThresh = 0.8;
    logicState = voltageV >= highThresh ? 'HIGH' : voltageV <= lowThresh ? 'LOW' : 'FLOATING';
  }

  const activeFunction = resolveActiveFunction(
    comp,
    def,
    pinDef,
    logicState,
    telemetry,
    connectedMcu,
    compById,
  );

  return {
    componentId: comp.id,
    componentLabel: comp.label,
    pinId: pinDef.id,
    pinLabel: pinDef.label,
    role: pinDef.role,
    voltageV,
    currentMa,
    logicState,
    pwmDutyPct,
    activeFunction,
  };
}
