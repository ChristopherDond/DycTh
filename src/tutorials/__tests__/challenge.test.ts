import { describe, expect, it } from 'vitest';
import type { SimTelemetry } from '../../sim/simBridge';
import { BLANK_PROJECT } from '../../projects/projectStore';
import { buildChallengeReportJson, evaluateChallenge, validateChallengeFile } from '../challenge';

function makeEmptyTelemetry(overrides: Partial<SimTelemetry> = {}): SimTelemetry {
  return {
    running: false,
    timeScale: 1,
    stalled: false,
    stalledMessage: null,
    realTimeFactor: 1,
    slowSimulationWarning: false,
    lostSimTimeMs: 0,
    distanceM: null,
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
    serialLogs: [],
    iotLogs: [],
    mqttWsUrl: '',
    mqttWsConnected: false,
    mqttWsStatus: 'disconnected',
    mqttWsError: null,
    mqttPrefix: '',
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

describe('Professor/Challenge mode (.dycth-challenge.json)', () => {
  it('validates, evaluates criteria, and exports JSON report', () => {
    const raw = {
      schemaVersion: 1,
      title: 'Desafio 1 — Blink Seguro',
      statement: 'Ligue o LED com resistor sem falhas e imprima OK na Serial.',
      lockedComponentIds: ['uno-1'],
      project: {
        ...BLANK_PROJECT,
        components: [
          { id: 'uno-1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
          { id: 'led-1', type: 'led', label: 'LED', position: [0.1, 0, 0], rotationY: 0 },
        ],
      },
      criteria: [
        { id: 'c1', label: 'Nenhuma falha ativa', check: { kind: 'noFaults' } },
        { id: 'c2', label: 'LED aceso', check: { kind: 'ledLit', minBrightness: 0.1 } },
        { id: 'c3', label: 'Serial contém OK', check: { kind: 'serialContains', substring: 'OK' } },
      ],
    };

    const parsed = validateChallengeFile(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const evalResult = evaluateChallenge(parsed.challenge, {
      components: parsed.challenge.project.components,
      wires: [],
      telemetry: makeEmptyTelemetry({
        ledStates: { 'led-1': { brightness: 0.8, currentMa: 12, burnedOut: false } },
        serialLogs: ['STATUS: OK'],
      }),
    });

    expect(evalResult.allPassed).toBe(true);
    expect(evalResult.passedCount).toBe(3);

    const report = JSON.parse(buildChallengeReportJson(parsed.challenge, evalResult));
    expect(report.allPassed).toBe(true);
    expect(report.criteria).toHaveLength(3);
  });

  it('rejects malformed challenge files', () => {
    const bad = validateChallengeFile({ schemaVersion: 2, title: '' });
    expect(bad.ok).toBe(false);
  });
});
