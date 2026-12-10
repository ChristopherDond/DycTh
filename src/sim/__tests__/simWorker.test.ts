import { describe, expect, it, vi } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { solveCircuit } from '../circuitSolver';
import type { McuRunner } from '../mcu/types';
import { FIRMWARE_PRESETS } from '../presets';
import { createSimWorkerRuntime, type SimWorkerOutMessage } from '../simWorker';

function createFakeRunner(): McuRunner & { stepCalls: number; resetCalls: number } {
  let toggle = false;
  return {
    boardType: 'arduino_uno',
    logicVoltage: 5.0,
    stepCalls: 0,
    resetCalls: 0,
    reset() {
      this.resetCalls += 1;
      toggle = false;
    },
    step() {
      this.stepCalls += 1;
      toggle = !toggle;
      return {
        pins: {
          D13: {
            outputActive: true,
            high: toggle,
            voltage: toggle ? 5 : 0,
            duty: toggle ? 1 : 0,
            pulseWidthUs: 0,
            freqHz: 0,
          },
        },
        serialLines: toggle ? ['TICK'] : [],
        diagnostics: [],
      };
    },
  };
}

describe('simWorker runtime', () => {
  it('resolves binaryRefs cache, handles updateProps without recreating runners, and calls solveCircuit once per tick', () => {
    const out: SimWorkerOutMessage[] = [];
    const solveSpy = vi.fn(solveCircuit);
    let createdRunners = 0;
    let fakeRunner = createFakeRunner();

    const runtime = createSimWorkerRuntime(
      (msg) => out.push(msg),
      {
        solveCircuit: solveSpy,
        createRunner: (_comp, payload) => {
          if (!payload) return null;
          createdRunners += 1;
          fakeRunner = createFakeRunner();
          return fakeRunner;
        },
      },
    );

    const components: PlacedComponent[] = [
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0, props: { binaryFormat: 'hex' } },
      { id: 'pot', type: 'potentiometer', label: 'Pot', position: [0.1, 0, 0], rotationY: 0, props: { potValue: 0.2 } },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.15, 0, 0], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED', position: [0.2, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'pot', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'pot', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'pot', fromPinId: 'WIPER', toComponentId: 'uno', toPinId: 'A0', color: '#22c55e' },
      { id: 'w4', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'r1', toPinId: 'P1', color: '#ef4444' },
      { id: 'w5', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#f59e0b' },
      { id: 'w6', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ];

    // 1. Sync with binary in binaries map + ref
    runtime.handleMessage({
      type: 'syncCircuit',
      components,
      wires,
      binaryRefs: { uno: 'ref_blink_v1' },
      binaries: { ref_blink_v1: ':00000001FF' },
    });
    expect(createdRunners).toBe(1);
    expect(runtime.getBinaryCacheSize()).toBe(1);
    expect(solveSpy).toHaveBeenCalledTimes(1);
    expect(out.at(-1)?.type).toBe('ready');

    // 2. Sync topology change WITHOUT resending binaries -> runner stays alive
    runtime.handleMessage({
      type: 'syncCircuit',
      components,
      wires: wires.slice(0, -1),
      binaryRefs: { uno: 'ref_blink_v1' },
    });
    expect(createdRunners).toBe(1);
    expect(solveSpy).toHaveBeenCalledTimes(2);

    // Restore full wires
    runtime.handleMessage({
      type: 'syncCircuit',
      components,
      wires,
      binaryRefs: { uno: 'ref_blink_v1' },
    });
    expect(solveSpy).toHaveBeenCalledTimes(3);

    // 3. updateProps updates potValue without recreating runner
    runtime.handleMessage({
      type: 'updateProps',
      propsById: { pot: { potValue: 0.8 } },
    });
    expect(createdRunners).toBe(1);
    expect(solveSpy).toHaveBeenCalledTimes(4);

    // 4. Active tick reuses lastSolved for preSolved and calls solveCircuit ONLY ONCE (in buildSnapshot)
    runtime.handleMessage({
      type: 'tick',
      durationUs: 16_000,
      distancesBySensorId: {},
      irBlackBySensorId: {},
    });
    expect(fakeRunner.stepCalls).toBe(1);
    expect(solveSpy).toHaveBeenCalledTimes(5);
    const tickMsg = out.at(-1);
    expect(tickMsg?.type).toBe('tickResult');
    if (tickMsg?.type === 'tickResult') {
      expect(tickMsg.simulatedUs).toBe(16_000);
      expect(tickMsg.snapshot.ledStates.led1.brightness).toBeGreaterThan(0.7);
      expect(tickMsg.snapshot.serialLines).toEqual(['TICK']);
    }

    // 5. Second tick also calls solveCircuit only once
    runtime.handleMessage({
      type: 'tick',
      durationUs: 16_000,
      distancesBySensorId: {},
      irBlackBySensorId: {},
    });
    expect(solveSpy).toHaveBeenCalledTimes(6);

    // 6. mqttPublish reuses lastSolved (0 extra solveCircuit calls)
    runtime.handleMessage({ type: 'mqttPublish', topic: 'test/t', payload: 'hi' });
    expect(solveSpy).toHaveBeenCalledTimes(6);

    // 7. Reset resets runner and clears mcuOutputs
    runtime.handleMessage({ type: 'reset' });
    expect(fakeRunner.resetCalls).toBe(1);
    expect(solveSpy).toHaveBeenCalledTimes(7);
    const resetMsg = out.at(-1);
    expect(resetMsg?.type).toBe('ready');
    if (resetMsg?.type === 'ready') {
      expect(resetMsg.snapshot.mcuOutputs).toEqual({});
    }

    // 8. Halted circuit (short circuit) skips MCU step and does 0 extra solveCircuit calls on tick
    runtime.handleMessage({
      type: 'syncCircuit',
      components: [components[0]],
      wires: [{ id: 'short', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'uno', toPinId: 'GND', color: '#ef4444' }],
      binaryRefs: { uno: 'ref_blink_v1' },
    });
    expect(solveSpy).toHaveBeenCalledTimes(8);
    runtime.handleMessage({
      type: 'tick',
      durationUs: 16_000,
      distancesBySensorId: {},
      irBlackBySensorId: {},
    });
    expect(solveSpy).toHaveBeenCalledTimes(8);
  });

  it('executes real AvrUnoRunner blink preset inside worker runtime', () => {
    const out: SimWorkerOutMessage[] = [];
    const runtime = createSimWorkerRuntime((msg) => out.push(msg));
    const blink = FIRMWARE_PRESETS.find((p) => p.id === 'uno-blink')!;

    runtime.handleMessage({
      type: 'syncCircuit',
      components: [
        {
          id: 'uno',
          type: 'arduino_uno',
          label: 'Uno',
          position: [0, 0, 0],
          rotationY: 0,
          props: { binaryFormat: 'hex' },
        },
      ],
      wires: [],
      binaryRefs: { uno: 'blink_hex' },
      binaries: { blink_hex: blink.hex },
    });

    const serials: string[] = [];
    for (let i = 0; i < 15; i++) {
      runtime.handleMessage({
        type: 'tick',
        durationUs: 20_000,
        distancesBySensorId: {},
        irBlackBySensorId: {},
      });
      const last = out.at(-1);
      if (last?.type === 'tickResult') {
        serials.push(...last.snapshot.serialLines);
      }
    }
    expect(serials).toContain('ON');
    expect(serials).toContain('OFF');
  });
});
