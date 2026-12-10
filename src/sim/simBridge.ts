import { COMPONENT_CATALOG, type PlacedComponent, type WireConnection } from '../catalog/components';
import type { CircuitFault, LedVisualState, McuPinDrive, SolvedCircuit } from './circuitSolver';
import type { MotorCommand } from './hbridge';
import type { Lcd1602State } from './i2c/lcd1602';
import { buildMqttPublishPacket } from './iot/mqttPacket';
import type { IotEvent } from './iot/mqttBridge';
import type {
  ImuMotionSample,
  SimTickSnapshot,
  SimWorkerInMessage,
  SimWorkerOutMessage,
  WheelEncoderSample,
} from './simWorker';

export interface SimTelemetry {
  running: boolean;
  timeScale: number;
  stalled: boolean;
  stalledMessage: string | null;
  realTimeFactor: number | null;
  slowSimulationWarning: boolean;
  lostSimTimeMs: number;
  motors: MotorCommand;
  faults: CircuitFault[];
  halted: boolean;
  ledStates: Record<string, LedVisualState>;
  servoAngles: Record<string, number>;
  buzzerFreqs: Record<string, number>;
  mcuOutputs: Record<string, Record<string, McuPinDrive>>;
  robotBindings: SolvedCircuit['robotBindings'];
  hcsr04Bindings: SolvedCircuit['hcsr04Bindings'];
  irBindings: SolvedCircuit['irBindings'];
  servoBindings: SolvedCircuit['servoBindings'];
  i2cBindings: SolvedCircuit['i2cBindings'];
  neopixelBindings: SolvedCircuit['neopixelBindings'];
  spiBindings: SolvedCircuit['spiBindings'];
  uartLinks: SolvedCircuit['uartLinks'];
  powerBudget: SolvedCircuit['powerBudget'];
  rfPacketCount: number;
  relayStates: Record<string, boolean>;
  l298nMotors: Record<string, MotorCommand>;
  oledBuffers: Record<string, Uint8Array>;
  lcdDisplays: Record<string, Lcd1602State>;
  stepperAngles: Record<string, number>;
  armAngles: SolvedCircuit['armAngles'];
  neopixelColors: Record<string, string[]>;
  pwmHistory: Record<string, number[]>;
  iotLogs: IotEvent[];
  mqttWsUrl: string;
  mqttWsConnected: boolean;
  distanceM: number | null;
  serialLogs: string[];
  error: string | null;
}

export interface WorkerLike {
  onmessage: ((event: MessageEvent<SimWorkerOutMessage>) => void) | null;
  onerror?: ((event: ErrorEvent) => unknown) | null;
  postMessage(message: SimWorkerInMessage): void;
  terminate(): void;
}

export interface SimBridgeOptions {
  watchdogTimeoutMs?: number;
  workerFactory?: () => WorkerLike;
  now?: () => number;
}

type SimPropPatch = Partial<NonNullable<PlacedComponent['props']>>;

const MAX_BRIDGE_BINARY_CACHE = 32;
const DEFAULT_WATCHDOG_MS = 2800;
const REALTIME_WINDOW_MS = 2000;
const REALTIME_WARN_MIN_ELAPSED_MS = 600;
const REALTIME_WARN_RATIO = 0.7;
const MAX_FRAME_DT_SEC = 0.1;
const MAX_PENDING_REAL_SEC = 0.25;
const MAX_TICK_REAL_SEC = 0.05;

