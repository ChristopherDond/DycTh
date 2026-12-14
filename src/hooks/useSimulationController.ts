import { useEffect, useMemo, useRef, useState } from 'react';
import { buzzerAudio } from '../audio/buzzerAudio';
import type { PlacedComponent, WireConnection } from '../catalog/components';
import { SimBridge, type SimTelemetry } from '../sim/simBridge';
import { DEFAULT_AMBIENT_TEMP_C } from '../sim/thermal';

const AUDIO_STORAGE_KEY = 'dycth_audio_v1';

interface PersistedAudioPrefs {
  muted: boolean;
  volume: number;
  relayClickEnabled: boolean;
}

function loadAudioPrefs(): PersistedAudioPrefs {
  try {
    if (typeof localStorage === 'undefined') {
      return { muted: false, volume: 0.5, relayClickEnabled: true };
    }
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { muted: false, volume: 0.5, relayClickEnabled: true };
    const p = JSON.parse(raw) as Partial<PersistedAudioPrefs>;
    return {
      muted: Boolean(p.muted),
      volume: typeof p.volume === 'number' && Number.isFinite(p.volume) ? Math.max(0, Math.min(1, p.volume)) : 0.5,
      relayClickEnabled: p.relayClickEnabled ?? true,
    };
  } catch {
    return { muted: false, volume: 0.5, relayClickEnabled: true };
  }
}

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
  const initialAudio = useMemo(() => loadAudioPrefs(), []);
  const [telemetry, setTelemetry] = useState<SimTelemetry>(INITIAL_TELEMETRY);
  const [resetCounter, setResetCounter] = useState(0);
  const [muted, setMuted] = useState(initialAudio.muted);
  const [volume, setVolume] = useState(initialAudio.volume);
  const [relayClickEnabled, setRelayClickEnabled] = useState(initialAudio.relayClickEnabled);
  const [speakerPinKey, setSpeakerPinKey] = useState<string>('');
  const [probeCaptureSlot, setProbeCaptureSlot] = useState<'A' | 'B' | null>(null);
  const [probeA, setProbeA] = useState('');
  const [probeB, setProbeB] = useState('');
  const prevRelayKeyRef = useRef<string>('');

  const bridge = useMemo(() => new SimBridge(setTelemetry), []);

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify({ muted, volume, relayClickEnabled }));
      }
    } catch {
      /* Ignore storage quota errors */
    }
  }, [muted, volume, relayClickEnabled]);

  useEffect(() => {
    bridge.syncCircuit(components, wires, false);
  }, [bridge, components, wires]);

  useEffect(() => {
    return () => {
      buzzerAudio.dispose();
      bridge.dispose();
    };
  }, [bridge]);

  // Piezo buzzer + PWM/DAC speaker output
  useEffect(() => {
    if (!telemetry.running || telemetry.halted) {
      buzzerAudio.update(0, true, volume);
      buzzerAudio.updateSpeaker(0, 0, true, volume);
      return;
    }
    const activeFreq = Object.values(telemetry.buzzerFreqs).find((f) => f >= 40) ?? 0;
    buzzerAudio.update(activeFreq, muted, volume);

    if (speakerPinKey) {
      const [mcuId, pinId] = speakerPinKey.split(':');
      const drv = mcuId && pinId ? telemetry.mcuOutputs[mcuId]?.[pinId] : undefined;
      if (drv && drv.outputActive && drv.freqHz >= 40) {
        buzzerAudio.updateSpeaker(drv.freqHz, drv.duty, muted, volume);
      } else {
        buzzerAudio.updateSpeaker(0, 0, true, volume);
      }
    } else {
      buzzerAudio.updateSpeaker(0, 0, true, volume);
    }
  }, [telemetry.running, telemetry.halted, telemetry.buzzerFreqs, telemetry.mcuOutputs, speakerPinKey, muted, volume]);

  // Optional mechanical click sound on relay_5v / relay_2ch transitions
  useEffect(() => {
    const entries: string[] = [];
    let energizedCount = 0;
    for (const [id, on] of Object.entries(telemetry.relayStates)) {
      entries.push(`${id}:${on ? 1 : 0}`);
      if (on) energizedCount++;
    }
    if (telemetry.relay2ChStates) {
      for (const [id, pair] of Object.entries(telemetry.relay2ChStates)) {
        entries.push(`${id}_2ch:${pair[0] ? 1 : 0}${pair[1] ? 1 : 0}`);
        if (pair[0]) energizedCount++;
        if (pair[1]) energizedCount++;
      }
    }
    const sig = entries.sort().join('|');
    if (prevRelayKeyRef.current && sig !== prevRelayKeyRef.current && telemetry.running && relayClickEnabled) {
      buzzerAudio.playRelayClick(energizedCount > 0, muted, volume);
    }
    prevRelayKeyRef.current = sig;
  }, [telemetry.relayStates, telemetry.relay2ChStates, telemetry.running, relayClickEnabled, muted, volume]);

  return {
    bridge,
    telemetry,
    resetCounter,
    setResetCounter,
    muted,
    setMuted,
    volume,
    setVolume,
    relayClickEnabled,
    setRelayClickEnabled,
    speakerPinKey,
    setSpeakerPinKey,
    probeCaptureSlot,
    setProbeCaptureSlot,
    probeA,
    setProbeA,
    probeB,
    setProbeB,
  };
}
