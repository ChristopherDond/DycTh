import { describe, expect, it, vi } from 'vitest';
import { BuzzerAudioEngine } from '../../audio/buzzerAudio';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { validateProject } from '../../projects/projectSchema';
import { createFigure8Track, createSCurveTrack, sampleTrackReflectance } from '../../scene/lineTrack';
import { createSeededRng } from '../../scene/arenaRealism';
import { evaluateChallenge, validateChallengeFile } from '../../tutorials/challenge';
import { INITIAL_TELEMETRY } from '../../hooks/useSimulationController';
import { measureCircuitNodes, solveCircuit } from '../circuitSolver';
import { computeBatteryLoadedVoltage } from '../hbridge';
import { EMPTY_INSTRUMENT_USAGE, type SabotageFault } from '../sabotage';
import { createSimWorkerRuntime, type SimWorkerOutMessage } from '../simWorker';
import {
  applyAdcImperfection,
  applyGyroDrift,
  ButtonBounceTracker,
  resolveWorkbenchRealism,
} from '../workbenchRealism';

const mkComp = (
  id: string,
  type: PlacedComponent['type'],
  props?: PlacedComponent['props'],
): PlacedComponent => ({
  id,
  type,
  label: id,
  position: [0, 0, 0],
  rotationY: 0,
  ...(props ? { props } : {}),
});

const mkWire = (
  id: string,
  fromComponentId: string,
  fromPinId: string,
  toComponentId: string,
  toPinId: string,
): WireConnection => ({
  id,
  fromComponentId,
  fromPinId,
  toComponentId,
  toPinId,
  color: '#ef4444',
});