function fnvHashPair(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `b_${str.length}_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

function extractSimProps(comp: PlacedComponent): SimPropPatch {
  const p = comp.props;
  return {
    pressed: Boolean(p?.pressed),
    pressedKey: p?.pressedKey ?? null,
    potValue: p?.potValue,
    lightLevel: p?.lightLevel,
    resistanceOhm: p?.resistanceOhm,
    batteryVoltage: p?.batteryVoltage,
    temperatureC: p?.temperatureC,
    humidityPct: p?.humidityPct,
    tiltX: p?.tiltX,
    tiltZ: p?.tiltZ,
  };
}

function simPropsEqual(a: SimPropPatch, b: SimPropPatch): boolean {
  return (
    a.pressed === b.pressed &&
    a.pressedKey === b.pressedKey &&
    a.potValue === b.potValue &&
    a.lightLevel === b.lightLevel &&
    a.resistanceOhm === b.resistanceOhm &&
    a.batteryVoltage === b.batteryVoltage &&
    a.temperatureC === b.temperatureC &&
    a.humidityPct === b.humidityPct &&
    a.tiltX === b.tiltX &&
    a.tiltZ === b.tiltZ
  );
}

const EMPTY_SNAPSHOT: SimTickSnapshot = {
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
};

/**
 * Coordinates the multi-MCU Web Worker (avr8js / rp2040js / @hdevlop/esp32-wasm)
 * and the electrical netlist solver with the 60 Hz 3D scene.
 */
export class SimBridge {
  private worker: WorkerLike | null = null;
  private workerBusy = false;
  private lastComponents: PlacedComponent[] = [];
  private lastWires: WireConnection[] = [];
  private workerKnownBinaries = new Map<string, string>();
  private hasSyncedCurrentWorker = false;
  private lastGraphSig: string | null = null;
  private lastPropsSig: string | null = null;
  private lastSimPropsById = new Map<string, SimPropPatch>();

  private watchdogTimeoutMs: number;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private workerFactory: () => WorkerLike;
  private now: () => number;

  private pendingRealSec = 0;
  private inFlightDurationUs = 0;
  private runStartMs: number | null = null;
  private perfSamples: Array<{ atMs: number; simSec: number }> = [];

  public running = false;
  public timeScale = 1.0;
  public stalled = false;
  public stalledMessage: string | null = null;
  public realTimeFactor: number | null = null;
  public slowSimulationWarning = false;
  public lostSimTimeMs = 0;
  public droppedTickCount = 0;
  public latestSnapshot: SimTickSnapshot = EMPTY_SNAPSHOT;
  public latestDistanceM: number | null = null;
  public serialLogs: string[] = [];
  public pwmHistory: Record<string, number[]> = {};
  public iotLogs: IotEvent[] = [];
  public mqttWsUrl = '';
  public mqttWsConnected = false;
  public error: string | null = null;

  private mqttWs: WebSocket | null = null;
  private onUiUpdate?: (telemetry: SimTelemetry) => void;
  private lastUiNotify = -Infinity;

  constructor(onUiUpdate?: (telemetry: SimTelemetry) => void, options: SimBridgeOptions = {}) {
    this.onUiUpdate = onUiUpdate;
    this.watchdogTimeoutMs = options.watchdogTimeoutMs ?? DEFAULT_WATCHDOG_MS;
    this.workerFactory =
      options.workerFactory ??
      (() =>
        new Worker(new URL('./simWorker.ts', import.meta.url), {
          type: 'module',
        }));
    this.now = options.now ?? (() => performance.now());
    this.ensureWorker();
  }

  private clearWatchdog() {
    if (this.watchdogTimer !== null) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private armWatchdog() {
    this.clearWatchdog();
    if (this.watchdogTimeoutMs <= 0) return;
    this.watchdogTimer = setTimeout(() => {
      this.handleWatchdogTimeout();
    }, this.watchdogTimeoutMs);
  }

  private getStalledBoardLabel(): string {
    const mcus = this.lastComponents.filter((c) => COMPONENT_CATALOG[c.type]?.isMcu);
    if (mcus.length === 0) return 'MCU';
    return mcus.map((m) => m.label || COMPONENT_CATALOG[m.type].name).join(', ');
  }

  private handleWatchdogTimeout() {
    this.watchdogTimer = null;
    if (!this.workerBusy || !this.worker) return;
    const boardLabel = this.getStalledBoardLabel();
    this.workerBusy = false;
    this.running = false;
    this.pendingRealSec = 0;
    this.perfSamples = [];
    this.runStartMs = null;
    this.realTimeFactor = null;
    this.slowSimulationWarning = false;
    this.stalled = true;
    this.stalledMessage = `A simulação travou em ${boardLabel}. Reiniciar?`;
    this.terminateWorker();
    this.ensureWorker();
    this.notifyUi(true);
  }

  private terminateWorker() {
    this.clearWatchdog();
    this.worker?.terminate();
    this.worker = null;
    this.workerBusy = false;
    this.hasSyncedCurrentWorker = false;
    this.workerKnownBinaries.clear();
    this.lastGraphSig = null;
    this.lastPropsSig = null;
    this.lastSimPropsById.clear();
  }

  private resetRealtimeWindow(keepLostCounter = false) {
    this.pendingRealSec = 0;
    this.perfSamples = [];
    this.runStartMs = this.running ? this.now() : null;
    this.realTimeFactor = null;
    this.slowSimulationWarning = false;
    if (!keepLostCounter) {
      this.lostSimTimeMs = 0;
      this.droppedTickCount = 0;
    }
  }

  private registerBinaryRef(payload: string): { ref: string; isNew: boolean } {
    const baseRef = fnvHashPair(payload);
    let ref = baseRef;
    let suffix = 0;
    while (this.workerKnownBinaries.has(ref)) {
      if (this.workerKnownBinaries.get(ref) === payload) {
        return { ref, isNew: false };
      }
      suffix += 1;
      ref = `${baseRef}_${suffix}`;
    }
    if (this.workerKnownBinaries.size >= MAX_BRIDGE_BINARY_CACHE) {
      const oldest = this.workerKnownBinaries.keys().next().value;
      if (oldest !== undefined) this.workerKnownBinaries.delete(oldest);
    }
    this.workerKnownBinaries.set(ref, payload);
    return { ref, isNew: true };
  }

  private buildSyncPayload(
    components: PlacedComponent[],
    wires: WireConnection[],
    resetMcus: boolean,
  ): {
    graphSig: string;
    propsSig: string;
    simPropsById: Map<string, SimPropPatch>;
    buildMessage: () => SimWorkerInMessage;
  } {
    const graphParts: string[] = [String(components.length), String(wires.length)];
    const propsParts: string[] = [];
    const simPropsById = new Map<string, SimPropPatch>();
    const refsByCompId: Array<{ id: string; ref?: string }> = [];

    for (let i = 0; i < components.length; i++) {
      const comp = components[i];
      const def = COMPONENT_CATALOG[comp.type];
      const isRpi = comp.type === 'rpi_sbc';
      let binPart = '';
      let ref: string | undefined;

      if (isRpi) {
        const pyCode = comp.props?.code ?? comp.props?.hexOrBin ?? '';
        const filesStr = comp.props?.files ? JSON.stringify(comp.props.files) : '';
        binPart = `${fnvHashPair(pyCode)}:${fnvHashPair(filesStr)}`;
      } else if (comp.props?.hexOrBin) {
        ref = fnvHashPair(comp.props.hexOrBin);
        binPart = ref;
      }
      refsByCompId.push({ id: comp.id, ref });

      const posPart =
        comp.type === 'breadboard' || def?.breadboardFootprint
          ? `${comp.position[0]},${comp.position[1]},${comp.position[2]},${comp.rotationY}`
          : '';
      graphParts.push(`${comp.id}\x1f${comp.type}\x1f${comp.label}\x1f${posPart}\x1f${comp.props?.binaryFormat ?? ''}\x1f${binPart}`);

      const sp = extractSimProps(comp);
      simPropsById.set(comp.id, sp);
      propsParts.push(
        `${comp.id}:${sp.pressed ? 1 : 0}:${sp.pressedKey ?? ''}:${sp.potValue ?? ''}:${sp.lightLevel ?? ''}:${sp.resistanceOhm ?? ''}:${sp.batteryVoltage ?? ''}:${sp.temperatureC ?? ''}:${sp.humidityPct ?? ''}:${sp.tiltX ?? ''}:${sp.tiltZ ?? ''}`,
      );
    }

    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      graphParts.push(`${w.id}:${w.fromComponentId}:${w.fromPinId}>${w.toComponentId}:${w.toPinId}`);
    }

    const buildMessage = (): SimWorkerInMessage => {
      const binaryRefs: Record<string, string> = {};
      const binaries: Record<string, string> = {};
      const workerComponents: PlacedComponent[] = components.map((comp) => {
        const isRpi = comp.type === 'rpi_sbc';
        if (!isRpi && comp.props?.hexOrBin) {
          const { ref, isNew } = this.registerBinaryRef(comp.props.hexOrBin);
          binaryRefs[comp.id] = ref;
          if (isNew) {
            binaries[ref] = comp.props.hexOrBin;
          }
        }
        if (!comp.props) return comp;
        if (isRpi) return comp;
        const {
          hexOrBin: _hex,
          code: _code,
          files: _files,
          sourceHash: _sh,
          binaryHash: _bh,
          firmwarePresetId: _fp,
          ...restProps
        } = comp.props;
        return { ...comp, props: restProps };
      });

      const workerWires: WireConnection[] = wires.map((w) => ({
        id: w.id,
        fromComponentId: w.fromComponentId,
        fromPinId: w.fromPinId,
        toComponentId: w.toComponentId,
        toPinId: w.toPinId,
        color: w.color,
      }));

      return {
        type: 'syncCircuit',
        components: workerComponents,
        wires: workerWires,
        resetMcus,
        binaryRefs,
        binaries: Object.keys(binaries).length > 0 ? binaries : undefined,
      };
    };

    return {
      graphSig: graphParts.join('\x1e'),
      propsSig: propsParts.join('\x1e'),
      simPropsById,
      buildMessage,
    };
  }

  private ensureWorker(skipAutoSync = false): WorkerLike {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.onmessage = (event: MessageEvent<SimWorkerOutMessage>) => {
      const msg = event.data;
      this.clearWatchdog();
      this.workerBusy = false;
      if (msg.type === 'tickResult') {
        this.latestSnapshot = msg.snapshot;
        if (this.running) {
          const nowMs = this.now();
          const simUs = msg.simulatedUs ?? this.inFlightDurationUs;
          if (this.runStartMs === null) this.runStartMs = nowMs;
          this.perfSamples.push({ atMs: nowMs, simSec: simUs / 1_000_000 });
          const cutoff = nowMs - REALTIME_WINDOW_MS;
          while (this.perfSamples.length > 0 && this.perfSamples[0].atMs < cutoff) {
            this.perfSamples.shift();
          }
          const elapsedRunMs = Math.max(0, nowMs - this.runStartMs);
          if (elapsedRunMs > 0) {
            const windowSpanSec = Math.min(REALTIME_WINDOW_MS, elapsedRunMs) / 1000;
            let totalSimSec = 0;
            for (let i = 0; i < this.perfSamples.length; i++) {
              totalSimSec += this.perfSamples[i].simSec;
            }
            this.realTimeFactor = totalSimSec / windowSpanSec;
            this.slowSimulationWarning =
              elapsedRunMs >= REALTIME_WARN_MIN_ELAPSED_MS &&
              this.perfSamples.length >= 3 &&
              this.realTimeFactor < this.timeScale * REALTIME_WARN_RATIO;
          }
        }
        for (const [mcuId, pins] of Object.entries(msg.snapshot.mcuOutputs)) {
          for (const [pinId, drive] of Object.entries(pins)) {
            if (!drive.outputActive) continue;
            const k = `${mcuId}:${pinId}`;
            const arr = this.pwmHistory[k] ?? [];
            arr.push(drive.duty);
            if (arr.length > 60) arr.shift();
            this.pwmHistory[k] = arr;
          }
        }
        const lines = [...msg.snapshot.serialLines, ...msg.snapshot.diagnostics];
        if (lines.length > 0) {
          this.serialLogs = [...this.serialLogs, ...lines].slice(-120);
        }
        const iot = msg.snapshot.iotEvents ?? [];
        if (iot.length > 0) {
          this.iotLogs = [...this.iotLogs, ...iot].slice(-80);
          if (this.mqttWs?.readyState === WebSocket.OPEN) {
            for (const ev of iot) {
              if (ev.protocol === 'mqtt' && ev.direction === 'tx') {
                this.mqttWs.send(buildMqttPublishPacket(ev.topicOrUrl, ev.payload));
              }
            }
          }
        }
        this.notifyUi(lines.length > 0 || iot.length > 0);
      } else if (msg.type === 'ready') {
        this.latestSnapshot = msg.snapshot;
        this.error = null;
        this.notifyUi(true);
      } else if (msg.type === 'error') {
        this.error = msg.message;
        this.running = false;
        this.resetRealtimeWindow(true);
        this.notifyUi(true);
      }
    };
    worker.onerror = (ev) => {
      this.clearWatchdog();
      this.workerBusy = false;
      this.running = false;
      this.error = ev && 'message' in ev && ev.message ? ev.message : 'Erro interno no worker de simulação.';
      this.resetRealtimeWindow(true);
      this.notifyUi(true);
    };
    this.worker = worker;
    this.hasSyncedCurrentWorker = false;
    this.workerKnownBinaries.clear();
    if (!skipAutoSync && this.lastComponents.length > 0) {
      const prepared = this.buildSyncPayload(this.lastComponents, this.lastWires, false);
      worker.postMessage(prepared.buildMessage());
      this.hasSyncedCurrentWorker = true;
      this.lastGraphSig = prepared.graphSig;
      this.lastPropsSig = prepared.propsSig;
      this.lastSimPropsById = prepared.simPropsById;
    }
    return worker;
  }

  syncCircuit(components: PlacedComponent[], wires: WireConnection[], resetMcus = false) {
    this.lastComponents = components;
    this.lastWires = wires;
    if (resetMcus) {
      this.serialLogs = [];
      this.error = null;
      this.stalled = false;
      this.stalledMessage = null;
      this.workerBusy = false;
      this.clearWatchdog();
      this.resetRealtimeWindow();
    }
    const worker = this.ensureWorker(true);
    const prepared = this.buildSyncPayload(components, wires, resetMcus);

    if (resetMcus || !this.hasSyncedCurrentWorker || prepared.graphSig !== this.lastGraphSig) {
      worker.postMessage(prepared.buildMessage());
      this.hasSyncedCurrentWorker = true;
      this.lastGraphSig = prepared.graphSig;
      this.lastPropsSig = prepared.propsSig;
      this.lastSimPropsById = prepared.simPropsById;
      return;
    }

    if (prepared.propsSig !== this.lastPropsSig) {
      const propsById: Record<string, SimPropPatch> = {};
      for (const [id, nextProps] of prepared.simPropsById.entries()) {
        const prevProps = this.lastSimPropsById.get(id);
        if (!prevProps || !simPropsEqual(prevProps, nextProps)) {
          propsById[id] = nextProps;
        }
      }
      this.lastPropsSig = prepared.propsSig;
      this.lastSimPropsById = prepared.simPropsById;
      if (Object.keys(propsById).length > 0) {
        worker.postMessage({ type: 'updateProps', propsById } satisfies SimWorkerInMessage);
      }
    }
  }

  setRunning(running: boolean) {
    this.running = running;
    if (running) {
      this.stalled = false;
      this.stalledMessage = null;
      this.error = null;
      this.resetRealtimeWindow();
    } else {
      this.resetRealtimeWindow(true);
      this.latestSnapshot = {
        ...this.latestSnapshot,
        motors: { left: 0, right: 0 },
        buzzerFreqs: {},
      };
    }
    this.notifyUi(true);
  }

  setTimeScale(scale: number) {
    this.timeScale = scale;
    this.resetRealtimeWindow(true);
    this.notifyUi(true);
  }

  reset() {
    this.running = false;
    this.workerBusy = false;
    this.clearWatchdog();
    this.stalled = false;
    this.stalledMessage = null;
    this.serialLogs = [];
    this.pwmHistory = {};
    this.error = null;
    this.resetRealtimeWindow();
    const msg: SimWorkerInMessage = { type: 'reset' };
    this.ensureWorker().postMessage(msg);
    this.notifyUi(true);
  }

  clearSerial() {
    this.serialLogs = [];
    this.notifyUi(true);
  }

  publishMqtt(topic: string, payload: string) {
    this.ensureWorker().postMessage({ type: 'mqttPublish', topic, payload } satisfies SimWorkerInMessage);
    if (this.mqttWs?.readyState === WebSocket.OPEN) {
      this.mqttWs.send(buildMqttPublishPacket(topic, payload));
    }
  }

  connectMqttWs(url: string) {
    this.mqttWs?.close();
    this.mqttWs = null;
    this.mqttWsUrl = url;
    this.mqttWsConnected = false;
    if (!url) {
      this.notifyUi(true);
      return;
    }
    try {
      const ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        this.mqttWsConnected = true;
        // MQTT CONNECT packet over WebSocket
        ws.send(new Uint8Array([0x10, 12, 0, 4, 77, 81, 84, 84, 4, 2, 0, 60, 0, 0]));
        this.notifyUi(true);
      };
      ws.onclose = () => {
        this.mqttWsConnected = false;
        this.notifyUi(true);
      };
      ws.onerror = () => {
        this.mqttWsConnected = false;
        this.iotLogs = [
          ...this.iotLogs.slice(-30),
          {
            id: `ws-err-${Date.now()}`,
            protocol: 'mqtt',
            direction: 'rx',
            topicOrUrl: url,
            payload: 'Erro na conexão WebSocket MQTT',
            timestamp: Date.now(),
          },
        ];
        this.notifyUi(true);
      };
      this.mqttWs = ws;
    } catch (err) {
      this.mqttWsConnected = false;
      this.iotLogs = [
        ...this.iotLogs.slice(-30),
        {
          id: `ws-err-${Date.now()}`,
          protocol: 'mqtt',
          direction: 'rx',
          topicOrUrl: url,
          payload: err instanceof Error ? err.message : 'URL WebSocket inválida',
          timestamp: Date.now(),
        },
      ];
      this.notifyUi(true);
    }
  }

  stepFrame(
    dtSeconds: number,
    distancesBySensorId: Record<string, number | null>,
    irBlackBySensorId: Record<string, boolean>,
    imuMotionBySensorId?: Record<string, ImuMotionSample>,
    wheelEncoders?: WheelEncoderSample,
  ) {
    const firstDist = Object.values(distancesBySensorId)[0] ?? null;
    this.latestDistanceM = firstDist;
    if (!this.running || this.stalled) return;

    const frameDt = Number.isFinite(dtSeconds) ? Math.min(Math.max(0, dtSeconds), MAX_FRAME_DT_SEC) : 0;
    if (frameDt <= 0 && this.pendingRealSec <= 0) return;

    if (this.runStartMs === null) {
      this.runStartMs = this.now();
    }

    this.pendingRealSec += frameDt;
    if (this.pendingRealSec > MAX_PENDING_REAL_SEC) {
      const overflowReal = this.pendingRealSec - MAX_PENDING_REAL_SEC;
      this.lostSimTimeMs += overflowReal * this.timeScale * 1000;
      this.pendingRealSec = MAX_PENDING_REAL_SEC;
    }

    if (this.workerBusy) {
      this.droppedTickCount += 1;
      return;
    }

    const dispatchRealSec = Math.min(this.pendingRealSec, MAX_TICK_REAL_SEC);
    this.pendingRealSec -= dispatchRealSec;
    const durationUs = Math.round(dispatchRealSec * this.timeScale * 1_000_000);
    if (durationUs <= 0) return;

    this.inFlightDurationUs = durationUs;
    this.workerBusy = true;
    const worker = this.ensureWorker();
    this.armWatchdog();
    const msg: SimWorkerInMessage = {
      type: 'tick',
      durationUs,
      distancesBySensorId,
      irBlackBySensorId,
      imuMotionBySensorId,
      wheelEncoders,
    };
    worker.postMessage(msg);
  }

  private notifyUi(force: boolean) {
    if (!this.onUiUpdate) return;
    const now = this.now();
    if (!force && now - this.lastUiNotify < 90) return;
    this.lastUiNotify = now;
    this.onUiUpdate({
      running: this.running,
      timeScale: this.timeScale,
      stalled: this.stalled,
      stalledMessage: this.stalledMessage,
      realTimeFactor: this.realTimeFactor,
      slowSimulationWarning: this.slowSimulationWarning,
      lostSimTimeMs: this.lostSimTimeMs,
      motors: this.latestSnapshot.motors,
      faults: this.latestSnapshot.faults,
      halted: this.latestSnapshot.halted,
      ledStates: this.latestSnapshot.ledStates,
      servoAngles: this.latestSnapshot.servoAngles,
      buzzerFreqs: this.latestSnapshot.buzzerFreqs,
      mcuOutputs: this.latestSnapshot.mcuOutputs,
      robotBindings: this.latestSnapshot.robotBindings,
      hcsr04Bindings: this.latestSnapshot.hcsr04Bindings,
      irBindings: this.latestSnapshot.irBindings,
      servoBindings: this.latestSnapshot.servoBindings,
      i2cBindings: this.latestSnapshot.i2cBindings,
      neopixelBindings: this.latestSnapshot.neopixelBindings,
      spiBindings: this.latestSnapshot.spiBindings,
      uartLinks: this.latestSnapshot.uartLinks,
      powerBudget: this.latestSnapshot.powerBudget,
      rfPacketCount: this.latestSnapshot.rfPacketCount,
      relayStates: this.latestSnapshot.relayStates,
      l298nMotors: this.latestSnapshot.l298nMotors,
      oledBuffers: this.latestSnapshot.oledBuffers,
      lcdDisplays: this.latestSnapshot.lcdDisplays,
      stepperAngles: this.latestSnapshot.stepperAngles,
      armAngles: this.latestSnapshot.armAngles,
      neopixelColors: this.latestSnapshot.neopixelColors,
      pwmHistory: { ...this.pwmHistory },
      iotLogs: this.iotLogs,
      mqttWsUrl: this.mqttWsUrl,
      mqttWsConnected: this.mqttWsConnected,
      distanceM: this.latestDistanceM,
      serialLogs: this.serialLogs,
      error: this.error,
    });
  }

  dispose() {
    this.mqttWs?.close();
    this.mqttWs = null;
    this.terminateWorker();
  }
}
