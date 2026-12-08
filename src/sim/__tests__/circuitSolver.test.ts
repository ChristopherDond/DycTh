import { describe, expect, it } from 'vitest';
import { PlacedComponent, WireConnection } from '../../catalog/components';
import { solveCircuit } from '../circuitSolver';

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
});
