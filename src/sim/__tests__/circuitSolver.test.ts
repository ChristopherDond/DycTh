import { describe, expect, it } from 'vitest';
import { PlacedComponent, WireConnection } from '../../catalog/components';
import { ADVANCED_PROJECTS, STARTER_PROJECTS } from '../../projects/projectStore';
import { snapComponentToBreadboards } from '../../scene/breadboardSnap';
import { clearCircuitSolverCache, measureCircuitNodes, solveCircuit, solveCircuitUncached } from '../circuitSolver';

describe('solveCircuit (netlist & safety solver)', () => {
  it('computes realistic LED brightness through breadboard strips and 220 ohm resistor', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'bb', type: 'breadboard', label: 'Breadboard', position: [0.1, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.1, 0.01, 0], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED1', position: [0.12, 0.01, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'bb', toPinId: '5a', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bb', fromPinId: '5e', toComponentId: 'r1', toPinId: 'P1', color: '#f59e0b' },
      { id: 'w3', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'bb', toPinId: '10a', color: '#f59e0b' },
      { id: 'w4', fromComponentId: 'bb', fromPinId: '10e', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      { id: 'w5', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'bb', toPinId: 'tn_10', color: '#111827' },
      { id: 'w6', fromComponentId: 'bb', fromPinId: 'tn_1', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ];

    const solved = solveCircuit(components, wires, {
      uno: { D13: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 0, freqHz: 0 } },
    });

    expect(solved.faults).toHaveLength(0);
    expect(solved.halted).toBe(false);
    expect(solved.ledStates.led1.burnedOut).toBe(false);
    // (5 - 2) / 220 = ~13.6 mA
    expect(solved.ledStates.led1.currentMa).toBeCloseTo(13.6, 0);
    expect(solved.ledStates.led1.brightness).toBeGreaterThan(0.7);
  });

  it('burns out LED with overcurrent fault when connected to 5V without resistor', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'led1', type: 'led', label: 'LED1', position: [0.1, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'led1', toPinId: 'K', color: '#111827' },
    ];

    const solved = solveCircuit(components, wires, {
      uno: { D13: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 0, freqHz: 0 } },
    });

    expect(solved.ledStates.led1.burnedOut).toBe(true);
    expect(solved.faults.some((f) => f.kind === 'led_overcurrent')).toBe(true);
  });

  it('detects direct short circuit (5V <-> GND) and halts simulation', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'uno', toPinId: 'GND', color: '#ef4444' },
    ];

    const solved = solveCircuit(components, wires);
    expect(solved.halted).toBe(true);
    expect(solved.faults.some((f) => f.kind === 'short_circuit')).toBe(true);
  });

  it('detects overvoltage when 5V is wired into a 3.3V Pico GPIO', () => {
    const components: PlacedComponent[] = [
      { id: 'pico', type: 'rpi_pico', label: 'Pico', position: [0, 0, 0], rotationY: 0 },
      { id: 'bat', type: 'battery_5v', label: '5V', position: [0.1, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'pico', toPinId: 'GP14', color: '#ef4444' },
    ];

    const solved = solveCircuit(components, wires);
    expect(solved.halted).toBe(true);
    expect(solved.faults.some((f) => f.kind === 'overvoltage')).toBe(true);
  });

  it('feeds pressed pushbutton and potentiometer wiper voltage back into MCU inputs', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'btn', type: 'button', label: 'Btn', position: [0.1, 0, 0], rotationY: 0, props: { pressed: true } },
      { id: 'pot', type: 'potentiometer', label: 'Pot', position: [0.15, 0, 0], rotationY: 0, props: { potValue: 0.7 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'btn', toPinId: 'A', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'btn', fromPinId: 'B', toComponentId: 'uno', toPinId: 'D2', color: '#3b82f6' },
      { id: 'w3', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'pot', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w4', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'pot', toPinId: 'GND', color: '#111827' },
      { id: 'w5', fromComponentId: 'pot', fromPinId: 'WIPER', toComponentId: 'uno', toPinId: 'A0', color: '#22c55e' },
    ];

    const solved = solveCircuit(components, wires);
    expect(solved.faults).toHaveLength(0);
    expect(solved.mcuInputs.uno.D2.high).toBe(true);
    expect(solved.mcuInputs.uno.A0.voltage).toBeCloseTo(3.5, 2);
  });

  it('solves LED + resistor snapped onto breadboard without extra component wires', () => {
    const bb: PlacedComponent = {
      id: 'bb',
      type: 'breadboard',
      label: 'Breadboard',
      position: [0.06, 0, 0.02],
      rotationY: 0,
    };
    const rBase: PlacedComponent = {
      id: 'r1',
      type: 'resistor',
      label: 'R1',
      position: [0, 0, 0],
      rotationY: 0,
      props: { resistanceOhm: 220 },
    };
    const ledBase: PlacedComponent = {
      id: 'led1',
      type: 'led',
      label: 'LED1',
      position: [0, 0, 0],
      rotationY: 0,
    };

    // Snap resistor to cols 5..9 row c, LED to cols 9..10 row d (sharing strip 9 top)
    const rSnap = snapComponentToBreadboards(rBase, [0.0175, 0.0114], [bb]);
    const ledSnap = snapComponentToBreadboards(ledBase, [0.030, 0.0146], [bb]);
    expect(rSnap.contacts.map((c) => c.breadboardPinId)).toEqual(['5c', '9c']);
    expect(ledSnap.contacts.map((c) => c.breadboardPinId)).toEqual(['9d', '10d']);

    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [-0.09, 0, 0.02], rotationY: 0 },
      bb,
      { ...rBase, position: rSnap.position },
      { ...ledBase, position: ledSnap.position },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'bb', toPinId: '5a', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bb', fromPinId: '10a', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ];

    const solved = solveCircuit(components, wires, {
      uno: { D13: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 0, freqHz: 0 } },
    });

    expect(solved.faults).toHaveLength(0);
    expect(solved.ledStates.led1.burnedOut).toBe(false);
    expect(solved.ledStates.led1.currentMa).toBeCloseTo(13.6, 0);
    expect(solved.ledStates.led1.brightness).toBeGreaterThan(0.7);
  });

  it('resolves servoBindings and robotBindings.supplyVoltage from powered circuit nets', () => {
    const components: PlacedComponent[] = [
      { id: 'pico', type: 'rpi_pico', label: 'Pico', position: [0, 0, 0], rotationY: 0 },
      { id: 'chassis', type: 'robot_chassis', label: 'Chassi', position: [0.1, 0, 0], rotationY: 0 },
      { id: 'srv', type: 'servo', label: 'Servo', position: [0.2, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'pico', fromPinId: '3V3', toComponentId: 'chassis', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'pico', fromPinId: 'GND', toComponentId: 'chassis', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'pico', fromPinId: 'GP2', toComponentId: 'chassis', toPinId: 'IN1', color: '#3b82f6' },
      { id: 'w4', fromComponentId: 'pico', fromPinId: '3V3', toComponentId: 'srv', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w5', fromComponentId: 'pico', fromPinId: 'GND', toComponentId: 'srv', toPinId: 'GND', color: '#111827' },
      { id: 'w6', fromComponentId: 'pico', fromPinId: 'GP15', toComponentId: 'srv', toPinId: 'SIG', color: '#eab308' },
    ];

    const solved = solveCircuit(components, wires, {
      pico: {
        GP15: { outputActive: true, high: false, voltage: 0.25, duty: 0.075, pulseWidthUs: 1472, freqHz: 50 },
      },
    });

    expect(solved.faults).toHaveLength(0);
    expect(solved.robotBindings.supplyVoltage).toBeCloseTo(3.3, 2);
    expect(solved.servoBindings).toEqual([
      { servoId: 'srv', mcuId: 'pico', sigPin: 'GP15', powered: true },
    ]);
    expect(solved.servoAngles.srv).toBeCloseTo(90, 0);
  });

  it('switches relay COM between NC and NO, solves LDR ADC voltage, and measures nodes with multimeter', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'rel', type: 'relay_5v', label: 'Relé', position: [0.1, 0, 0], rotationY: 0 },
      { id: 'ldr1', type: 'ldr', label: 'LDR', position: [0.15, 0, 0], rotationY: 0, props: { lightLevel: 0.8 } },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.2, 0, 0], rotationY: 0, props: { resistanceOhm: 470 } },
      { id: 'led_no', type: 'led', label: 'LED NO', position: [0.25, 0, 0], rotationY: 0 },
      { id: 'oled', type: 'oled_ssd1306', label: 'OLED', position: [0.3, 0, 0], rotationY: 0 },
      { id: 'neo', type: 'neopixel', label: 'NeoPixel', position: [0.35, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'rel', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'rel', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'uno', fromPinId: 'D7', toComponentId: 'rel', toPinId: 'IN', color: '#3b82f6' },
      { id: 'w4', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'rel', toPinId: 'COM', color: '#ef4444' },
      { id: 'w5', fromComponentId: 'rel', fromPinId: 'NO', toComponentId: 'r1', toPinId: 'P1', color: '#f59e0b' },
      { id: 'w6', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led_no', toPinId: 'A', color: '#ef4444' },
      { id: 'w7', fromComponentId: 'led_no', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
      // LDR
      { id: 'w8', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'ldr1', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w9', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'ldr1', toPinId: 'GND', color: '#111827' },
      { id: 'w10', fromComponentId: 'ldr1', fromPinId: 'AO', toComponentId: 'uno', toPinId: 'A0', color: '#22c55e' },
      // OLED I2C
      { id: 'w11', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'oled', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w12', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'oled', toPinId: 'GND', color: '#111827' },
      { id: 'w13', fromComponentId: 'uno', fromPinId: 'A4', toComponentId: 'oled', toPinId: 'SDA', color: '#3b82f6' },
      { id: 'w14', fromComponentId: 'uno', fromPinId: 'A5', toComponentId: 'oled', toPinId: 'SCL', color: '#eab308' },
      // NeoPixel
      { id: 'w15', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'neo', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w16', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'neo', toPinId: 'GND', color: '#111827' },
      { id: 'w17', fromComponentId: 'uno', fromPinId: 'D6', toComponentId: 'neo', toPinId: 'DIN', color: '#a855f7' },
    ];

    const offRelay = solveCircuit(components, wires, {
      uno: { D7: { outputActive: true, high: false, voltage: 0, duty: 0, pulseWidthUs: 0, freqHz: 0 } },
    });
    expect(offRelay.relayStates.rel).toBe(false);
    expect(offRelay.ledStates.led_no.brightness).toBe(0);
    expect(offRelay.mcuInputs.uno.A0.voltage).toBeCloseTo(4.0, 2);
    expect(offRelay.i2cBindings).toEqual([
      { deviceId: 'oled', deviceType: 'oled_ssd1306', mcuId: 'uno', address: 0x3c, powered: true },
    ]);
    expect(offRelay.neopixelBindings).toEqual([
      { stripId: 'neo', mcuId: 'uno', dinPin: 'D6', powered: true },
    ]);

    const onRelay = solveCircuit(components, wires, {
      uno: { D7: { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 0 } },
    });
    expect(onRelay.relayStates.rel).toBe(true);
    expect(onRelay.ledStates.led_no.brightness).toBeGreaterThan(0.3);

    const meter = measureCircuitNodes(components, wires, {}, 'r1:P1', 'r1:P2');
    expect(meter.resistanceOhm).toBe(470);
    expect(meter.continuity).toBe(false);

    const cont = measureCircuitNodes(components, wires, {}, 'uno:5V', 'ldr1:VCC');
    expect(cont.continuity).toBe(true);
    expect(cont.voltageDiff).toBeCloseTo(0, 2);
  });

  it('regulates LiPo 7.4V/11.1V via 7805 to 5V, detects reverse polarity and direct LiPo overvoltage (E6)', () => {
    const components: PlacedComponent[] = [
      { id: 'lipo', type: 'battery_lipo', label: 'LiPo 2S', position: [0, 0, 0], rotationY: 0, props: { batteryVoltage: 7.4 } },
      { id: 'reg', type: 'regulator_7805', label: '7805', position: [0.08, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.14, 0, 0], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED1', position: [0.18, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'lipo', fromPinId: 'VCC', toComponentId: 'reg', toPinId: 'IN', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'lipo', fromPinId: 'GND', toComponentId: 'reg', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'reg', fromPinId: 'OUT', toComponentId: 'r1', toPinId: 'P1', color: '#ef4444' },
      { id: 'w4', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#f59e0b' },
      { id: 'w5', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'lipo', toPinId: 'GND', color: '#111827' },
    ];

    const solved = solveCircuit(components, wires);
    expect(solved.faults).toEqual([]);
    expect(solved.halted).toBe(false);
    expect(solved.ledStates.led1.currentMa).toBeCloseTo(13.6, 0);
    expect(solved.powerBudget.maxSupplyMa).toBeGreaterThanOrEqual(2000);

    // Reverse polarity on 7805 (IN -> GND, GND -> +7.4V)
    const revWires: WireConnection[] = [
      { id: 'r1', fromComponentId: 'lipo', fromPinId: 'GND', toComponentId: 'reg', toPinId: 'IN', color: '#111827' },
      { id: 'r2', fromComponentId: 'lipo', fromPinId: 'VCC', toComponentId: 'reg', toPinId: 'GND', color: '#ef4444' },
    ];
    const revSolved = solveCircuit([components[0], components[1]], revWires);
    expect(revSolved.halted).toBe(true);
    expect(revSolved.faults.some((f) => f.kind === 'reverse_polarity')).toBe(true);

    // Direct 11.1V LiPo into 5V OLED triggers overvoltage
    const ovSolved = solveCircuit(
      [
        { id: 'lipo3', type: 'battery_lipo', label: 'LiPo 3S', position: [0, 0, 0], rotationY: 0, props: { batteryVoltage: 11.1 } },
        { id: 'oled', type: 'oled_ssd1306', label: 'OLED', position: [0.1, 0, 0], rotationY: 0 },
      ],
      [
        { id: 'o1', fromComponentId: 'lipo3', fromPinId: 'VCC', toComponentId: 'oled', toPinId: 'VCC', color: '#ef4444' },
        { id: 'o2', fromComponentId: 'lipo3', fromPinId: 'GND', toComponentId: 'oled', toPinId: 'GND', color: '#111827' },
      ],
    );
    expect(ovSolved.halted).toBe(true);
    expect(ovSolved.faults.some((f) => f.kind === 'overvoltage')).toBe(true);
  });

  it('resolves SPI bindings, inter-board UART TX<->RX links, and power overload warnings (E6)', () => {
    const components: PlacedComponent[] = [
      { id: 'rpi', type: 'rpi_sbc', label: 'RPi', position: [0, 0, 0], rotationY: 0 },
      { id: 'nano', type: 'arduino_nano', label: 'Nano', position: [0.12, 0, 0], rotationY: 0 },
      { id: 'sd', type: 'microsd_module', label: 'MicroSD', position: [0.2, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      // SPI MicroSD -> RPi
      { id: 's1', fromComponentId: 'rpi', fromPinId: '3V3', toComponentId: 'sd', toPinId: 'VCC', color: '#ef4444' },
      { id: 's2', fromComponentId: 'rpi', fromPinId: 'GND', toComponentId: 'sd', toPinId: 'GND', color: '#111827' },
      { id: 's3', fromComponentId: 'rpi', fromPinId: 'GPIO10', toComponentId: 'sd', toPinId: 'MOSI', color: '#3b82f6' },
      { id: 's4', fromComponentId: 'rpi', fromPinId: 'GPIO9', toComponentId: 'sd', toPinId: 'MISO', color: '#22c55e' },
      { id: 's5', fromComponentId: 'rpi', fromPinId: 'GPIO11', toComponentId: 'sd', toPinId: 'SCK', color: '#eab308' },
      { id: 's6', fromComponentId: 'rpi', fromPinId: 'GPIO8', toComponentId: 'sd', toPinId: 'CS', color: '#a855f7' },
      // Inter-board UART: RPi TXD(GPIO14) -> Nano RX(D0) and Nano TX(D1) -> RPi RXD(GPIO15)
      { id: 'u1', fromComponentId: 'rpi', fromPinId: 'GPIO14', toComponentId: 'nano', toPinId: 'D0', color: '#06b6d4' },
      { id: 'u2', fromComponentId: 'nano', fromPinId: 'D1', toComponentId: 'rpi', toPinId: 'GPIO15', color: '#f97316' },
    ];

    const solved = solveCircuit(components, wires);
    expect(solved.spiBindings).toEqual([
      { deviceId: 'sd', deviceType: 'microsd_module', mcuId: 'rpi', csPin: 'GPIO8', powered: true },
    ]);
    expect(solved.uartLinks).toEqual([
      { fromMcuId: 'rpi', fromTxPin: 'GPIO14', toMcuId: 'nano', toRxPin: 'D0' },
      { fromMcuId: 'nano', fromTxPin: 'D1', toMcuId: 'rpi', toRxPin: 'GPIO15' },
    ]);

    // Overload test: 4 powered servos (4*180 = 720mA + 35mA Uno = 755mA > 500mA USB supply)
    const overloadComps: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `srv${i}`,
        type: 'servo' as const,
        label: `Servo ${i}`,
        position: [0.05 * i, 0, 0.1] as [number, number, number],
        rotationY: 0,
      })),
    ];
    const overloadWires: WireConnection[] = Array.from({ length: 4 }, (_, i) => [
      { id: `v${i}`, fromComponentId: 'uno', fromPinId: '5V', toComponentId: `srv${i}`, toPinId: 'VCC', color: '#ef4444' },
      { id: `g${i}`, fromComponentId: 'uno', fromPinId: 'GND', toComponentId: `srv${i}`, toPinId: 'GND', color: '#111827' },
    ]).flat();
    const ovLoad = solveCircuit(overloadComps, overloadWires);
    expect(ovLoad.powerBudget.overloaded).toBe(true);
    expect(ovLoad.faults.some((f) => f.kind === 'power_overload')).toBe(true);
  });

  it('produces identical results with cached graph vs uncached solve across starter & advanced projects', () => {
    clearCircuitSolverCache();
    const activeOutputs = {
      uno: {
        D13: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 0, freqHz: 0 },
        D9: { outputActive: true, high: false, voltage: 0.4, duty: 0.08, pulseWidthUs: 1500, freqHz: 50 },
        D7: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 0, freqHz: 0 },
      },
      mega: {
        D9: { outputActive: true, high: false, voltage: 0.5, duty: 0.1, pulseWidthUs: 1800, freqHz: 50 },
        D22: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 10, freqHz: 500 },
      },
      nano: {
        D13: { outputActive: true, high: true, voltage: 5.0, duty: 1, pulseWidthUs: 0, freqHz: 0 },
      },
      pico: {
        GP15: { outputActive: true, high: true, voltage: 3.3, duty: 1, pulseWidthUs: 0, freqHz: 0 },
      },
      esp: {
        G4: { outputActive: true, high: true, voltage: 3.3, duty: 0.5, pulseWidthUs: 0, freqHz: 1000 },
      },
    };

    for (const proj of [...STARTER_PROJECTS, ...ADVANCED_PROJECTS]) {
      // Prime cache, then verify second cached hit and dynamic mcuOutputs match uncached exactly
      const firstCached = solveCircuit(proj.components, proj.wires, {});
      const secondCached = solveCircuit(proj.components, proj.wires, activeOutputs);
      const uncachedIdle = solveCircuitUncached(proj.components, proj.wires, {});
      const uncachedActive = solveCircuitUncached(proj.components, proj.wires, activeOutputs);

      expect(firstCached).toEqual(uncachedIdle);
      expect(secondCached).toEqual(uncachedActive);
    }
  });

  it('invalidates or preserves solver cache accurately on prop updates, relays, and button presses', () => {
    clearCircuitSolverCache();
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'btn', type: 'button', label: 'Btn', position: [0.05, 0, 0], rotationY: 0, props: { pressed: false } },
      { id: 'pot', type: 'potentiometer', label: 'Pot', position: [0.1, 0, 0], rotationY: 0, props: { potValue: 0.2 } },
      { id: 'rel', type: 'relay_5v', label: 'Relé', position: [0.15, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.2, 0, 0], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED', position: [0.25, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'btn', toPinId: 'A', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'btn', fromPinId: 'B', toComponentId: 'uno', toPinId: 'D2', color: '#3b82f6' },
      { id: 'w3', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'pot', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w4', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'pot', toPinId: 'GND', color: '#111827' },
      { id: 'w5', fromComponentId: 'pot', fromPinId: 'WIPER', toComponentId: 'uno', toPinId: 'A0', color: '#22c55e' },
      { id: 'w6', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'rel', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w7', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'rel', toPinId: 'GND', color: '#111827' },
      { id: 'w8', fromComponentId: 'uno', fromPinId: 'D7', toComponentId: 'rel', toPinId: 'IN', color: '#eab308' },
      { id: 'w9', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'rel', toPinId: 'COM', color: '#ef4444' },
      { id: 'w10', fromComponentId: 'rel', fromPinId: 'NO', toComponentId: 'r1', toPinId: 'P1', color: '#f59e0b' },
      { id: 'w11', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      { id: 'w12', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ];

    const mcuOff = { uno: { D7: { outputActive: true, high: false, voltage: 0, duty: 0, pulseWidthUs: 0, freqHz: 0 } } };
    const mcuOn = { uno: { D7: { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 0 } } };

    expect(solveCircuit(components, wires, mcuOff)).toEqual(solveCircuitUncached(components, wires, mcuOff));
    expect(solveCircuit(components, wires, mcuOn)).toEqual(solveCircuitUncached(components, wires, mcuOn));

    // Update potValue & press button (including new array with modified props)
    const updated = components.map((c) =>
      c.id === 'pot'
        ? { ...c, props: { ...c.props, potValue: 0.9 } }
        : c.id === 'btn'
          ? { ...c, props: { ...c.props, pressed: true } }
          : c,
    );
    const resUpdated = solveCircuit(updated, wires, mcuOn);
    expect(resUpdated).toEqual(solveCircuitUncached(updated, wires, mcuOn));
    expect(resUpdated.mcuInputs.uno.D2.high).toBe(true);
    expect(resUpdated.mcuInputs.uno.A0.voltage).toBeCloseTo(4.5, 2);
  });
});
