import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { solveCircuit } from '../circuitSolver';
import { I2cControllerBridge } from '../i2c/i2cBus';
import { Lcd1602Device } from '../i2c/lcd1602';
import { advanceA4988Stepper, createStepperState, sampleQuadratureEncoder } from '../stepper';

describe('A4988 Stepper, Quadrature Encoder, LCD 16x2 & Keypad 4x4 (E7)', () => {
  it('advances NEMA 17 stepper on STEP rising edges, respects DIR and EN, and integrates high-freq steps', () => {
    let st = createStepperState();
    // 5 rising edges forward (1.8 deg each = 9 deg)
    for (let i = 0; i < 5; i++) {
      st = advanceA4988Stepper(st, { powered: true, enabled: true, dirHigh: true, stepHigh: true, dtSec: 0.01 });
      st = advanceA4988Stepper(st, { powered: true, enabled: true, dirHigh: true, stepHigh: false, dtSec: 0.01 });
    }
    expect(st.steps).toBe(5);
    expect(st.angleDeg).toBeCloseTo(9.0, 4);

    // Disabled (EN HIGH -> enabled: false) holds position
    st = advanceA4988Stepper(st, { powered: true, enabled: false, dirHigh: true, stepHigh: true, dtSec: 0.01 });
    expect(st.steps).toBe(5);
    st = advanceA4988Stepper(st, { powered: true, enabled: false, dirHigh: true, stepHigh: false, dtSec: 0.01 });

    // Reverse high-frequency 100 Hz for 0.05s = -5 steps -> back to 0 deg
    st = advanceA4988Stepper(st, {
      powered: true,
      enabled: true,
      dirHigh: false,
      stepHigh: true,
      stepFreqHz: 100,
      dtSec: 0.05,
    });
    expect(st.steps).toBe(0);
    expect(st.angleDeg).toBeCloseTo(0, 4);
  });

  it('produces 2-bit Gray-code quadrature phases for wheel rotation', () => {
    const seq = [0, 1, 2, 3, 4].map((t) => {
      const r = sampleQuadratureEncoder((t / 20) * Math.PI * 2 + 0.001, 20);
      return `${r.a ? 1 : 0}${r.b ? 1 : 0}`;
    });
    expect(seq).toEqual(['00', '01', '11', '10', '00']);
  });

  it('decodes PCF8574 4-bit I2C nibbles into 16x2 LCD lines', () => {
    const bus = new I2cControllerBridge();
    const lcd = new Lcd1602Device(0x27);
    bus.registerDevice(lcd);

    const sendByte = (val: number, rs: boolean) => {
      const flags = (rs ? 0x01 : 0x00) | 0x08; // backlight on
      const hi = val & 0xf0;
      const lo = (val << 4) & 0xf0;
      for (const nib of [hi, lo]) {
        bus.start(0x27, false);
        bus.writeByte(nib | flags | 0x04); // EN high
        bus.writeByte(nib | flags); // EN low -> latch
        bus.stop();
      }
    };

    sendByte(0x01, false); // Clear
    for (const ch of 'DYCTH 3D') sendByte(ch.charCodeAt(0), true);
    sendByte(0xc0, false); // Row 1 col 0
    for (const ch of 'E7 READY') sendByte(ch.charCodeAt(0), true);

    const state = lcd.getState();
    expect(state.lines[0].trim()).toBe('DYCTH 3D');
    expect(state.lines[1].trim()).toBe('E7 READY');
    expect(state.backlight).toBe(true);
  });

  it('resolves keypad 4x4 matrix contacts, DHT22, LCD 16x2, A4988 stepper, and 3-DOF arm in circuitSolver', () => {
    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'kp', type: 'keypad_4x4', label: 'Keypad', position: [0.1, 0, 0], rotationY: 0, props: { pressedKey: '6' } },
      { id: 'dht', type: 'dht22', label: 'DHT22', position: [0.2, 0, 0], rotationY: 0, props: { temperatureC: 27.5, humidityPct: 62 } },
      { id: 'lcd', type: 'lcd_16x2', label: 'LCD', position: [0.3, 0, 0], rotationY: 0 },
      { id: 'arm', type: 'robot_arm_3dof', label: 'Arm', position: [0.4, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      // Keypad key '6' is Row 2, Col 3: 5V -> R2, C3 -> D2
      { id: 'k1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'kp', toPinId: 'R2', color: '#ef4444' },
      { id: 'k2', fromComponentId: 'kp', fromPinId: 'C3', toComponentId: 'uno', toPinId: 'D2', color: '#3b82f6' },
      // DHT22
      { id: 'd1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'dht', toPinId: 'VCC', color: '#ef4444' },
      { id: 'd2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'dht', toPinId: 'GND', color: '#111827' },
      { id: 'd3', fromComponentId: 'dht', fromPinId: 'DATA', toComponentId: 'uno', toPinId: 'D4', color: '#22c55e' },
      // LCD 16x2 I2C
      { id: 'l1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'lcd', toPinId: 'VCC', color: '#ef4444' },
      { id: 'l2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'lcd', toPinId: 'GND', color: '#111827' },
      { id: 'l3', fromComponentId: 'uno', fromPinId: 'A4', toComponentId: 'lcd', toPinId: 'SDA', color: '#3b82f6' },
      { id: 'l4', fromComponentId: 'uno', fromPinId: 'A5', toComponentId: 'lcd', toPinId: 'SCL', color: '#eab308' },
      // 3-DOF arm
      { id: 'a1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'arm', toPinId: 'VCC', color: '#ef4444' },
      { id: 'a2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'arm', toPinId: 'GND', color: '#111827' },
      { id: 'a3', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'arm', toPinId: 'BASE', color: '#eab308' },
      { id: 'a4', fromComponentId: 'uno', fromPinId: 'D10', toComponentId: 'arm', toPinId: 'GRIP', color: '#a855f7' },
    ];

    const solved = solveCircuit(components, wires, {
      uno: {
        D9: { outputActive: true, high: false, voltage: 0.5, duty: 0.1, pulseWidthUs: 2400, freqHz: 50 },
        D10: { outputActive: true, high: false, voltage: 0.2, duty: 0.03, pulseWidthUs: 544, freqHz: 50 },
      },
    });
    expect(solved.mcuInputs.uno.D2.high).toBe(true);
    expect(solved.dht22Bindings[0]).toMatchObject({ temperatureC: 27.5, humidityPct: 62, powered: true });
    expect(solved.i2cBindings).toEqual([
      { deviceId: 'lcd', deviceType: 'lcd_16x2', mcuId: 'uno', address: 0x27, powered: true },
    ]);
    expect(solved.armAngles.arm.baseDeg).toBeCloseTo(180, 0);
    expect(solved.armAngles.arm.gripDeg).toBeCloseTo(0, 0);
  });
});