describe('Phase C: Chaos Mode, Sabotage, Environment, Brownout, Freehand Track & Audio', () => {
  it('C1: ButtonBounceTracker, ADC Gaussian noise+offset, and MPU6050 gyro drift', () => {
    const cfg = { enabled: true, buttonBounceMs: 12, adcNoiseMv: 40, adcOffsetMv: 25, gyroDriftDegPerSec: 0.5, seed: 42 };
    expect(resolveWorkbenchRealism(cfg).enabled).toBe(true);

    // Bounce chatter during 12 ms window, then settles to true
    const tracker = new ButtonBounceTracker();
    expect(tracker.sample('btn1', false, 2, cfg)).toBe(false);
    const transitions: boolean[] = [];
    for (let i = 0; i < 10; i++) {
      transitions.push(tracker.sample('btn1', true, 2, cfg));
    }
    expect(transitions).toContain(true);
    expect(transitions).toContain(false); // bounced mid-window
    expect(transitions[transitions.length - 1]).toBe(true); // settled after > 12 ms

    // ADC noise + positive offset stays within [0, 5] and shifts mean above 2.5V
    const rng = createSeededRng(42);
    let sum = 0;
    const samples = 200;
    for (let i = 0; i < samples; i++) {
      const v = applyAdcImperfection(2.5, 5.0, rng, cfg);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(5.0);
      sum += v;
    }
    expect(sum / samples).toBeGreaterThan(2.51);

    // Disabled mode returns exact reading
    expect(applyAdcImperfection(2.5, 5.0, rng, { enabled: false })).toBe(2.5);

    // MPU6050 gyro drift increases linearly with elapsed seconds and caps at 25 deg/s
    const baseImu = { axG: 0, ayG: 0, azG: 1, gxDegS: 0, gyDegS: 0, gzDegS: 0 };
    const d10 = applyGyroDrift(baseImu, 10, cfg);
    expect(Math.abs(d10.gzDegS)).toBeCloseTo(5.0, 4);
    const d100 = applyGyroDrift(baseImu, 100, cfg);
    expect(Math.abs(d100.gzDegS)).toBeCloseTo(25.0, 4);
  });

  it('C2: Sabotage faults (broken wire, resistor drift, shorted pin, undervoltage) + required diagnostic instruments', () => {
    const comps: PlacedComponent[] = [
      mkComp('bat', 'battery_5v'),
      mkComp('r1', 'resistor', { resistanceOhm: 220 }),
      mkComp('led1', 'led'),
    ];
    const wires: WireConnection[] = [
      mkWire('w1', 'bat', 'VCC', 'r1', 'P1'),
      mkWire('w2', 'r1', 'P2', 'led1', 'A'),
      mkWire('w3', 'led1', 'K', 'bat', 'GND'),
    ];

    // Normal circuit lights LED cleanly
    const healthy = solveCircuit(comps, wires);
    expect(healthy.ledStates.led1.brightness).toBeGreaterThan(0.3);

    // 1. Broken wire sabotage -> open circuit (LED off, multimeter sees no continuity)
    const brokenFaults: SabotageFault[] = [{ id: 's1', kind: 'broken_wire', wireId: 'w2' }];
    const broken = solveCircuit(comps, wires, {}, undefined, { sabotageFaults: brokenFaults });
    expect(broken.ledStates.led1.brightness).toBe(0);
    const meterBroken = measureCircuitNodes(comps, wires, {}, 'r1:P2', 'led1:A', brokenFaults);
    expect(meterBroken.continuity).toBe(false);

    // 2. Resistor drift sabotage -> visual 220 ohm, actual 22000 ohm measured on multimeter
    const driftFaults: SabotageFault[] = [{ id: 's2', kind: 'resistor_drift', componentId: 'r1', actualOhm: 22000 }];
    const meterDrift = measureCircuitNodes(comps, wires, {}, 'r1:P1', 'r1:P2', driftFaults);
    expect(meterDrift.resistanceOhm).toBe(22000);

    // 3. Undervoltage sabotage -> 5V battery actually delivers 2.6V
    const uvFaults: SabotageFault[] = [{ id: 's3', kind: 'undervoltage', componentId: 'bat', actualVoltage: 2.6 }];
    const meterUv = measureCircuitNodes(comps, wires, {}, 'bat:VCC', 'bat:GND', uvFaults);
    expect(meterUv.voltageDiff).toBeCloseTo(2.6, 2);

    // 4. Shorted pin to GND sabotage -> LED anode pulled to 0V
    const shortFaults: SabotageFault[] = [{ id: 's4', kind: 'shorted_pin', componentId: 'led1', pinId: 'A', mode: 'gnd' }];
    const shorted = solveCircuit(comps, wires, {}, undefined, { sabotageFaults: shortFaults });
    expect(shorted.ledStates.led1.brightness).toBe(0);

    // Challenge validation with sabotageFaults + requiredInstruments
    const parsed = validateChallengeFile({
      schemaVersion: 1,
      title: 'Debug Sabotado',
      statement: 'Encontre o fio partido usando o multímetro.',
      sabotageFaults: brokenFaults,
      requiredInstruments: ['multimeter', 'oscilloscope'],
      project: {
        schemaVersion: 2,
        id: 'sabotage-demo',
        name: 'Sabotage Demo',
        description: 'Demo',
        viewMode: 'workbench',
        components: comps,
        wires,
      },
      criteria: [
        { id: 'c1', label: 'Sem falhas', check: { kind: 'noFaults' } },
        { id: 'c2', label: 'Usou multímetro', check: { kind: 'usedInstrument', instrument: 'multimeter' } },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const evalBefore = evaluateChallenge(parsed.challenge, {
      components: comps,
      wires,
      telemetry: INITIAL_TELEMETRY,
      instrumentUsage: EMPTY_INSTRUMENT_USAGE,
    });
    expect(evalBefore.allPassed).toBe(false);
    expect(evalBefore.missingInstruments).toEqual(['multimeter', 'oscilloscope']);

    const evalAfter = evaluateChallenge(parsed.challenge, {
      components: comps,
      wires,
      telemetry: INITIAL_TELEMETRY,
      instrumentUsage: { multimeter: true, oscilloscope: true, logic_analyzer: false },
    });
    expect(evalAfter.allPassed).toBe(true);
    expect(evalAfter.instrumentsSatisfied).toBe(true);
  });

  it('C4: battery voltage sag / brownout under stall load and freehand custom line-follower tracks', () => {
    const sagLight = computeBatteryLoadedVoltage(5.0, 200, 0.75);
    expect(sagLight.brownout).toBe(false);
    expect(sagLight.effectiveVoltage).toBeCloseTo(4.85, 2);

    const sagStall = computeBatteryLoadedVoltage(5.0, 1500, 0.75);
    expect(sagStall.brownout).toBe(true);
    expect(sagStall.effectiveVoltage).toBeLessThan(4.2);

    // Solver brownout integration when batterySagEnabled is active under stalled robot_chassis
    const comps: PlacedComponent[] = [
      mkComp('uno', 'arduino_uno'),
      mkComp('bat', 'battery_5v'),
      mkComp('chassis', 'robot_chassis'),
    ];
    const wires: WireConnection[] = [
      mkWire('w1', 'bat', 'VCC', 'chassis', 'VCC'),
      mkWire('w2', 'bat', 'GND', 'chassis', 'GND'),
      mkWire('w3', 'uno', 'D5', 'chassis', 'IN1'),
      mkWire('w4', 'uno', 'D6', 'chassis', 'IN2'),
      mkWire('w5', 'uno', 'D9', 'chassis', 'IN3'),
      mkWire('w6', 'uno', 'D10', 'chassis', 'IN4'),
    ];
    const driveHigh = { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 0 };
    const driveLow = { outputActive: true, high: false, voltage: 0, duty: 0, pulseWidthUs: 0, freqHz: 0 };
    const solved = solveCircuit(
      comps,
      wires,
      { uno: { D5: driveHigh, D6: driveLow, D9: driveHigh, D10: driveLow } },
      { left: 1.0, right: 1.0 },
      { batterySagEnabled: true },
    );
    expect(solved.powerBudget.brownout).toBe(true);
    expect(solved.powerBudget.effectiveSupplyV).toBeLessThan(4.2);
    expect(solved.faults.some((f) => f.kind === 'brownout')).toBe(true);

    // Custom freehand line track reflectance + presets + Zod schema validation
    const customStraight = {
      points: [
        [0, -1],
        [0, 1],
      ] as Array<[number, number]>,
      lineWidthM: 0.08,
      closed: false,
    };
    expect(sampleTrackReflectance(0, 0, customStraight)).toBe(0);
    expect(sampleTrackReflectance(0.5, 0, customStraight)).toBe(1);

    const fig8 = createFigure8Track();
    expect(sampleTrackReflectance(0, 0, fig8)).toBe(0);
    const scurve = createSCurveTrack();
    expect(scurve.points.length).toBeGreaterThan(10);

    const validProj = validateProject({
      schemaVersion: 2,
      id: 'phase-c-proj',
      name: 'Phase C Project',
      description: 'Validates customLineTrack and workbenchRealism',
      viewMode: 'line-track',
      components: [],
      wires: [],
      workbenchRealism: { enabled: true, buttonBounceMs: 14, adcNoiseMv: 30, adcOffsetMv: -10, gyroDriftDegPerSec: 0.2 },
      arenaConfig: {
        obstacles: [],
        terrains: [],
        ramps: [],
        grabbables: [],
        realism: { enabled: true, batterySag: true },
        customLineTrack: fig8,
      },
    });
    expect(validProj.ok).toBe(true);
  });

  it('C5 & Worker: Web Audio volume/speaker/relay-click and simWorker C1/C2/C4 message handling', () => {
    // Headless audio safety + mocked AudioContext synthesis check
    const audio = new BuzzerAudioEngine();
    audio.setVolume(1.5);
    expect(audio.getVolume()).toBe(1);
    audio.setVolume(-0.2);
    expect(audio.getVolume()).toBe(0);
    audio.setVolume(0.6);

    const setTargetSpy = vi.fn();
    const startSpy = vi.fn();
    const stopSpy = vi.fn();
    class MockAudioContext {
      currentTime = 0;
      state = 'running';
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createOscillator() {
        return {
          type: 'square',
          frequency: { setTargetAtTime: setTargetSpy, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: startSpy,
          stop: stopSpy,
        };
      }
      createBiquadFilter() {
        return { type: 'lowpass', frequency: { value: 0 }, connect: vi.fn() };
      }
      createGain() {
        return {
          gain: { value: 0, setTargetAtTime: setTargetSpy, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
        };
      }
    }
    vi.stubGlobal('window', {});
    vi.stubGlobal('AudioContext', MockAudioContext);
    try {
      audio.update(440, false, 0.8);
      audio.updateSpeaker(880, 0.5, false, 0.8);
      audio.playRelayClick(true, false, 0.8);
      expect(startSpy).toHaveBeenCalledTimes(3); // piezo + speaker + relay click
      audio.dispose();
      expect(stopSpy).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }

    // Worker runtime accepts setWorkbenchRealism, setSabotageFaults, setBatterySag
    const msgs: SimWorkerOutMessage[] = [];
    const runtime = createSimWorkerRuntime((m) => msgs.push(m));
    runtime.handleMessage({
      type: 'syncCircuit',
      components: [mkComp('bat', 'battery_5v'), mkComp('r1', 'resistor'), mkComp('led1', 'led')],
      wires: [
        mkWire('w1', 'bat', 'VCC', 'r1', 'P1'),
        mkWire('w2', 'r1', 'P2', 'led1', 'A'),
        mkWire('w3', 'led1', 'K', 'bat', 'GND'),
      ],
    });
    runtime.handleMessage({ type: 'setWorkbenchRealism', realism: { enabled: true, buttonBounceMs: 10 } });
    runtime.handleMessage({ type: 'setSabotageFaults', faults: [{ id: 'f1', kind: 'broken_wire', wireId: 'w2' }] });
    runtime.handleMessage({ type: 'setBatterySag', enabled: true });
    const lastReady = msgs[msgs.length - 1];
    expect(lastReady.type).toBe('ready');
    if (lastReady.type === 'ready') {
      expect(lastReady.snapshot.ledStates.led1.brightness).toBe(0);
    }
  });
});
