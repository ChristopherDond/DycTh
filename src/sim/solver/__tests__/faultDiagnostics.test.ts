import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../../catalog/components';
import { solveCircuitUncached } from '../../circuitSolver';

describe('Actionable CircuitFault diagnostics', () => {
  it('provides explanation, suggestedAction, and targets for LED overcurrent', () => {
    const components: PlacedComponent[] = [
      { id: 'bat1', type: 'battery_5v', label: 'Bat', position: [0, 0, 0], rotationY: 0 },
      { id: 'led1', type: 'led', label: 'LED1', position: [0.1, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat1', fromPinId: 'VCC', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bat1', fromPinId: 'GND', toComponentId: 'led1', toPinId: 'K', color: '#111827' },
    ];
    const solved = solveCircuitUncached(components, wires, {});
    const fault = solved.faults.find((f) => f.kind === 'led_overcurrent');
    expect(fault).toBeDefined();
    expect(fault!.explanation).toMatch(/35 mA/);
    expect(fault!.suggestedAction).toMatch(/220/);
    expect(fault!.targets).toContain('led1');
  });

  it('provides explanation, suggestedAction, and targets for short circuit and overvoltage', () => {
    const components: PlacedComponent[] = [
      { id: 'bat1', type: 'battery_5v', label: 'Bat', position: [0, 0, 0], rotationY: 0 },
      { id: 'pico1', type: 'rpi_pico', label: 'Pico', position: [0.1, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat1', fromPinId: 'VCC', toComponentId: 'pico1', toPinId: 'GP2', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bat1', fromPinId: 'VCC', toComponentId: 'bat1', toPinId: 'GND', color: '#111827' },
    ];
    const solved = solveCircuitUncached(components, wires, {});
    const shortFault = solved.faults.find((f) => f.kind === 'short_circuit');
    expect(shortFault?.explanation).toBeTruthy();
    expect(shortFault?.suggestedAction).toBeTruthy();
    expect(shortFault?.targets).toContain('bat1');

    const wiresOv: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat1', fromPinId: 'VCC', toComponentId: 'pico1', toPinId: 'GP2', color: '#ef4444' },
    ];
    const solvedOv = solveCircuitUncached(components, wiresOv, {});
    const ovFault = solvedOv.faults.find((f) => f.kind === 'overvoltage');
    expect(ovFault?.explanation).toMatch(/3\.6V/);
    expect(ovFault?.suggestedAction).toBeTruthy();
    expect(ovFault?.targets).toContain('pico1');
  });
});
