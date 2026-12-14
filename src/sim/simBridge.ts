import { COMPONENT_CATALOG, type PlacedComponent, type WireConnection } from '../catalog/components';
import {
  FIXED_PHYSICS_DT_SEC,
  MAX_PENDING_PHYSICS_SEC,
  MAX_PHYSICS_SUBSTEPS_PER_FRAME,
  type PhysicsSubstepPlan,
  planPhysicsSubsteps,
} from '../scene/physicsStepSync';
import type { CircuitFault, LedVisualState, McuPinDrive, SolvedCircuit } from './circuitSolver';
import type { MotorCommand, MotorLoadSample } from './hbridge';
import type { Lcd1602State } from './i2c/lcd1602';
import type { IotEvent } from './iot/mqttBridge';
import {
  applyMqttPrefix,
  MqttWsClient,
  type MqttWsStatus,
  normalizeMqttPrefix,
  RecentMqttEchoGuard,
  stripMqttPrefix,
  type WebSocketFactory,
} from './iot/mqttWsClient';
import { SerialLineBuffer } from './link/serialLineBuffer';
import type {
  PhysicalLink,
  PhysicalLinkKind,
  PhysicalLinkMode,
  PhysicalLinkStatus,
} from './link/types';
import type {
  DockContactSample,
  ImuMotionSample,
  SimTickSnapshot,
  SimWorkerInMessage,
  SimWorkerOutMessage,
  WheelEncoderSample,
} from './simWorker';
import { clampAmbientTempC, type ComponentThermalState, DEFAULT_AMBIENT_TEMP_C } from './thermal';
import type { SabotageFault } from './sabotage';
import { DEFAULT_WORKBENCH_REALISM, type WorkbenchRealismConfig } from './workbenchRealism';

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
  relay2ChStates?: Record<string, [boolean, boolean]>;
  l298nMotors: Record<string, MotorCommand>;
  oledBuffers: Record<string, Uint8Array>;
  lcdDisplays: Record<string, Lcd1602State>;
  max7219States?: SimTickSnapshot['max7219States'];
  tftDisplays?: SimTickSnapshot['tftDisplays'];
  sevenSegStates?: Record<string, number[]>;
  dcMotorSpeeds?: Record<string, number>;
  stepperAngles: Record<string, number>;
  armAngles: SolvedCircuit['armAngles'];
  neopixelColors: Record<string, string[]>;
  pwmHistory: Record<string, number[]>;
  iotLogs: IotEvent[];
  mqttWsUrl: string;
  mqttWsConnected: boolean;
  mqttWsStatus: MqttWsStatus;
  mqttWsError: string | null;
  mqttPrefix: string;
  distanceM: number | null;
  serialLogs: string[];
  physicalLinkKind: PhysicalLinkKind | null;
  physicalLinkStatus: PhysicalLinkStatus;
  physicalLinkError: string | null;
  physicalLinkMode: PhysicalLinkMode;
  physicalLinkTargetMcuId: string | null;
  thermalStates: Record<string, ComponentThermalState>;
  ambientTempC: number;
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
  webSocketFactory?: WebSocketFactory;
  now?: () => number;
}

type SimPropPatch = Partial<NonNullable<PlacedComponent['props']>>;

