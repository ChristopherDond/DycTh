import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { computePinXray } from '../pinXray';
import type { SabotageFault } from '../sabotage';
import type { SimTelemetry } from '../simBridge';

function makeTelemetry(overrides: Partial<SimTelemetry> = {}): SimTelemetry {
  return {
    running: true,
    timeScale: 1,
    stalled: false,
    stalledMessage: null,
    realTimeFactor: 1,
    slowSimulationWarning: false,
    lostSimTimeMs: 0,
    motors: { left: 0, right: 0 },
    faults: [],
    halted: false,
    ledStates: {},
    servoAngles: {},
    buzzerFreqs: {},
    mcuOutputs: {},
    robotBindings: {},
    hcsr04Bindings: [],
    irBindings: [],
    servoBindings: [],
    i2cBindings: [],
    neopixelBindings: [],
    spiBindings: [],
    uartLinks: [],
    powerBudget: { totalLoadMa: 0, maxSupplyMa: 500, overloaded: false },
    rfPacketCount: 0,
    relayStates: {},
    l298nMotors: {},
    oledBuffers: {},
    lcdDisplays: {},
    stepperAngles: {},
    armAngles: {},
    neopixelColors: {},
    pwmHistory: {},
    iotLogs: [],
    mqttWsUrl: '',
    mqttWsConnected: false,
    mqttWsStatus: 'disconnected',
    mqttWsError: null,
    mqttPrefix: '',
    distanceM: null,
    serialLogs: [],
    physicalLinkKind: null,
    physicalLinkStatus: 'disconnected',
    physicalLinkError: null,
    physicalLinkMode: 'mirror',
    physicalLinkTargetMcuId: null,
    thermalStates: {},
    ambientTempC: 25,
    error: null,
    ...overrides,
  };
}

