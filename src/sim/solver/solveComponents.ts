import { COMPONENT_CATALOG, PlacedComponent, WireConnection } from '../../catalog/components';
import { quantizeDht11 } from '../digitalLogic';
import {
  computeBatteryLoadedVoltage,
  computeDcMotorCurrentA,
  computeHBridgeDrive,
  type MotorLoadSample,
} from '../hbridge';
import type { SabotageFault } from '../sabotage';
import { computeComponentPowerW } from '../thermal';
import { buildCircuitGraph, keyOf, UART_PAIRS } from './graph';
import type { LedVisualState, McuPinDrive, SolvedCircuit } from './types';

export interface SolveCircuitOptions {
  sabotageFaults?: SabotageFault[];
  batterySagEnabled?: boolean;
}

const POLARIZED_MAX_V: Partial<Record<PlacedComponent['type'], number>> = {
  oled_ssd1306: 5.5,
  mpu6050: 5.5,
  microsd_module: 5.5,
  nrf24_radio: 3.6,
  hcsr04: 5.5,
  ir_sensor: 5.5,
  servo: 6.5,
  neopixel: 5.5,
  relay_5v: 5.5,
  relay_2ch: 5.5,
  l298n_module: 24,
  tb6612fng: 5.5,
  robot_chassis: 24,
  dht22: 5.5,
  dht11: 5.5,
  bme280: 5.5,
  lcd_16x2: 5.5,
  lcd_20x4: 5.5,
  max7219_matrix: 5.5,
  tm1637_display: 5.5,
  tft_ili9341: 5.5,
  pir_sensor: 5.5,
  mq2_gas: 5.5,
  soil_moisture: 5.5,
  hx711_loadcell: 5.5,
  robot_arm_3dof: 6.5,
};

