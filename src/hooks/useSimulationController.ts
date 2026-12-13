import { useEffect, useMemo, useState } from 'react';
import { buzzerAudio } from '../audio/buzzerAudio';
import type { PlacedComponent, WireConnection } from '../catalog/components';
import { SimBridge, type SimTelemetry } from '../sim/simBridge';
import { DEFAULT_AMBIENT_TEMP_C } from '../sim/thermal';

export const INITIAL_TELEMETRY: SimTelemetry = {
  running: false,
  timeScale: 1.0,
  stalled: false,
  stalledMessage: null,
  realTimeFactor: null,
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
  powerBudget: { totalLoadMa: 0, maxSupplyMa: 0, overloaded: false },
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
  ambientTempC: DEFAULT_AMBIENT_TEMP_C,
  error: null,
};

export function useSimulationController(components: PlacedComponent[], wires: WireConnection[]) {
  const [telemetry, setTelemetry] = useState<SimTelemetry>(INITIAL_TELEMETRY);
  const [resetCounter, setResetCounter] = useState(0);
  const [muted, setMuted] = useState(false);
  const [probeCaptureSlot, setProbeCaptureSlot] = useState<'A' | 'B' | null>(null);
  const [probeA, setProbeA] = useState('');
  const [probeB, setProbeB] = useState('');

  const bridge = useMemo(() => new SimBridge(setTelemetry), []);

  useEffect(() => {
    bridge.syncCircuit(components, wires, false);
  }, [bridge, components, wires]);

  useEffect(() => {
    return () => {
      buzzerAudio.dispose();
      bridge.dispose();
    };
  }, [bridge]);

  useEffect(() => {
    if (!telemetry.running || telemetry.halted) {
      buzzerAudio.update(0, true);
      return;
    }
    const activeFreq = Object.values(telemetry.buzzerFreqs).find((f) => f >= 40) ?? 0;
    buzzerAudio.update(activeFreq, muted);
  }, [telemetry.running, telemetry.halted, telemetry.buzzerFreqs, muted]);

  return {
    bridge,
    telemetry,
    resetCounter,
    setResetCounter,
    muted,
    setMuted,
    probeCaptureSlot,
    setProbeCaptureSlot,
    probeA,
    setProbeA,
    probeB,
    setProbeB,
  };
}