describe('computePinXray', () => {
  it('returns null for unknown component or unknown pin', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
    ];
    const telemetry = makeTelemetry();
    expect(computePinXray({ componentId: 'missing', pinId: 'D13' }, components, [], telemetry)).toBeNull();
    expect(computePinXray({ componentId: 'uno', pinId: 'NO_SUCH_PIN' }, components, [], telemetry)).toBeNull();
  });

  it('reports power rails, GND, and floating pins accurately', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Arduino Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'lipo', type: 'battery_lipo', label: 'LiPo 2S', position: [0.1, 0, 0], rotationY: 0, props: { batteryVoltage: 7.4 } },
      { id: 'bb', type: 'breadboard', label: 'Protoboard', position: [0.2, 0, 0], rotationY: 0 },
    ];
    const telemetry = makeTelemetry();

    const p5v = computePinXray({ componentId: 'uno', pinId: '5V' }, components, [], telemetry);
    expect(p5v).toMatchObject({
      componentLabel: 'Arduino Uno',
      pinId: '5V',
      role: 'power_5v',
      voltageV: 5,
      logicState: 'HIGH',
      pwmDutyPct: null,
      activeFunction: '5V',
    });

    const p3v3 = computePinXray({ componentId: 'uno', pinId: '3V3' }, components, [], telemetry);
    expect(p3v3).toMatchObject({ voltageV: 3.3, logicState: 'HIGH', activeFunction: '3.3V' });

    const gnd = computePinXray({ componentId: 'uno', pinId: 'GND' }, components, [], telemetry);
    expect(gnd).toMatchObject({ voltageV: 0, logicState: 'LOW', currentMa: null, activeFunction: 'GND' });

    const vbat = computePinXray({ componentId: 'lipo', pinId: 'VCC' }, components, [], telemetry);
    expect(vbat).toMatchObject({ voltageV: 7.4, logicState: 'HIGH', activeFunction: 'VBAT' });

    const floatingGpio = computePinXray({ componentId: 'uno', pinId: 'D7' }, components, [], telemetry);
    expect(floatingGpio).toMatchObject({
      voltageV: null,
      currentMa: null,
      logicState: 'FLOATING',
      pwmDutyPct: null,
      activeFunction: 'GPIO',
    });

    const floatingHole = computePinXray({ componentId: 'bb', pinId: '1a' }, components, [], telemetry);
    expect(floatingHole).toMatchObject({
      voltageV: null,
      currentMa: null,
      logicState: 'FLOATING',
      pwmDutyPct: null,
      activeFunction: null,
    });
  });

  it('detects MCU digital HIGH, LOW, and PWM duty cycle on both MCU pin and connected breadboard hole', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'bb', type: 'breadboard', label: 'Protoboard', position: [0.1, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'bb', toPinId: '5a', color: '#38bdf8' },
    ];
    const telemetry = makeTelemetry({
      mcuOutputs: {
        uno: {
          D13: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 0, freqHz: 0 },
          D12: { outputActive: true, high: false, voltage: 0, duty: 0, pulseWidthUs: 0, freqHz: 0 },
          D9: { outputActive: true, high: true, voltage: 3.0, duty: 0.6, pulseWidthUs: 1200, freqHz: 490 },
        },
      },
    });

    const d13 = computePinXray({ componentId: 'uno', pinId: 'D13' }, components, wires, telemetry);
    expect(d13).toMatchObject({ voltageV: 5, logicState: 'HIGH', pwmDutyPct: null, activeFunction: 'GPIO' });

    const d12 = computePinXray({ componentId: 'uno', pinId: 'D12' }, components, wires, telemetry);
    expect(d12).toMatchObject({ voltageV: 0, logicState: 'LOW', pwmDutyPct: null, activeFunction: 'GPIO' });

    const d9 = computePinXray({ componentId: 'uno', pinId: 'D9' }, components, wires, telemetry);
    expect(d9).toMatchObject({ voltageV: 3.0, logicState: 'PWM', pwmDutyPct: 60, activeFunction: 'PWM' });

    // Breadboard hole 5e shares column 5 top strip with 5a -> sees D9 PWM state!
    const hole5e = computePinXray({ componentId: 'bb', pinId: '5e' }, components, wires, telemetry);
    expect(hole5e).toMatchObject({ voltageV: 3.0, logicState: 'PWM', pwmDutyPct: 60, activeFunction: 'PWM' });
  });

  it('applies 3.3V vs 5V logic voltage thresholds for analog/passive inputs', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'esp', type: 'esp32_devkit', label: 'ESP32', position: [0.15, 0, 0], rotationY: 0 },
      { id: 'pot5', type: 'potentiometer', label: 'Pot5', position: [0.05, 0, 0.1], rotationY: 0, props: { potValue: 0.36 } }, // 1.8V on 5V
      { id: 'pot3', type: 'potentiometer', label: 'Pot3', position: [0.2, 0, 0.1], rotationY: 0, props: { potValue: 0.55 } }, // ~1.815V on 3.3V
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'pot5', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'pot5', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'pot5', fromPinId: 'WIPER', toComponentId: 'uno', toPinId: 'A0', color: '#22c55e' },
      { id: 'w4', fromComponentId: 'esp', fromPinId: '3V3', toComponentId: 'pot3', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w5', fromComponentId: 'esp', fromPinId: 'GND', toComponentId: 'pot3', toPinId: 'GND', color: '#111827' },
      { id: 'w6', fromComponentId: 'pot3', fromPinId: 'WIPER', toComponentId: 'esp', toPinId: 'G32', color: '#22c55e' },
    ];
    const telemetry = makeTelemetry();

    // 1.8V on 5V Uno is between 0.8V and 2.0V -> FLOATING
    const unoA0 = computePinXray({ componentId: 'uno', pinId: 'A0' }, components, wires, telemetry);
    expect(unoA0?.voltageV).toBeCloseTo(1.8, 2);
    expect(unoA0?.logicState).toBe('FLOATING');
    expect(unoA0?.activeFunction).toBe('ADC');

    // ~1.815V on 3.3V ESP32 is >= 1.65V -> HIGH
    const espG32 = computePinXray({ componentId: 'esp', pinId: 'G32' }, components, wires, telemetry);
    expect(espG32?.voltageV).toBeCloseTo(1.815, 2);
    expect(espG32?.logicState).toBe('HIGH');
    expect(espG32?.activeFunction).toBe('ADC');
  });

  it('estimates current for LEDs, resistors, and thermal power-dissipating components', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.1, 0, 0], rotationY: 0, props: { resistanceOhm: 250 } },
      { id: 'led1', type: 'led', label: 'LED1', position: [0.15, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'r1', toPinId: 'P1', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      { id: 'w4', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ];
    const telemetry = makeTelemetry({
      ledStates: { led1: { brightness: 0.85, currentMa: 13.64, burnedOut: false } },
      thermalStates: {
        uno: { tempC: 39, powerW: 0.175, rThEff: 80, tMaxC: 85, overheating: false },
      },
    });

    const ledA = computePinXray({ componentId: 'led1', pinId: 'A' }, components, wires, telemetry);
    expect(ledA?.currentMa).toBeCloseTo(13.64, 2);

    // Resistor between 5V and GND: 5V / 250Ω = 20 mA
    const r1P1 = computePinXray({ componentId: 'r1', pinId: 'P1' }, components, wires, telemetry);
    expect(r1P1?.voltageV).toBe(5);
    expect(r1P1?.currentMa).toBeCloseTo(20, 2);

    // Thermal fallback on Uno 5V rail: 0.175W / 5V = 35 mA; GND stays null
    const uno5v = computePinXray({ componentId: 'uno', pinId: '5V' }, components, wires, telemetry);
    expect(uno5v?.currentMa).toBeCloseTo(35, 2);
    const unoGnd = computePinXray({ componentId: 'uno', pinId: 'GND' }, components, wires, telemetry);
    expect(unoGnd?.currentMa).toBeNull();
  });

  it('derives activeFunction for I2C, SPI, UART, Servo, NeoPixel, HC-SR04, IR, and Robot Motor bindings', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'uno2', type: 'arduino_uno', label: 'Uno2', position: [0.2, 0, 0], rotationY: 0 },
      { id: 'oled', type: 'oled_ssd1306', label: 'OLED', position: [0.1, 0, 0.1], rotationY: 0 },
      { id: 'bb', type: 'breadboard', label: 'BB', position: [-0.15, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w-sda', fromComponentId: 'uno', fromPinId: 'A4', toComponentId: 'bb', toPinId: '2a', color: '#38bdf8' },
      { id: 'w-oled', fromComponentId: 'bb', fromPinId: '2e', toComponentId: 'oled', toPinId: 'SDA', color: '#38bdf8' },
    ];

    // Without active I2C bindings, Uno A4 is ADC
    const noI2c = computePinXray({ componentId: 'uno', pinId: 'A4' }, components, wires, makeTelemetry());
    expect(noI2c?.activeFunction).toBe('ADC');

    const activeTelemetry = makeTelemetry({
      i2cBindings: [{ deviceId: 'oled', deviceType: 'oled_ssd1306', mcuId: 'uno', address: 0x3c, powered: true }],
      spiBindings: [{ deviceId: 'sd1', deviceType: 'microsd_module', mcuId: 'uno', csPin: 'D4', powered: true }],
      uartLinks: [{ fromMcuId: 'uno', fromTxPin: 'D1', toMcuId: 'uno2', toRxPin: 'D0' }],
      servoBindings: [{ servoId: 'srv1', mcuId: 'uno', sigPin: 'D9', powered: true }],
      neopixelBindings: [{ stripId: 'np1', mcuId: 'uno', dinPin: 'D6', powered: true }],
      hcsr04Bindings: [{ sensorId: 'us1', mcuId: 'uno', trigPin: 'D7', echoPin: 'D8', powered: true }],
      irBindings: [{ sensorId: 'ir1', mcuId: 'uno', outPin: 'D2', powered: true }],
      robotBindings: { chassisId: 'bot', mcuId: 'uno', supplyVoltage: 7.4, pins: { in1: 'D5' } },
    });

    // Active I2C overrides ADC on Uno A4 and propagates to breadboard hole 2c + OLED SDA
    expect(computePinXray({ componentId: 'uno', pinId: 'A4' }, components, wires, activeTelemetry)?.activeFunction).toBe('I2C');
    expect(computePinXray({ componentId: 'bb', pinId: '2c' }, components, wires, activeTelemetry)?.activeFunction).toBe('I2C');
    expect(computePinXray({ componentId: 'oled', pinId: 'SDA' }, components, wires, activeTelemetry)?.activeFunction).toBe('I2C');

    // SPI on D11 (MOSI) and custom csPin D4
    expect(computePinXray({ componentId: 'uno', pinId: 'D11' }, components, wires, activeTelemetry)?.activeFunction).toBe('SPI');
    expect(computePinXray({ componentId: 'uno', pinId: 'D4' }, components, wires, activeTelemetry)?.activeFunction).toBe('SPI');

    // UART on linked TX/RX
    expect(computePinXray({ componentId: 'uno', pinId: 'D1' }, components, wires, activeTelemetry)?.activeFunction).toBe('UART');
    expect(computePinXray({ componentId: 'uno2', pinId: 'D0' }, components, wires, activeTelemetry)?.activeFunction).toBe('UART');

    // Servo, NeoPixel, HC-SR04, IR, Motor
    expect(computePinXray({ componentId: 'uno', pinId: 'D9' }, components, wires, activeTelemetry)?.activeFunction).toBe('PWM / Servo');
    expect(computePinXray({ componentId: 'uno', pinId: 'D6' }, components, wires, activeTelemetry)?.activeFunction).toBe('NeoPixel');
    expect(computePinXray({ componentId: 'uno', pinId: 'D7' }, components, wires, activeTelemetry)?.activeFunction).toBe('HC-SR04');
    expect(computePinXray({ componentId: 'uno', pinId: 'D2' }, components, wires, activeTelemetry)?.activeFunction).toBe('IR');
    expect(computePinXray({ componentId: 'uno', pinId: 'D5' }, components, wires, activeTelemetry)?.activeFunction).toBe('Motor');
  });

  it('respects teacher sabotage broken_wire so downstream pin reads FLOATING', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'bb', type: 'breadboard', label: 'Protoboard', position: [0.1, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w-feed', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'bb', toPinId: '10a', color: '#ef4444' },
    ];
    const telemetry = makeTelemetry();

    // Without sabotage: breadboard 10e reads 5V HIGH
    const healthy = computePinXray({ componentId: 'bb', pinId: '10e' }, components, wires, telemetry);
    expect(healthy?.voltageV).toBe(5);
    expect(healthy?.logicState).toBe('HIGH');

    // With broken_wire sabotage: breadboard 10e reads FLOATING (null V)
    const sabotage: SabotageFault[] = [{ id: 'sab-1', kind: 'broken_wire', wireId: 'w-feed' }];
    const broken = computePinXray({ componentId: 'bb', pinId: '10e' }, components, wires, telemetry, sabotage);
    expect(broken?.voltageV).toBeNull();
    expect(broken?.logicState).toBe('FLOATING');
  });
});