export function solveCircuitInternal(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>>,
  useCache: boolean,
  motorLoad?: MotorLoadSample,
  options?: SolveCircuitOptions,
): SolvedCircuit {
  const {
    base,
    hasRelays,
    getPinNet,
    netVoltages,
    effectiveSource,
    faults,
    relayStates,
    relay2ChStates,
    activeRegulators,
  } = buildCircuitGraph(components, wires, mcuOutputs, useCache, options?.sabotageFaults);

  // Check MCU pin overvoltage
  if (!hasRelays) {
    for (let i = 0; i < base.mcuMeta.length; i++) {
      const mcu = base.mcuMeta[i];
      const label = components[mcu.compIndex].label;
      for (let j = 0; j < mcu.overvoltagePins.length; j++) {
        const p = mcu.overvoltagePins[j];
        const v = netVoltages.get(p.net);
        if (v !== undefined && v > p.maxVoltage) {
          faults.push({
            id: `ov-${mcu.compId}-${p.pinId}`,
            severity: 'error',
            kind: 'overvoltage',
            componentId: mcu.compId,
            message: `Sobretensão no pino ${label}:${p.pinId} (${v.toFixed(1)}V > máx ${p.maxVoltage}V)!`,
            explanation: `O pino ${p.pinId} de ${label} suporta até ${p.maxVoltage}V, mas está recebendo ${v.toFixed(1)}V.`,
            suggestedAction: `Conecte a uma fonte de ${p.maxVoltage}V ou use divisor resistivo/regulador.`,
            targets: [mcu.compId],
          });
        }
      }
    }
  } else {
    for (const comp of components) {
      const def = COMPONENT_CATALOG[comp.type];
      if (!def.isMcu) continue;
      for (const pin of def.pins) {
        if (!pin.maxVoltage) continue;
        const net = getPinNet(comp.id, pin.id);
        const v = netVoltages.get(net);
        if (v !== undefined && v > pin.maxVoltage) {
          faults.push({
            id: `ov-${comp.id}-${pin.id}`,
            severity: 'error',
            kind: 'overvoltage',
            componentId: comp.id,
            message: `Sobretensão no pino ${comp.label}:${pin.id} (${v.toFixed(1)}V > máx ${pin.maxVoltage}V)!`,
            explanation: `O pino ${pin.id} de ${comp.label} suporta até ${pin.maxVoltage}V, mas está recebendo ${v.toFixed(1)}V.`,
            suggestedAction: `Conecte a uma fonte de ${pin.maxVoltage}V ou use divisor resistivo/regulador.`,
            targets: [comp.id],
          });
        }
      }
    }
  }

  // Solve LED states (brightness + overcurrent burnout)
  const ledStates: Record<string, LedVisualState> = {};
  const pinLoadMa = new Map<string, number>();

  for (const comp of components) {
    if (comp.type !== 'led') continue;
    const anodeNet = getPinNet(comp.id, 'A');
    const cathodeNet = getPinNet(comp.id, 'K');
    const srcA = effectiveSource(anodeNet);
    const srcK = effectiveSource(cathodeNet);

    if (!srcA || !srcK) {
      ledStates[comp.id] = { brightness: 0, currentMa: 0, burnedOut: false };
      continue;
    }

    const vDiff = srcA.voltage - srcK.voltage;
    const vf = 2.0;
    if (vDiff <= vf) {
      ledStates[comp.id] = { brightness: 0, currentMa: 0, burnedOut: false };
      continue;
    }

    const totalR = srcA.seriesOhm + srcK.seriesOhm;
    const effectiveR = Math.max(15, totalR);
    const currentMa = ((vDiff - vf) / effectiveR) * 1000;
    const burnedOut = totalR < 40 && currentMa > 35;

    if (burnedOut) {
      faults.push({
        id: `led-burn-${comp.id}`,
        severity: 'error',
        kind: 'led_overcurrent',
        componentId: comp.id,
        message: `${comp.label} queimou por sobrecorrente (${currentMa.toFixed(0)}mA > 35mA)! Adicione um resistor (ex: 220Ω).`,
        explanation: `LED sem resistor limitador adequado: corrente de ${currentMa.toFixed(0)} mA > 35 mA.`,
        suggestedAction: 'Adicione um resistor de 220 Ω em série entre o pino/fonte e o ânodo (A) ou cátodo (K) do LED.',
        targets: [comp.id],
      });
    }

    const activeDriver =
      srcA.driver?.kind === 'gpio' ? srcA.driver : srcK.driver?.kind === 'gpio' ? srcK.driver : undefined;
    if (activeDriver) {
      const pk = keyOf(activeDriver.componentId, activeDriver.pinId);
      const nextMa = (pinLoadMa.get(pk) ?? 0) + currentMa;
      pinLoadMa.set(pk, nextMa);
      if (nextMa > (activeDriver.maxCurrentMa ?? 40)) {
        faults.push({
          id: `pin-oc-${pk}`,
          severity: 'warning',
          kind: 'pin_overcurrent',
          componentId: activeDriver.componentId,
          message: `Sobrecorrente no pino ${activeDriver.pinId} (${nextMa.toFixed(0)}mA > ${activeDriver.maxCurrentMa}mA).`,
          explanation: `A soma das cargas no pino ${activeDriver.pinId} atingiu ${nextMa.toFixed(0)} mA (máx. ${activeDriver.maxCurrentMa ?? 40} mA).`,
          suggestedAction: 'Aumente o valor do resistor em série ou distribua os LEDs em pinos diferentes.',
          targets: [activeDriver.componentId],
        });
      }
    }

    ledStates[comp.id] = {
      brightness: burnedOut ? 0 : Math.max(0.05, Math.min(1, currentMa / 16)),
      currentMa,
      burnedOut,
    };
  }

  let relayNetToMcuPin: Map<string, { mcuId: string; pinId: string }> | null = null;
  if (hasRelays) {
    relayNetToMcuPin = new Map();
    for (const comp of components) {
      const def = COMPONENT_CATALOG[comp.type];
      if (!def.isMcu) continue;
      for (const pin of def.pins) {
        if (pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'gnd') continue;
        const net = getPinNet(comp.id, pin.id);
        if (!relayNetToMcuPin.has(net)) {
          relayNetToMcuPin.set(net, { mcuId: comp.id, pinId: pin.id });
        }
      }
    }
  }
  const activeNetToMcuPin = relayNetToMcuPin ?? base.netToMcuPin;

  const findConnectedMcuPin = (
    targetNet: string,
  ): { mcuId: string; pinId: string; drive?: McuPinDrive } | null => {
    const hit = activeNetToMcuPin.get(targetNet);
    if (!hit) return null;
    return { mcuId: hit.mcuId, pinId: hit.pinId, drive: mcuOutputs[hit.mcuId]?.[hit.pinId] };
  };

  for (const comp of components) {
    const maxV = POLARIZED_MAX_V[comp.type];
    if (maxV === undefined) continue;
    const vccV = netVoltages.get(getPinNet(comp.id, 'VCC'));
    const gndV = netVoltages.get(getPinNet(comp.id, 'GND'));
    if (vccV === 0 && gndV !== undefined && gndV >= 2.5) {
      faults.push({
        id: `revpol-${comp.id}`,
        severity: 'error',
        kind: 'reverse_polarity',
        componentId: comp.id,
        message: `Polaridade reversa em ${comp.label}: VCC no GND e GND em ${gndV.toFixed(1)}V!`,
        explanation: `Os pinos VCC e GND de ${comp.label} estão invertidos.`,
        suggestedAction: 'Troque os fios de alimentação para ligar VCC ao positivo e GND ao terra (0V).',
        targets: [comp.id],
      });
    } else if (vccV !== undefined && vccV > maxV) {
      faults.push({
        id: `ov-mod-${comp.id}`,
        severity: 'error',
        kind: 'overvoltage',
        componentId: comp.id,
        message: `Sobretensão em ${comp.label} (${vccV.toFixed(1)}V > máx ${maxV}V)!`,
        explanation: `${comp.label} recebeu ${vccV.toFixed(1)}V no VCC, acima do máximo de ${maxV}V.`,
        suggestedAction: `Alimente ${comp.label} com tensão de até ${maxV}V.`,
        targets: [comp.id],
      });
    }
  }

  const isPoweredPair = (vccNet: string, gndNet: string): boolean => {
    const vcc = netVoltages.get(vccNet) ?? 0;
    const gnd = netVoltages.get(gndNet);
    return vcc >= 3.0 && gnd === 0;
  };

  // Solve Servo angles & bindings
  const servoAngles: Record<string, number> = {};
  const servoBindings: SolvedCircuit['servoBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'servo') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const sigNet = getPinNet(comp.id, 'SIG');
    const powered = isPoweredPair(vccNet, gndNet);
    const mcuPin = findConnectedMcuPin(sigNet);
    if (mcuPin) {
      servoBindings.push({
        servoId: comp.id,
        mcuId: mcuPin.mcuId,
        sigPin: mcuPin.pinId,
        powered,
      });
    }
    if (!powered || !mcuPin?.drive) {
      servoAngles[comp.id] = 0;
      continue;
    }
    const drive = mcuPin.drive;
    if (drive.pulseWidthUs >= 400 && drive.pulseWidthUs <= 2600) {
      const norm = Math.max(0, Math.min(1, (drive.pulseWidthUs - 544) / (2400 - 544)));
      servoAngles[comp.id] = norm * 180;
    } else {
      servoAngles[comp.id] = Math.max(0, Math.min(1, drive.duty)) * 180;
    }
  }

  // Solve Buzzer frequencies
  const buzzerFreqs: Record<string, number> = {};
  for (const comp of components) {
    if (comp.type !== 'buzzer') continue;
    const posNet = getPinNet(comp.id, 'POS');
    const negNet = getPinNet(comp.id, 'NEG');
    const negV = netVoltages.get(negNet);
    const mcuPin = findConnectedMcuPin(posNet);
    if (negV === 0 && mcuPin?.drive && mcuPin.drive.freqHz >= 40) {
      buzzerFreqs[comp.id] = Math.min(6000, mcuPin.drive.freqHz);
    } else {
      buzzerFreqs[comp.id] = 0;
    }
  }

  // Resolve MCU input pin states
  const mcuInputs: Record<string, Record<string, { voltage: number; high: boolean }>> = {};
  if (!hasRelays) {
    for (let i = 0; i < base.mcuMeta.length; i++) {
      const mcu = base.mcuMeta[i];
      const inputs: Record<string, { voltage: number; high: boolean }> = {};
      const compOut = mcuOutputs[mcu.compId];
      for (let j = 0; j < mcu.inputPins.length; j++) {
        const p = mcu.inputPins[j];
        if (compOut?.[p.pinId]?.outputActive) continue;
        const src = effectiveSource(p.net);
        if (
          src &&
          !(src.driver?.kind === 'gpio' && src.driver.componentId === mcu.compId && src.driver.pinId === p.pinId)
        ) {
          inputs[p.pinId] = {
            voltage: src.voltage,
            high: src.voltage >= mcu.logicVoltage * 0.5,
          };
        }
      }
      mcuInputs[mcu.compId] = inputs;
    }
  } else {
    for (const comp of components) {
      const def = COMPONENT_CATALOG[comp.type];
      if (!def.isMcu) continue;
      const inputs: Record<string, { voltage: number; high: boolean }> = {};
      const vLogic = def.logicVoltage ?? 5.0;

      for (const pin of def.pins) {
        if (pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'gnd') continue;
        if (mcuOutputs[comp.id]?.[pin.id]?.outputActive) continue;
        const net = getPinNet(comp.id, pin.id);
        const src = effectiveSource(net);
        if (
          src &&
          !(src.driver?.kind === 'gpio' && src.driver.componentId === comp.id && src.driver.pinId === pin.id)
        ) {
          inputs[pin.id] = {
            voltage: src.voltage,
            high: src.voltage >= vLogic * 0.5,
          };
        }
      }
      mcuInputs[comp.id] = inputs;
    }
  }

  // Resolve dynamic Robot Chassis, L298N, HC-SR04, IR, I2C, NeoPixel, SPI, UART, Stepper, DHT22, and Arm bindings
  const resolveHBridge = (comp: PlacedComponent) => {
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    if (!isPoweredPair(vccNet, gndNet)) return null;
    const pinIds = ['IN1', 'IN2', 'ENA', 'IN3', 'IN4', 'ENB'] as const;
    const resolvedPins: Record<string, string> = {};
    let mcuId: string | undefined;
    for (const pid of pinIds) {
      const hit = findConnectedMcuPin(getPinNet(comp.id, pid));
      if (hit) {
        mcuId = mcuId ?? hit.mcuId;
        if (hit.mcuId === mcuId) {
          resolvedPins[pid.toLowerCase()] = hit.pinId;
        }
      }
    }
    if (comp.type === 'robot_chassis') {
      const encMap = [
        ['ENC_LA', 'encLA'],
        ['ENC_LB', 'encLB'],
        ['ENC_RA', 'encRA'],
        ['ENC_RB', 'encRB'],
        ['CONTACT_L', 'contactL'],
        ['CONTACT_R', 'contactR'],
      ] as const;
      for (const [pinName, keyName] of encMap) {
        const hit = findConnectedMcuPin(getPinNet(comp.id, pinName));
        if (hit && (!mcuId || hit.mcuId === mcuId)) {
          mcuId = mcuId ?? hit.mcuId;
          resolvedPins[keyName] = hit.pinId;
        }
      }
    }
    return {
      mcuId,
      supplyVoltage: netVoltages.get(vccNet) ?? 0,
      pins: resolvedPins,
    };
  };

  const robotBindings: SolvedCircuit['robotBindings'] = {};
  const chassis = components.find((c) => c.type === 'robot_chassis');
  if (chassis) {
    const hb = resolveHBridge(chassis);
    if (hb) {
      robotBindings.chassisId = chassis.id;
      robotBindings.mcuId = hb.mcuId;
      robotBindings.supplyVoltage = hb.supplyVoltage;
      robotBindings.pins = hb.pins;
    }
  }

  const l298nBindings: SolvedCircuit['l298nBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'l298n_module') continue;
    const hb = resolveHBridge(comp);
    if (hb) {
      l298nBindings.push({ moduleId: comp.id, ...hb });
    }
  }

  const hcsr04Bindings: SolvedCircuit['hcsr04Bindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'hcsr04') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const trigHit = findConnectedMcuPin(getPinNet(comp.id, 'TRIG'));
    const echoHit = findConnectedMcuPin(getPinNet(comp.id, 'ECHO'));
    if (trigHit && echoHit && trigHit.mcuId === echoHit.mcuId) {
      hcsr04Bindings.push({
        sensorId: comp.id,
        mcuId: trigHit.mcuId,
        trigPin: trigHit.pinId,
        echoPin: echoHit.pinId,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const irBindings: SolvedCircuit['irBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'ir_sensor') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const outHit = findConnectedMcuPin(getPinNet(comp.id, 'OUT'));
    if (outHit) {
      irBindings.push({
        sensorId: comp.id,
        mcuId: outHit.mcuId,
        outPin: outHit.pinId,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const i2cBindings: SolvedCircuit['i2cBindings'] = [];
  for (const comp of components) {
    if (
      comp.type !== 'oled_ssd1306' &&
      comp.type !== 'mpu6050' &&
      comp.type !== 'lcd_16x2' &&
      comp.type !== 'lcd_20x4' &&
      comp.type !== 'bme280'
    ) {
      continue;
    }
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const sdaHit = findConnectedMcuPin(getPinNet(comp.id, 'SDA'));
    const sclHit = findConnectedMcuPin(getPinNet(comp.id, 'SCL'));
    if (sdaHit && sclHit && sdaHit.mcuId === sclHit.mcuId && sdaHit.pinId !== sclHit.pinId) {
      i2cBindings.push({
        deviceId: comp.id,
        deviceType: comp.type,
        mcuId: sdaHit.mcuId,
        address:
          comp.type === 'oled_ssd1306'
            ? 0x3c
            : comp.type === 'lcd_16x2' || comp.type === 'lcd_20x4'
              ? 0x27
              : comp.type === 'bme280'
                ? 0x76
                : 0x68,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const neopixelBindings: SolvedCircuit['neopixelBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'neopixel') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const dinHit = findConnectedMcuPin(getPinNet(comp.id, 'DIN'));
    if (dinHit) {
      neopixelBindings.push({
        stripId: comp.id,
        mcuId: dinHit.mcuId,
        dinPin: dinHit.pinId,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const spiBindings: SolvedCircuit['spiBindings'] = [];
  for (const comp of components) {
    if (
      comp.type !== 'microsd_module' &&
      comp.type !== 'nrf24_radio' &&
      comp.type !== 'max7219_matrix' &&
      comp.type !== 'tft_ili9341' &&
      comp.type !== 'rfid_mfrc522'
    ) {
      continue;
    }
    const vccPinName = comp.type === 'rfid_mfrc522' ? '3V3' : 'VCC';
    const vccNet = getPinNet(comp.id, vccPinName);
    const gndNet = getPinNet(comp.id, 'GND');
    const mosiPinName = comp.type === 'max7219_matrix' ? 'DIN' : 'MOSI';
    const sckPinName = comp.type === 'max7219_matrix' ? 'CLK' : 'SCK';
    const csPinName = comp.type === 'nrf24_radio' ? 'CSN' : 'CS';
    const mosiHit = findConnectedMcuPin(getPinNet(comp.id, mosiPinName));
    const misoHit = comp.type === 'max7219_matrix' ? null : findConnectedMcuPin(getPinNet(comp.id, 'MISO'));
    const sckHit = findConnectedMcuPin(getPinNet(comp.id, sckPinName));
    const csHit = findConnectedMcuPin(getPinNet(comp.id, csPinName));
    const dcHit = comp.type === 'tft_ili9341' ? findConnectedMcuPin(getPinNet(comp.id, 'DC')) : null;
    const mcuId = mosiHit?.mcuId ?? misoHit?.mcuId ?? sckHit?.mcuId ?? csHit?.mcuId;
    if (
      mcuId &&
      sckHit?.mcuId === mcuId &&
      (mosiHit?.mcuId === mcuId || misoHit?.mcuId === mcuId)
    ) {
      spiBindings.push({
        deviceId: comp.id,
        deviceType: comp.type,
        mcuId,
        csPin: csHit?.mcuId === mcuId ? csHit.pinId : '',
        ...(dcHit?.mcuId === mcuId ? { dcPin: dcHit.pinId } : {}),
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  let uartLinks: SolvedCircuit['uartLinks'];
  if (!hasRelays) {
    uartLinks = base.uartLinks.map((u) => ({ ...u }));
  } else {
    uartLinks = [];
    const mcuComps = components.filter((c) => COMPONENT_CATALOG[c.type].isMcu);
    for (const srcMcu of mcuComps) {
      const srcPairs = UART_PAIRS[srcMcu.type] ?? [];
      for (const sp of srcPairs) {
        const txNet = getPinNet(srcMcu.id, sp.tx);
        for (const dstMcu of mcuComps) {
          if (dstMcu.id === srcMcu.id) continue;
          const dstPairs = UART_PAIRS[dstMcu.type] ?? [];
          for (const dp of dstPairs) {
            if (getPinNet(dstMcu.id, dp.rx) === txNet) {
              uartLinks.push({
                fromMcuId: srcMcu.id,
                fromTxPin: sp.tx,
                toMcuId: dstMcu.id,
                toRxPin: dp.rx,
              });
            }
          }
        }
      }
    }
  }

  const stepperBindings: SolvedCircuit['stepperBindings'] = [];
  const steppers = components.filter((c) => c.type === 'stepper_nema17');
  for (const drv of components) {
    if (drv.type !== 'a4988') continue;
    const gndNet = getPinNet(drv.id, 'GND');
    const vddOk = isPoweredPair(getPinNet(drv.id, 'VDD'), gndNet);
    const vmotOk = isPoweredPair(getPinNet(drv.id, 'VMOT'), gndNet);
    const stepHit = findConnectedMcuPin(getPinNet(drv.id, 'STEP'));
    const dirHit = findConnectedMcuPin(getPinNet(drv.id, 'DIR'));
    const enHit = findConnectedMcuPin(getPinNet(drv.id, 'EN'));
    const mcuId = stepHit?.mcuId ?? dirHit?.mcuId ?? enHit?.mcuId;

    const n1a = getPinNet(drv.id, '1A');
    const n1b = getPinNet(drv.id, '1B');
    const motor = steppers.find(
      (m) =>
        getPinNet(m.id, 'A+') === n1a ||
        getPinNet(m.id, 'A-') === n1b ||
        getPinNet(m.id, 'B+') === getPinNet(drv.id, '2A'),
    );
    stepperBindings.push({
      driverId: drv.id,
      motorId: motor?.id,
      mcuId,
      stepPin: stepHit && stepHit.mcuId === mcuId ? stepHit.pinId : undefined,
      dirPin: dirHit && dirHit.mcuId === mcuId ? dirHit.pinId : undefined,
      enPin: enHit && enHit.mcuId === mcuId ? enHit.pinId : undefined,
      powered: vddOk && vmotOk,
    });
  }

  const dht22Bindings: SolvedCircuit['dht22Bindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'dht22' && comp.type !== 'dht11') continue;
    const powered = isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'));
    const dataHit = findConnectedMcuPin(getPinNet(comp.id, 'DATA'));
    if (dataHit) {
      const rawT = comp.props?.temperatureC ?? 24;
      const rawH = comp.props?.humidityPct ?? 55;
      const vals = comp.type === 'dht11' ? quantizeDht11(rawT, rawH) : { temperatureC: rawT, humidityPct: rawH };
      dht22Bindings.push({
        sensorId: comp.id,
        mcuId: dataHit.mcuId,
        dataPin: dataHit.pinId,
        temperatureC: vals.temperatureC,
        humidityPct: vals.humidityPct,
        powered,
      });
    }
  }

  // Solve 7-segment 1-digit & 4-digit displays, standalone DC motors, and electrolytic capacitor reverse polarity
  const sevenSegStates: Record<string, number[]> = {};
  const dcMotorSpeeds: Record<string, number> = {};
  const SEG_PINS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'] as const;
  for (const comp of components) {
    if (comp.type === 'seven_seg_1') {
      const comV = effectiveSource(getPinNet(comp.id, 'COM'))?.voltage;
      let mask = 0;
      if (comV !== undefined) {
        SEG_PINS.forEach((p, bit) => {
          const v = effectiveSource(getPinNet(comp.id, p))?.voltage;
          if (v !== undefined && v - comV >= 1.6) mask |= 1 << bit;
        });
      }
      sevenSegStates[comp.id] = [mask];
    } else if (comp.type === 'seven_seg_4') {
      let segMask = 0;
      SEG_PINS.forEach((p, bit) => {
        const v = effectiveSource(getPinNet(comp.id, p))?.voltage;
        if (v !== undefined && v >= 1.8) segMask |= 1 << bit;
      });
      sevenSegStates[comp.id] = ['D1', 'D2', 'D3', 'D4'].map((dPin) => {
        const dv = effectiveSource(getPinNet(comp.id, dPin))?.voltage;
        return dv !== undefined && dv <= 0.8 ? segMask : 0;
      });
    } else if (comp.type === 'dc_motor') {
      const vPlus = effectiveSource(getPinNet(comp.id, 'M+'))?.voltage;
      const vMinus = effectiveSource(getPinNet(comp.id, 'M-'))?.voltage;
      if (vPlus !== undefined && vMinus !== undefined) {
        const dv = vPlus - vMinus;
        dcMotorSpeeds[comp.id] = Math.abs(dv) >= 0.8 ? Math.max(-1, Math.min(1, dv / 5.0)) : 0;
      } else {
        dcMotorSpeeds[comp.id] = 0;
      }
    } else if (comp.type === 'capacitor' && (comp.props?.capacitorKind ?? 'electrolytic') === 'electrolytic') {
      const v1 = effectiveSource(getPinNet(comp.id, 'P1'))?.voltage;
      const v2 = effectiveSource(getPinNet(comp.id, 'P2'))?.voltage;
      if (v1 !== undefined && v2 !== undefined && v1 - v2 < -0.3) {
        faults.push({
          id: `cap-rev-${comp.id}`,
          severity: 'error',
          kind: 'reverse_polarity',
          componentId: comp.id,
          message: `Polaridade invertida no capacitor eletrolítico ${comp.label} (${(v1 - v2).toFixed(2)}V)!`,
          explanation: `O terminal negativo (−) de ${comp.label} está em potencial maior que o terminal positivo (+).`,
          suggestedAction: 'Inverta os fios nos pinos + e − ou altere o tipo para Capacitor Cerâmico no Inspetor.',
          targets: [comp.id],
        });
      }
    }
  }

  const driveToServoDeg = (drive?: McuPinDrive, fallbackDeg = 90): number => {
    if (!drive || !drive.outputActive) return fallbackDeg;
    if (drive.pulseWidthUs >= 400 && drive.pulseWidthUs <= 2600) {
      const norm = Math.max(0, Math.min(1, (drive.pulseWidthUs - 544) / (2400 - 544)));
      return norm * 180;
    }
    return Math.max(0, Math.min(1, drive.duty)) * 180;
  };

  const armAngles: SolvedCircuit['armAngles'] = {};
  for (const comp of components) {
    if (comp.type !== 'robot_arm_3dof') continue;
    const powered = isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'));
    const baseHit = findConnectedMcuPin(getPinNet(comp.id, 'BASE'));
    const shoulderHit = findConnectedMcuPin(getPinNet(comp.id, 'SHOULDER'));
    const elbowHit = findConnectedMcuPin(getPinNet(comp.id, 'ELBOW'));
    const gripHit = findConnectedMcuPin(getPinNet(comp.id, 'GRIP'));
    const touchHit = findConnectedMcuPin(getPinNet(comp.id, 'TOUCH'));
    armAngles[comp.id] = {
      baseDeg: powered ? driveToServoDeg(baseHit?.drive, 90) : 90,
      shoulderDeg: powered ? driveToServoDeg(shoulderHit?.drive, 90) : 90,
      elbowDeg: powered ? driveToServoDeg(elbowHit?.drive, 90) : 90,
      gripDeg: powered ? driveToServoDeg(gripHit?.drive, 90) : 90,
      powered,
      ...(touchHit ? { touchMcuId: touchHit.mcuId, touchPin: touchHit.pinId } : {}),
    };
  }

  // Estimate total circuit current draw (mA) vs supply capacity
  let totalLoadMa = 0;
  let maxSupplyMa = 0;

  for (const comp of components) {
    if (comp.type === 'arduino_uno' || comp.type === 'arduino_nano') {
      totalLoadMa += 35;
      maxSupplyMa += 500;
    } else if (comp.type === 'arduino_mega') {
      totalLoadMa += 60;
      maxSupplyMa += 500;
    } else if (comp.type === 'rpi_pico') {
      totalLoadMa += 25;
      maxSupplyMa += 500;
    } else if (comp.type === 'rpi_pico_w') {
      totalLoadMa += 55;
      maxSupplyMa += 500;
    } else if (comp.type === 'esp32_devkit' || comp.type === 'esp32_s3') {
      totalLoadMa += 80;
      maxSupplyMa += 500;
    } else if (comp.type === 'rpi_sbc') {
      totalLoadMa += 350;
      maxSupplyMa += 1500;
    } else if (comp.type === 'battery_5v') {
      maxSupplyMa += 1000;
    } else if (comp.type === 'battery_lipo') {
      maxSupplyMa += 2000;
    } else if (comp.type === 'regulator_7805' && activeRegulators.has(comp.id)) {
      maxSupplyMa += 1000;
    } else if (comp.type === 'regulator_ams1117' && activeRegulators.has(comp.id)) {
      maxSupplyMa += 800;
    } else if (comp.type === 'led') {
      totalLoadMa += ledStates[comp.id]?.currentMa ?? 0;
    } else if (comp.type === 'servo' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 180;
    } else if (comp.type === 'relay_5v' && relayStates[comp.id]) {
      totalLoadMa += 70;
    } else if (comp.type === 'relay_2ch') {
      const ch = relay2ChStates[comp.id];
      if (ch) totalLoadMa += (ch[0] ? 70 : 0) + (ch[1] ? 70 : 0);
    } else if (comp.type === 'dc_motor') {
      const spd = Math.abs(dcMotorSpeeds[comp.id] ?? 0);
      if (spd > 0) totalLoadMa += 140 + spd * 220;
    } else if (comp.type === 'tb6612fng' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 40;
    } else if (comp.type === 'neopixel' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 60;
    } else if (
      (comp.type === 'robot_chassis' || comp.type === 'l298n_module') &&
      isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))
    ) {
      if (motorLoad) {
        const readDrive = (mcuId?: string, pins?: Record<string, string>) => {
          if (!mcuId || !pins) return { left: 0, right: 0 };
          const drv = mcuOutputs[mcuId] ?? {};
          const hi = (p?: string) => (p ? Boolean(drv[p]?.high) : false);
          const duty = (p?: string) => (p ? (drv[p]?.duty ?? 1) : 1);
          return computeHBridgeDrive(hi(pins.in1), hi(pins.in2), duty(pins.ena), hi(pins.in3), hi(pins.in4), duty(pins.enb));
        };
        if (comp.type === 'robot_chassis' && robotBindings.chassisId === comp.id) {
          const vSup = robotBindings.supplyVoltage ?? 5.0;
          const cmd = readDrive(robotBindings.mcuId, robotBindings.pins);
          const iMa =
            (computeDcMotorCurrentA(cmd.left, vSup, motorLoad.left) +
              computeDcMotorCurrentA(cmd.right, vSup, motorLoad.right)) *
            1000;
          totalLoadMa += 50 + iMa;
        } else if (comp.type === 'l298n_module') {
          const b = l298nBindings.find((x) => x.moduleId === comp.id);
          if (b) {
            const cmd = readDrive(b.mcuId, b.pins);
            const iMa =
              (computeDcMotorCurrentA(cmd.left, b.supplyVoltage, motorLoad.left) +
                computeDcMotorCurrentA(cmd.right, b.supplyVoltage, motorLoad.right)) *
              1000;
            totalLoadMa += 36 + iMa;
          } else {
            totalLoadMa += 250;
          }
        } else {
          totalLoadMa += 250;
        }
      } else {
        totalLoadMa += 250;
      }
    } else if (comp.type === 'robot_arm_3dof' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 320;
    } else if (comp.type === 'a4988' && isPoweredPair(getPinNet(comp.id, 'VMOT'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 350;
    } else if (
      (comp.type === 'oled_ssd1306' ||
        comp.type === 'lcd_16x2' ||
        comp.type === 'dht22' ||
        comp.type === 'mpu6050' ||
        comp.type === 'hcsr04' ||
        comp.type === 'ir_sensor' ||
        comp.type === 'microsd_module' ||
        comp.type === 'nrf24_radio') &&
      isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))
    ) {
      totalLoadMa +=
        comp.type === 'microsd_module' ? 45 : comp.type === 'lcd_16x2' ? 25 : comp.type === 'oled_ssd1306' ? 20 : 15;
    }
  }

  const overloaded = maxSupplyMa > 0 && totalLoadMa > maxSupplyMa;
  if (overloaded) {
    faults.push({
      id: 'power-overload',
      severity: 'warning',
      kind: 'power_overload',
      message: `Sobrecarga de corrente: consumo estimado ${Math.round(totalLoadMa)} mA excede capacidade das fontes (${maxSupplyMa} mA).`,
      explanation: `A demanda total (${Math.round(totalLoadMa)} mA) supera a capacidade das fontes (${maxSupplyMa} mA).`,
      suggestedAction: 'Adicione uma bateria auxiliar ou regulador 7805 para os atuadores de maior consumo.',
      targets: components.filter((c) => c.type === 'servo' || c.type === 'robot_chassis' || c.type === 'a4988').map((c) => c.id),
    });
  }

  // Optional battery voltage sag / brownout modeling under heavy load or motor stall peaks (C4)
  let effectiveSupplyV: number | undefined;
  let brownout = false;
  if (options?.batterySagEnabled) {
    const batComp = components.find((c) => c.type === 'battery_lipo' || c.type === 'battery_5v');
    const nominalV =
      batComp?.type === 'battery_lipo'
        ? (batComp.props?.batteryVoltage ?? 7.4)
        : batComp?.type === 'battery_5v'
          ? 5.0
          : (robotBindings.supplyVoltage ?? 5.0);
    const rInt = batComp?.type === 'battery_lipo' ? 0.55 : 0.75;
    const sag = computeBatteryLoadedVoltage(nominalV, totalLoadMa, rInt);
    effectiveSupplyV = Number(sag.effectiveVoltage.toFixed(2));
    brownout = sag.brownout;
    if (robotBindings.supplyVoltage !== undefined) {
      robotBindings.supplyVoltage = Math.min(robotBindings.supplyVoltage, effectiveSupplyV);
    }
    if (brownout) {
      faults.push({
        id: 'battery-brownout',
        severity: 'warning',
        kind: 'brownout',
        componentId: batComp?.id,
        message: `Queda de tensão (Brownout): alimentação caiu para ${effectiveSupplyV.toFixed(2)}V sob carga de ${Math.round(totalLoadMa)} mA!`,
        explanation: `A resistência interna da bateria provocou queda de ${sag.sagV.toFixed(2)}V durante pico de corrente/stall.`,
        suggestedAction: 'Reduza o torque/carga nos motores, adicione capacitor de desacoplamento ou use fonte/LiPo de maior capacidade.',
        targets: batComp ? [batComp.id] : [],
      });
    }
  }

  const halted = faults.some(
    (f) => f.kind === 'short_circuit' || f.kind === 'overvoltage' || f.kind === 'reverse_polarity',
  );

  const componentPowerW = computeComponentPowerW({
    components,
    halted,
    getPinNet,
    netVoltages,
    effectiveSource,
    ledStates,
    buzzerFreqs,
    relayStates,
    activeRegulators,
    mcuOutputs,
    robotBindings,
    l298nBindings,
    servoBindings,
    stepperBindings,
    armAngles,
    motorLoad,
  });

  return {
    faults,
    halted,
    netVoltages,
    ledStates,
    servoAngles,
    buzzerFreqs,
    mcuInputs,
    robotBindings,
    hcsr04Bindings,
    irBindings,
    servoBindings,
    i2cBindings,
    neopixelBindings,
    relayStates,
    relay2ChStates,
    l298nBindings,
    spiBindings,
    sevenSegStates,
    dcMotorSpeeds,
    uartLinks,
    stepperBindings,
    dht22Bindings,
    armAngles,
    powerBudget: {
      totalLoadMa: Math.round(totalLoadMa),
      maxSupplyMa,
      overloaded,
      ...(effectiveSupplyV !== undefined ? { effectiveSupplyV, brownout } : {}),
    },
    componentPowerW,
  };
}