const MAX_BRIDGE_BINARY_CACHE = 32;
const textEnc = new TextEncoder();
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
    heatsink: p?.heatsink,
    fan: p?.fan,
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
    a.tiltZ === b.tiltZ &&
    Boolean(a.heatsink) === Boolean(b.heatsink) &&
    Boolean(a.fan) === Boolean(b.fan)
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
  thermalStates: {},
  ambientTempC: DEFAULT_AMBIENT_TEMP_C,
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
  private webSocketFactory?: WebSocketFactory;
  private now: () => number;

  private pendingRealSec = 0;
  private pendingPhysicsSec = 0;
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
  public mqttWsStatus: MqttWsStatus = 'disconnected';
  public mqttWsError: string | null = null;
  public mqttPrefix = '';
  public physicalLinkKind: PhysicalLinkKind | null = null;
  public physicalLinkStatus: PhysicalLinkStatus = 'disconnected';
  public physicalLinkError: string | null = null;
  public physicalLinkMode: PhysicalLinkMode = 'mirror';
  public physicalLinkTargetMcuId: string | null = null;
  public ambientTempC = DEFAULT_AMBIENT_TEMP_C;
  private workbenchRealism: WorkbenchRealismConfig = { ...DEFAULT_WORKBENCH_REALISM };
  private sabotageFaults: SabotageFault[] = [];
  private batterySagEnabled = false;
  public error: string | null = null;

  private mqttClient: MqttWsClient | null = null;
  private mqttEchoGuard: RecentMqttEchoGuard;
  private activeSimMqttSubs = new Set<string>();
  private bridgedExternalSubs = new Set<string>();
  private physicalLink: PhysicalLink | null = null;
  private physicalLinkUnsubData: (() => void) | null = null;
  private physicalLinkUnsubStatus: (() => void) | null = null;
  private physicalLineBuffer: SerialLineBuffer;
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
    this.webSocketFactory = options.webSocketFactory;
    this.now = options.now ?? (() => performance.now());
    this.mqttEchoGuard = new RecentMqttEchoGuard({ now: this.now });
    this.physicalLineBuffer = new SerialLineBuffer((line) => {
      const tag = this.physicalLinkKind === 'ble' ? 'BLE' : 'USB';
      this.appendSerialLog(`[${tag}] ${line}`);
      this.notifyUi(true);
    });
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
    this.pendingPhysicsSec = 0;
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
    this.pendingPhysicsSec = 0;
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
        `${comp.id}:${sp.pressed ? 1 : 0}:${sp.pressedKey ?? ''}:${sp.potValue ?? ''}:${sp.lightLevel ?? ''}:${sp.resistanceOhm ?? ''}:${sp.batteryVoltage ?? ''}:${sp.temperatureC ?? ''}:${sp.humidityPct ?? ''}:${sp.tiltX ?? ''}:${sp.tiltZ ?? ''}:${sp.heatsink ? 1 : 0}:${sp.fan ? 1 : 0}`,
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
        const prevOleds = this.latestSnapshot.oledBuffers;
        const prevLcds = this.latestSnapshot.lcdDisplays;
        this.latestSnapshot = {
          ...msg.snapshot,
          oledBuffers:
            Object.keys(msg.snapshot.oledBuffers).length > 0
              ? { ...prevOleds, ...msg.snapshot.oledBuffers }
              : prevOleds,
          lcdDisplays:
            Object.keys(msg.snapshot.lcdDisplays).length > 0
              ? { ...prevLcds, ...msg.snapshot.lcdDisplays }
              : prevLcds,
        };
        if (this.running) {
          const nowMs = this.now();
          const simUs = msg.simulatedUs ?? this.inFlightDurationUs;
          if (!msg.snapshot.halted && simUs > 0) {
            this.pendingPhysicsSec = Math.min(
              MAX_PENDING_PHYSICS_SEC,
              this.pendingPhysicsSec + simUs / 1_000_000,
            );
          }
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
        if (
          msg.snapshot.uartTxBytes &&
          this.physicalLink?.status === 'connected' &&
          this.physicalLinkMode === 'mirror'
        ) {
          const targetId =
            this.physicalLinkTargetMcuId && msg.snapshot.uartTxBytes[this.physicalLinkTargetMcuId]
              ? this.physicalLinkTargetMcuId
              : Object.keys(msg.snapshot.uartTxBytes)[0];
          const bytes = targetId ? msg.snapshot.uartTxBytes[targetId] : undefined;
          if (bytes && bytes.length > 0) {
            void this.physicalLink.write(new Uint8Array(bytes)).catch(() => {
              // Status listener updates physicalLinkError without crashing the simulation tick
            });
          }
        }
        const iot = msg.snapshot.iotEvents ?? [];
        if (iot.length > 0) {
          this.iotLogs = [...this.iotLogs, ...iot].slice(-80);
          if (this.mqttClient && this.mqttClient.status === 'connected') {
            for (const ev of iot) {
              if (ev.protocol === 'mqtt' && ev.direction === 'tx') {
                const extTopic = applyMqttPrefix(this.mqttPrefix, ev.topicOrUrl);
                this.mqttEchoGuard.recordOutbound(extTopic, ev.payload);
                this.mqttClient.publish(extTopic, ev.payload);
              }
            }
          }
        }
        this.syncExternalMqttSubscriptions(msg.snapshot.mqttSubscriptions ?? []);
        this.notifyUi(lines.length > 0 || iot.length > 0);
      } else if (msg.type === 'ready') {
        this.latestSnapshot = msg.snapshot;
        this.error = null;
        this.syncExternalMqttSubscriptions(msg.snapshot.mqttSubscriptions ?? []);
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
      if (this.ambientTempC !== DEFAULT_AMBIENT_TEMP_C) {
        worker.postMessage({ type: 'setAmbientTemp', ambientTempC: this.ambientTempC });
      }
      if (this.workbenchRealism.enabled) {
        worker.postMessage({ type: 'setWorkbenchRealism', realism: this.workbenchRealism });
      }
      if (this.sabotageFaults.length > 0) {
        worker.postMessage({ type: 'setSabotageFaults', faults: this.sabotageFaults });
      }
      if (this.batterySagEnabled) {
        worker.postMessage({ type: 'setBatterySag', enabled: true });
      }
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

  setAmbientTempC(tempC: number) {
    this.ambientTempC = clampAmbientTempC(tempC);
    this.ensureWorker().postMessage({
      type: 'setAmbientTemp',
      ambientTempC: this.ambientTempC,
    } satisfies SimWorkerInMessage);
    this.notifyUi(true);
  }

  setWorkbenchRealism(realism: WorkbenchRealismConfig) {
    this.workbenchRealism = realism;
    this.ensureWorker().postMessage({
      type: 'setWorkbenchRealism',
      realism,
    } satisfies SimWorkerInMessage);
  }

  setSabotageFaults(faults: SabotageFault[]) {
    this.sabotageFaults = faults;
    this.ensureWorker().postMessage({
      type: 'setSabotageFaults',
      faults,
    } satisfies SimWorkerInMessage);
  }

  setBatterySag(enabled: boolean) {
    this.batterySagEnabled = Boolean(enabled);
    this.ensureWorker().postMessage({
      type: 'setBatterySag',
      enabled: this.batterySagEnabled,
    } satisfies SimWorkerInMessage);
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

  private appendSerialLog(line: string) {
    this.serialLogs = [...this.serialLogs, line].slice(-120);
  }

  setPhysicalLinkMode(mode: PhysicalLinkMode) {
    this.physicalLinkMode = mode;
    this.notifyUi(true);
  }

  setPhysicalLinkTargetMcu(mcuId: string | null) {
    this.physicalLinkTargetMcuId = mcuId;
    this.notifyUi(true);
  }

  sendSerialInput(text: string, targetMcuId?: string | null) {
    if (!text) return;
    const bytes = textEnc.encode(text);
    const mcuId = targetMcuId ?? this.physicalLinkTargetMcuId ?? undefined;
    this.ensureWorker().postMessage({
      type: 'serialRx',
      mcuId,
      bytes: Array.from(bytes),
    } satisfies SimWorkerInMessage);
    const display = text.replace(/\r?\n$/, '');
    if (display.length > 0) {
      this.appendSerialLog(`> ${display}`);
    }
    if (this.physicalLink?.status === 'connected' && this.physicalLinkMode === 'mirror') {
      void this.physicalLink.write(bytes).catch(() => {
        // Disconnect/error handled safely by link status listener
      });
    }
    this.notifyUi(true);
  }

  async connectPhysicalLink(
    link: PhysicalLink,
    options: { mode?: PhysicalLinkMode; targetMcuId?: string | null } = {},
  ): Promise<boolean> {
    await this.disconnectPhysicalLink(false);
    if (options.mode) this.physicalLinkMode = options.mode;
    if (options.targetMcuId !== undefined) this.physicalLinkTargetMcuId = options.targetMcuId;

    this.physicalLink = link;
    this.physicalLinkKind = link.kind;
    this.physicalLinkStatus = 'connecting';
    this.physicalLinkError = null;
    this.physicalLineBuffer.clear();

    this.physicalLinkUnsubStatus =
      link.onStatusChange?.((status, error) => {
        this.physicalLinkStatus = status;
        this.physicalLinkError = error;
        if (status === 'disconnected' || status === 'error') {
          this.physicalLineBuffer.flush();
        }
        this.notifyUi(true);
      }) ?? null;

    this.physicalLinkUnsubData = link.onData((bytes) => {
      this.physicalLineBuffer.push(bytes);
      if (this.physicalLinkMode === 'mirror' && bytes.length > 0) {
        this.ensureWorker().postMessage({
          type: 'serialRx',
          mcuId: this.physicalLinkTargetMcuId ?? undefined,
          bytes: Array.from(bytes),
        } satisfies SimWorkerInMessage);
      }
    });

    this.notifyUi(true);
    try {
      await link.connect();
      this.physicalLinkStatus = link.status;
      this.physicalLinkError = link.lastError;
      this.notifyUi(true);
      return link.status === 'connected';
    } catch (err) {
      this.physicalLinkStatus = link.status === 'disconnected' ? 'disconnected' : 'error';
      this.physicalLinkError = err instanceof Error ? err.message : String(err);
      if (this.physicalLinkStatus === 'disconnected') {
        this.physicalLinkKind = null;
      }
      this.notifyUi(true);
      return false;
    }
  }

  async disconnectPhysicalLink(notify = true): Promise<void> {
    if (notify) this.physicalLineBuffer.flush();
    else this.physicalLineBuffer.clear();
    this.physicalLinkUnsubData?.();
    this.physicalLinkUnsubData = null;
    this.physicalLinkUnsubStatus?.();
    this.physicalLinkUnsubStatus = null;
    const prev = this.physicalLink;
    this.physicalLink = null;
    if (prev) {
      try {
        await prev.close();
      } catch {
        // Ignore close errors during teardown
      }
    }
    this.physicalLinkKind = null;
    this.physicalLinkStatus = 'disconnected';
    this.physicalLinkError = null;
    if (notify) this.notifyUi(true);
  }

  private syncExternalMqttSubscriptions(nextFilters: string[]): void {
    this.activeSimMqttSubs = new Set(nextFilters);
    if (!this.mqttClient) {
      this.bridgedExternalSubs.clear();
      return;
    }
    const desiredExternal = new Set(
      nextFilters.map((f) => applyMqttPrefix(this.mqttPrefix, f)),
    );
    for (const prev of Array.from(this.bridgedExternalSubs)) {
      if (!desiredExternal.has(prev)) {
        this.mqttClient.unsubscribe(prev);
        this.bridgedExternalSubs.delete(prev);
      }
    }
    for (const next of desiredExternal) {
      if (!this.bridgedExternalSubs.has(next)) {
        this.mqttClient.subscribe(next);
        this.bridgedExternalSubs.add(next);
      }
    }
  }

  publishMqtt(topic: string, payload: string) {
    this.ensureWorker().postMessage({ type: 'mqttPublish', topic, payload } satisfies SimWorkerInMessage);
    if (this.mqttClient && this.mqttClient.status === 'connected') {
      const extTopic = applyMqttPrefix(this.mqttPrefix, topic);
      this.mqttEchoGuard.recordOutbound(extTopic, payload);
      this.mqttClient.publish(extTopic, payload);
    }
  }

  disconnectMqttWs() {
    this.mqttClient?.disconnect();
    this.mqttClient = null;
    this.mqttEchoGuard.clear();
    this.bridgedExternalSubs.clear();
    this.mqttWsConnected = false;
    this.mqttWsStatus = 'disconnected';
    this.mqttWsError = null;
    this.notifyUi(true);
  }

  connectMqttWs(
    url: string,
    options: { username?: string; password?: string; prefix?: string } = {},
  ) {
    this.mqttClient?.disconnect();
    this.mqttClient = null;
    this.mqttEchoGuard.clear();
    this.bridgedExternalSubs.clear();

    const trimmedUrl = url.trim();
    this.mqttWsUrl = trimmedUrl;
    if (options.prefix !== undefined) {
      this.mqttPrefix = normalizeMqttPrefix(options.prefix);
    }
    this.mqttWsConnected = false;
    this.mqttWsStatus = 'disconnected';
    this.mqttWsError = null;

    if (!trimmedUrl) {
      this.notifyUi(true);
      return;
    }

    const client = new MqttWsClient({
      url: trimmedUrl,
      username: options.username,
      password: options.password,
      webSocketFactory: this.webSocketFactory,
      onStatusChange: (status, err) => {
        this.mqttWsStatus = status;
        this.mqttWsConnected = status === 'connected';
        this.mqttWsError = err;
        this.notifyUi(true);
      },
      onMessage: (extTopic, payload) => {
        const localTopic = stripMqttPrefix(this.mqttPrefix, extTopic);
        if (localTopic === null) return;
        if (this.mqttEchoGuard.consumeIfEcho(extTopic, payload)) return;
        this.ensureWorker().postMessage({
          type: 'mqttPublish',
          topic: localTopic,
          payload,
        } satisfies SimWorkerInMessage);
      },
    });

    this.mqttClient = client;
    this.syncExternalMqttSubscriptions(Array.from(this.activeSimMqttSubs));
    client.connect();
    this.notifyUi(true);
  }

  stepFrame(
    dtSeconds: number,
    distancesBySensorId: Record<string, number | null>,
    irBlackBySensorId: Record<string, boolean>,
    imuMotionBySensorId?: Record<string, ImuMotionSample>,
    wheelEncoders?: WheelEncoderSample,
    dockContacts?: DockContactSample,
    motorLoad?: MotorLoadSample,
    bumperPressedById?: Record<string, boolean>,
    armTouchById?: Record<string, boolean>,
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
      dockContacts,
      motorLoad,
      bumperPressedById,
      armTouchById,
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
      relay2ChStates: this.latestSnapshot.relay2ChStates,
      l298nMotors: this.latestSnapshot.l298nMotors,
      oledBuffers: this.latestSnapshot.oledBuffers,
      lcdDisplays: this.latestSnapshot.lcdDisplays,
      max7219States: this.latestSnapshot.max7219States,
      tftDisplays: this.latestSnapshot.tftDisplays,
      sevenSegStates: this.latestSnapshot.sevenSegStates,
      dcMotorSpeeds: this.latestSnapshot.dcMotorSpeeds,
      stepperAngles: this.latestSnapshot.stepperAngles,
      armAngles: this.latestSnapshot.armAngles,
      neopixelColors: this.latestSnapshot.neopixelColors,
      pwmHistory: { ...this.pwmHistory },
      iotLogs: this.iotLogs,
      mqttWsUrl: this.mqttWsUrl,
      mqttWsConnected: this.mqttWsConnected,
      mqttWsStatus: this.mqttWsStatus,
      mqttWsError: this.mqttWsError,
      mqttPrefix: this.mqttPrefix,
      distanceM: this.latestDistanceM,
      serialLogs: this.serialLogs,
      physicalLinkKind: this.physicalLinkKind,
      physicalLinkStatus: this.physicalLinkStatus,
      physicalLinkError: this.physicalLinkError,
      physicalLinkMode: this.physicalLinkMode,
      physicalLinkTargetMcuId: this.physicalLinkTargetMcuId,
      thermalStates: this.latestSnapshot.thermalStates,
      ambientTempC: this.latestSnapshot.ambientTempC ?? this.ambientTempC,
      error: this.error,
    });
  }

  /**
   * Consumes accumulated MCU-simulated time as deterministic fixed Rapier substeps.
   * Only advances when the worker has actually completed ticks (zero MCU↔physics drift).
   */
  consumePhysicsSubsteps(
    fixedDt = FIXED_PHYSICS_DT_SEC,
    maxSubsteps = MAX_PHYSICS_SUBSTEPS_PER_FRAME,
  ): PhysicsSubstepPlan {
    if (!this.running || this.stalled || this.latestSnapshot.halted) {
      this.pendingPhysicsSec = 0;
      return { steps: 0, stepDt: fixedDt, advancedSec: 0, remainingSec: 0 };
    }
    const plan = planPhysicsSubsteps(this.pendingPhysicsSec, fixedDt, maxSubsteps);
    this.pendingPhysicsSec = plan.remainingSec;
    return plan;
  }

  getPendingPhysicsSec(): number {
    return this.pendingPhysicsSec;
  }

  getPhysicsAlpha(fixedDt = FIXED_PHYSICS_DT_SEC): number {
    if (!this.running || this.stalled || this.latestSnapshot.halted || fixedDt <= 0) return 1;
    return Math.max(0, Math.min(1, this.pendingPhysicsSec / fixedDt));
  }

  clearPendingPhysics(): void {
    this.pendingPhysicsSec = 0;
  }

  dispose() {
    void this.disconnectPhysicalLink(false);
    this.mqttClient?.disconnect();
    this.mqttClient = null;
    this.terminateWorker();
  }
}
