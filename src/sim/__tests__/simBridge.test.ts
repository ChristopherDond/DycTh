import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { FIRMWARE_PRESETS } from '../presets';
import { SimBridge, type SimTelemetry, type WorkerLike } from '../simBridge';
import type { SimTickSnapshot, SimWorkerInMessage, SimWorkerOutMessage } from '../simWorker';

class MockWorker implements WorkerLike {
  public onmessage: ((event: MessageEvent<SimWorkerOutMessage>) => void) | null = null;
  public onerror: ((event: ErrorEvent) => unknown) | null = null;
  public sent: SimWorkerInMessage[] = [];
  public terminated = false;

  postMessage(msg: SimWorkerInMessage) {
    this.sent.push(msg);
  }

  terminate() {
    this.terminated = true;
  }

  emit(msg: SimWorkerOutMessage) {
    this.onmessage?.({ data: msg } as MessageEvent<SimWorkerOutMessage>);
  }
}

function makeSnapshot(partial: Partial<SimTickSnapshot> = {}): SimTickSnapshot {
  return {
    faults: [],
    halted: false,
    ledStates: {},
    servoAngles: {},
    buzzerFreqs: {},
    mcuOutputs: {},
    motors: { left: 0, right: 0 },
    robotBindings: {},
    hcsr04Bindings: [],
    irBindings: [],
    servoBindings: [],
    i2cBindings: [],
    neopixelBindings: [],
    spiBindings: [],
    uartLinks: [],
    powerBudget: { totalLoadMa: 0, maxSupplyMa: 0, overloaded: false },
    rfPacketCount: 0,
    relayStates: {},
    l298nMotors: {},
    oledBuffers: {},
    lcdDisplays: {},
    stepperAngles: {},
    armAngles: {},
    neopixelColors: {},
    iotEvents: [],
    serialLines: [],
    diagnostics: [],
    thermalStates: {},
    ambientTempC: 25,
    ...partial,
  };
}

function makeTestCircuit(): { components: PlacedComponent[]; wires: WireConnection[] } {
  const blink = FIRMWARE_PRESETS.find((p) => p.id === 'uno-blink')!;
  return {
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [0, 0, 0],
        rotationY: 0,
        props: {
          firmwarePresetId: blink.id,
          code: blink.inoSource,
          hexOrBin: blink.hex,
          binaryFormat: 'hex',
        },
      },
      { id: 'pot1', type: 'potentiometer', label: 'Pot', position: [0.1, 0, 0], rotationY: 0, props: { potValue: 0.5 } },
      { id: 'led1', type: 'led', label: 'LED', position: [0.15, 0, 0], rotationY: 0, props: { color: '#ef4444' } },
    ],
    wires: [
      { id: 'w1', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
    ],
  };
}

