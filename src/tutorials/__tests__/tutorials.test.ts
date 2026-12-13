import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import type { SimTelemetry } from '../../sim/simBridge';
import { evaluateTutorialStep } from '../engine';
import { TUTORIALS } from '../tutorials';
import type { TutorialValidationContext } from '../types';

function makeTelemetry(overrides: Partial<SimTelemetry> = {}): SimTelemetry {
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

function runTutorial(id: string, ctxBuilder: (stepId: string) => TutorialValidationContext) {
  const tut = TUTORIALS.find((t) => t.id === id);
  expect(tut).toBeDefined();
  for (const step of tut!.steps) {
    expect(evaluateTutorialStep(step, ctxBuilder(step.id))).toBe(true);
  }
}

describe('Tutorials engine & 5 built-in tutorials', () => {
  it('completes Tutorial 1: LED + resistor na protoboard', () => {
    const components: PlacedComponent[] = [
      { id: 'u1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'b1', type: 'breadboard', label: 'BB', position: [0.2, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.2, 0, 0.05], rotationY: 0 },
      { id: 'l1', type: 'led', label: 'LED1', position: [0.22, 0, 0.05], rotationY: 0 },
    ];
    runTutorial('led-resistor', () => ({
      components,
      wires: [],
      telemetry: makeTelemetry({
        ledStates: { l1: { brightness: 0.9, currentMa: 13.6, burnedOut: false } },
      }),
    }));
  });

  it('completes Tutorial 2: Botão lendo entrada digital', () => {
    const components: PlacedComponent[] = [
      { id: 'u1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'btn1', type: 'button', label: 'BTN', position: [0.2, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'btn1', fromPinId: 'A', toComponentId: 'u1', toPinId: 'D2', color: '#3b82f6' },
    ];
    runTutorial('button-input', () => ({
      components,
      wires,
      telemetry: makeTelemetry({ serialLogs: ['BTN: PRESSED'] }),
    }));
  });

  it('completes Tutorial 3: Potenciômetro + Servo', () => {
    const components: PlacedComponent[] = [
      { id: 'u1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'p1', type: 'potentiometer', label: 'POT', position: [0.2, 0, 0], rotationY: 0 },
      { id: 's1', type: 'servo', label: 'SRV', position: [0.3, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'p1', fromPinId: 'WIPER', toComponentId: 'u1', toPinId: 'A0', color: '#eab308' },
      { id: 'w2', fromComponentId: 's1', fromPinId: 'SIG', toComponentId: 'u1', toPinId: 'D9', color: '#22c55e' },
    ];
    runTutorial('pot-servo', () => ({
      components,
      wires,
      telemetry: makeTelemetry({ servoAngles: { s1: 90 } }),
    }));
  });

  it('completes Tutorial 4: HC-SR04 + Buzzer', () => {
    const components: PlacedComponent[] = [
      { id: 'u1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'hc1', type: 'hcsr04', label: 'HC', position: [0.2, 0, 0], rotationY: 0 },
      { id: 'bz1', type: 'buzzer', label: 'BZ', position: [0.3, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'hc1', fromPinId: 'TRIG', toComponentId: 'u1', toPinId: 'D9', color: '#3b82f6' },
      { id: 'w2', fromComponentId: 'hc1', fromPinId: 'ECHO', toComponentId: 'u1', toPinId: 'D10', color: '#22c55e' },
    ];
    runTutorial('hcsr04-buzzer', () => ({
      components,
      wires,
      telemetry: makeTelemetry({ running: true, serialLogs: ['DIST: 42 cm'] }),
    }));
  });

  it('completes Tutorial 5: Primeiro Robô Seguidor de Linha', () => {
    const components: PlacedComponent[] = [
      { id: 'u1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'rb1', type: 'robot_chassis', label: 'Robot', position: [0.2, 0, 0], rotationY: 0 },
      { id: 'ir1', type: 'ir_sensor', label: 'IR1', position: [0.1, 0, 0.1], rotationY: 0 },
      { id: 'ir2', type: 'ir_sensor', label: 'IR2', position: [0.15, 0, 0.1], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'rb1', fromPinId: 'IN1', toComponentId: 'u1', toPinId: 'D5', color: '#3b82f6' },
      { id: 'w2', fromComponentId: 'rb1', fromPinId: 'IN2', toComponentId: 'u1', toPinId: 'D6', color: '#22c55e' },
    ];
    runTutorial('line-follower', () => ({
      components,
      wires,
      telemetry: makeTelemetry({ running: true }),
    }));
  });

  it('completes Tutorial 6: Resistor esquentando (termodinâmica)', () => {
    const baseComps: PlacedComponent[] = [
      { id: 'bat1', type: 'battery_5v', label: 'Bat', position: [0, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.1, 0, 0], rotationY: 0, props: { resistanceOhm: 47 } },
    ];
    const cooledComps: PlacedComponent[] = [
      baseComps[0],
      { ...baseComps[1], props: { resistanceOhm: 47, heatsink: true } },
    ];
    runTutorial('resistor-heating', (stepId) => {
      if (stepId === 'therm-overheat') {
        return {
          components: baseComps,
          wires: [],
          telemetry: makeTelemetry({
            running: true,
            faults: [
              {
                id: 'overheat-r1',
                severity: 'error',
                kind: 'overheating',
                componentId: 'r1',
                message: 'Superaquecimento em R1',
              },
            ],
          }),
        };
      }
      return {
        components: stepId === 'therm-cool' ? cooledComps : baseComps,
        wires: [],
        telemetry: makeTelemetry({ running: true, faults: [] }),
      };
    });
  });
});