describe('SimBridge (watchdog, StrictMode, cheap sync, real-time factor)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('recovers from a stalled worker via watchdog, terminates it, resyncs, and exposes stalled state', () => {
    vi.useFakeTimers();
    const workers: MockWorker[] = [];
    const updates: SimTelemetry[] = [];
    const bridge = new SimBridge(
      (t) => { updates.push(t); },
      { watchdogTimeoutMs: 2000, workerFactory: () => { const w = new MockWorker(); workers.push(w); return w; } },
    );

    const { components, wires } = makeTestCircuit();
    bridge.syncCircuit(components, wires, false);
    expect(workers).toHaveLength(1);
    workers[0].emit({ type: 'ready', snapshot: makeSnapshot() });

    bridge.setRunning(true);
    bridge.stepFrame(0.016, {}, {});
    expect(workers[0].sent.at(-1)?.type).toBe('tick');

    // Never respond -> watchdog fires at 2000ms
    vi.advanceTimersByTime(2000);

    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);
    expect(workers[1].terminated).toBe(false);
    // Recreated worker must receive full sync with binaries
    const resyncMsg = workers[1].sent.find((m) => m.type === 'syncCircuit');
    expect(resyncMsg?.type).toBe('syncCircuit');
    if (resyncMsg?.type === 'syncCircuit') {
      expect(resyncMsg.binaries && Object.keys(resyncMsg.binaries).length).toBe(1);
    }

    expect(bridge.running).toBe(false);
    expect(bridge.stalled).toBe(true);
    expect(bridge.stalledMessage).toBe('A simulação travou em Arduino Uno. Reiniciar?');
    expect(updates.at(-1)?.stalled).toBe(true);
    expect(updates.at(-1)?.stalledMessage).toBe('A simulação travou em Arduino Uno. Reiniciar?');

    // Reset clears stalled state
    bridge.reset();
    expect(bridge.stalled).toBe(false);
    expect(bridge.stalledMessage).toBeNull();
    expect(workers[1].sent.at(-1)?.type).toBe('reset');
    bridge.dispose();
  });

  it('survives React StrictMode dispose + remount by recreating worker and resending binaries', () => {
    const workers: MockWorker[] = [];
    const bridge = new SimBridge(undefined, {
      workerFactory: () => { const w = new MockWorker(); workers.push(w); return w; },
    });

    const { components, wires } = makeTestCircuit();
    bridge.syncCircuit(components, wires, false);
    expect(workers).toHaveLength(1);

    // StrictMode unmount
    bridge.dispose();
    expect(workers[0].terminated).toBe(true);

    // StrictMode remount calls syncCircuit again on same bridge
    bridge.syncCircuit(components, wires, false);
    expect(workers).toHaveLength(2);
    expect(workers[1].terminated).toBe(false);
    const syncMsgs = workers[1].sent.filter((m) => m.type === 'syncCircuit');
    expect(syncMsgs).toHaveLength(1);
    if (syncMsgs[0].type === 'syncCircuit') {
      expect(syncMsgs[0].binaries && Object.keys(syncMsgs[0].binaries).length).toBe(1);
    }
    bridge.dispose();
  });

  it('deduplicates binaries, sends updateProps for simple prop edits, and skips visual-only edits', () => {
    const workers: MockWorker[] = [];
    const bridge = new SimBridge(undefined, {
      workerFactory: () => { const w = new MockWorker(); workers.push(w); return w; },
    });
    const { components, wires } = makeTestCircuit();

    // 1. Initial sync transfers binary once and strips hexOrBin from component props
    bridge.syncCircuit(components, wires, false);
    expect(workers[0].sent).toHaveLength(1);
    const first = workers[0].sent[0];
    expect(first.type).toBe('syncCircuit');
    if (first.type === 'syncCircuit') {
      expect(Object.keys(first.binaries ?? {})).toHaveLength(1);
      expect(first.binaryRefs?.uno).toBeTruthy();
      expect(first.components[0].props?.hexOrBin).toBeUndefined();
    }

    // 2. Simple prop change (potValue) sends updateProps, NOT syncCircuit
    const potMoved = components.map((c) => (c.id === 'pot1' ? { ...c, props: { ...c.props, potValue: 0.8 } } : c));
    bridge.syncCircuit(potMoved, wires, false);
    expect(workers[0].sent).toHaveLength(2);
    expect(workers[0].sent[1]).toEqual({ type: 'updateProps', propsById: { pot1: { pressed: false, pressedKey: null, potValue: 0.8, lightLevel: undefined, resistanceOhm: undefined, batteryVoltage: undefined, temperatureC: undefined, humidityPct: undefined, tiltX: undefined, tiltZ: undefined } } });

    // 3. Visual/editor-only edits (Arduino .ino code edit, LED color, wire color/routeStyle, Uno position) send 0 messages
    const visualOnlyComps = potMoved.map((c) => {
      if (c.id === 'uno') return { ...c, position: [0.05, 0, 0] as [number, number, number], props: { ...c.props, code: '// edited' } };
      if (c.id === 'led1') return { ...c, props: { ...c.props, color: '#22c55e' } };
      return c;
    });
    const visualOnlyWires: WireConnection[] = wires.map((w) => ({ ...w, color: '#3b82f6', routeStyle: 'orthogonal' }));
    bridge.syncCircuit(visualOnlyComps, visualOnlyWires, false);
    expect(workers[0].sent).toHaveLength(2);

    // 4. Adding a wire sends syncCircuit WITHOUT re-transferring binary
    const extraWires: WireConnection[] = [
      ...visualOnlyWires,
      { id: 'w2', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ];
    bridge.syncCircuit(visualOnlyComps, extraWires, false);
    expect(workers[0].sent).toHaveLength(3);
    const third = workers[0].sent[2];
    expect(third.type).toBe('syncCircuit');
    if (third.type === 'syncCircuit') {
      expect(third.binaries).toBeUndefined();
      expect(third.binaryRefs?.uno).toBeTruthy();
    }
    bridge.dispose();
  });

  it('accounts for busy-frame time instead of dropping it and computes moving-window realTimeFactor', () => {
    const workers: MockWorker[] = [];
    let fakeNowMs = 0;
    const updates: SimTelemetry[] = [];
    const bridge = new SimBridge(
      (t) => { updates.push(t); },
      {
        watchdogTimeoutMs: 2000,
        now: () => fakeNowMs,
        workerFactory: () => { const w = new MockWorker(); workers.push(w); return w; },
      },
    );

    const { components, wires } = makeTestCircuit();
    bridge.syncCircuit(components, wires, false);
    bridge.setRunning(true);

    // Frame 1 (16ms): dispatches 16_000us
    bridge.stepFrame(0.016, {}, {});
    // Frame 2 (16ms) while busy: time is accumulated, not lost
    fakeNowMs += 16;
    bridge.stepFrame(0.016, {}, {});
    expect(bridge.droppedTickCount).toBe(1);
    expect(workers[0].sent.filter((m) => m.type === 'tick')).toHaveLength(1);

    // Worker finishes after 40ms
    fakeNowMs += 24; // fakeNowMs = 40
    workers[0].emit({ type: 'tickResult', simulatedUs: 16_000, snapshot: makeSnapshot() });

    // Frame 3 (16ms): dispatches accumulated 16ms + 16ms = 32_000us!
    bridge.stepFrame(0.016, {}, {});
    const ticks = workers[0].sent.filter((m) => m.type === 'tick');
    expect(ticks).toHaveLength(2);
    if (ticks[1].type === 'tick') {
      expect(ticks[1].durationUs).toBe(32_000);
    }

    // Simulate sustained 0.4x real-time throughput over 1000ms
    bridge.setRunning(false);
    fakeNowMs = 1000;
    bridge.setRunning(true);
    for (let i = 0; i < 25; i++) {
      bridge.stepFrame(0.016, {}, {});
      fakeNowMs += 40; // 16ms simulated per 40ms real -> 0.4x
      workers[0].emit({ type: 'tickResult', simulatedUs: 16_000, snapshot: makeSnapshot() });
    }
    expect(updates.at(-1)?.realTimeFactor).toBeCloseTo(0.4, 1);
    expect(updates.at(-1)?.slowSimulationWarning).toBe(true);

    // At timeScale = 0.25 running smoothly (0.25x real time), slow warning must stay false
    bridge.setTimeScale(0.25);
    for (let i = 0; i < 40; i++) {
      bridge.stepFrame(0.016, {}, {});
      fakeNowMs += 16;
      workers[0].emit({ type: 'tickResult', simulatedUs: 4_000, snapshot: makeSnapshot() });
    }
    expect(updates.at(-1)?.realTimeFactor).toBeCloseTo(0.25, 2);
    expect(updates.at(-1)?.slowSimulationWarning).toBe(false);

    // Sustained backlog overflow tracks lostSimTimeMs
    for (let i = 0; i < 5; i++) {
      bridge.stepFrame(0.1, {}, {});
    }
    expect(bridge.lostSimTimeMs).toBeGreaterThan(0);
    bridge.dispose();
  });

  it('keeps Rapier physics in strict lockstep with completed MCU worker ticks (zero drift)', () => {
    const workers: MockWorker[] = [];
    const bridge = new SimBridge(undefined, {
      watchdogTimeoutMs: 2000,
      workerFactory: () => { const w = new MockWorker(); workers.push(w); return w; },
    });

    const { components, wires } = makeTestCircuit();
    bridge.syncCircuit(components, wires, false);
    workers[0].emit({ type: 'ready', snapshot: makeSnapshot() });
    bridge.setRunning(true);

    // Worker is busy -> even across multiple render frames, physics must NOT advance
    bridge.stepFrame(1 / 60, {}, {});
    bridge.stepFrame(1 / 60, {}, {});
    expect(bridge.consumePhysicsSubsteps().steps).toBe(0);
    expect(bridge.getPendingPhysicsSec()).toBe(0);

    // Worker completes 16_667 us (~1/60 s) -> physics advances exactly 2 substeps at 120 Hz
    workers[0].emit({ type: 'tickResult', simulatedUs: 16_667, snapshot: makeSnapshot() });
    const plan = bridge.consumePhysicsSubsteps();
    expect(plan.steps).toBe(2);
    expect(plan.advancedSec).toBeCloseTo(1 / 60, 5);
    // Consuming again without a new worker tickResult must advance 0
    expect(bridge.consumePhysicsSubsteps().steps).toBe(0);

    // Halted snapshot does not accumulate physics time
    workers[0].emit({ type: 'tickResult', simulatedUs: 20_000, snapshot: makeSnapshot({ halted: true }) });
    expect(bridge.consumePhysicsSubsteps().steps).toBe(0);

    // Pausing or resetting clears any unconsumed physics remainder
    workers[0].emit({ type: 'tickResult', simulatedUs: 5_000, snapshot: makeSnapshot() });
    expect(bridge.getPendingPhysicsSec()).toBeCloseTo(0.005, 6);
    bridge.setRunning(false);
    expect(bridge.getPendingPhysicsSec()).toBe(0);

    bridge.dispose();
  });
});
