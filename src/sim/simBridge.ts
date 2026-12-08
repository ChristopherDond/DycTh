import type { PlacedComponent, WireConnection } from '../catalog/components';
import type { CircuitFault, LedVisualState, McuPinDrive, SolvedCircuit } from './circuitSolver';
import type { MotorCommand } from './hbridge';
import type { ImuMotionSample, SimTickSnapshot, SimWorkerInMessage, SimWorkerOutMessage } from './simWorker';

export interface SimTelemetry {
  running: boolean;
  timeScale: number;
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
  relayStates: Record<string, boolean>;
  l298nMotors: Record<string, MotorCommand>;
  oledBuffers: Record<string, Uint8Array>;
  neopixelColors: Record<string, string[]>;
  pwmHistory: Record<string, number[]>;
  distanceM: number | null;
  serialLogs: string[];
  error: string | null;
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
  relayStates: {},
  l298nMotors: {},
  oledBuffers: {},
  neopixelColors: {},
  serialLines: [],
  diagnostics: [],
};

/**
 * Coordinates the multi-MCU Web Worker (avr8js / rp2040js / @hdevlop/esp32-wasm)
 * and the electrical netlist solver with the 60 Hz 3D scene.
 */
export class SimBridge {
  private worker: Worker | null = null;
  private workerBusy = false;
  private lastComponents: PlacedComponent[] = [];
  private lastWires: WireConnection[] = [];

  public running = false;
  public timeScale = 1.0;
  public latestSnapshot: SimTickSnapshot = EMPTY_SNAPSHOT;
  public latestDistanceM: number | null = null;
  public serialLogs: string[] = [];
  public pwmHistory: Record<string, number[]> = {};
  public error: string | null = null;

  private onUiUpdate?: (telemetry: SimTelemetry) => void;
  private lastUiNotify = 0;

  constructor(onUiUpdate?: (telemetry: SimTelemetry) => void) {
    this.onUiUpdate = onUiUpdate;
    this.ensureWorker();
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./simWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<SimWorkerOutMessage>) => {
      const msg = event.data;
      this.workerBusy = false;
      if (msg.type === 'tickResult') {
        this.latestSnapshot = msg.snapshot;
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
        this.notifyUi(lines.length > 0);
      } else if (msg.type === 'ready') {
        this.latestSnapshot = msg.snapshot;
        this.error = null;
        this.notifyUi(true);
      } else if (msg.type === 'error') {
        this.error = msg.message;
        this.running = false;
        this.notifyUi(true);
      }
    };
    this.worker = worker;
    if (this.lastComponents.length > 0) {
      worker.postMessage({
        type: 'syncCircuit',
        components: this.lastComponents,
        wires: this.lastWires,
        resetMcus: false,
      } satisfies SimWorkerInMessage);
    }
    return worker;
  }

  syncCircuit(components: PlacedComponent[], wires: WireConnection[], resetMcus = false) {
    this.lastComponents = components;
    this.lastWires = wires;
    const msg: SimWorkerInMessage = { type: 'syncCircuit', components, wires, resetMcus };
    if (resetMcus) {
      this.serialLogs = [];
      this.error = null;
      this.workerBusy = false;
    }
    this.ensureWorker().postMessage(msg);
  }

  setRunning(running: boolean) {
    this.running = running;
    if (!running) {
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
    this.notifyUi(true);
  }

  reset() {
    this.running = false;
    this.workerBusy = false;
    this.serialLogs = [];
    this.pwmHistory = {};
    this.error = null;
    const msg: SimWorkerInMessage = { type: 'reset' };
    this.ensureWorker().postMessage(msg);
    this.notifyUi(true);
  }

  clearSerial() {
    this.serialLogs = [];
    this.notifyUi(true);
  }

  stepFrame(
    dtSeconds: number,
    distancesBySensorId: Record<string, number | null>,
    irBlackBySensorId: Record<string, boolean>,
    imuMotionBySensorId?: Record<string, ImuMotionSample>,
  ) {
    const firstDist = Object.values(distancesBySensorId)[0] ?? null;
    this.latestDistanceM = firstDist;
    if (!this.running || this.workerBusy) return;

    const clampedDt = Math.min(dtSeconds, 0.05);
    const durationUs = Math.round(clampedDt * this.timeScale * 1_000_000);
    if (durationUs <= 0) return;

    this.workerBusy = true;
    const msg: SimWorkerInMessage = {
      type: 'tick',
      durationUs,
      distancesBySensorId,
      irBlackBySensorId,
      imuMotionBySensorId,
    };
    this.ensureWorker().postMessage(msg);
  }

  private notifyUi(force: boolean) {
    if (!this.onUiUpdate) return;
    const now = performance.now();
    if (!force && now - this.lastUiNotify < 90) return;
    this.lastUiNotify = now;
    this.onUiUpdate({
      running: this.running,
      timeScale: this.timeScale,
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
      relayStates: this.latestSnapshot.relayStates,
      l298nMotors: this.latestSnapshot.l298nMotors,
      oledBuffers: this.latestSnapshot.oledBuffers,
      neopixelColors: this.latestSnapshot.neopixelColors,
      pwmHistory: { ...this.pwmHistory },
      distanceM: this.latestDistanceM,
      serialLogs: this.serialLogs,
      error: this.error,
    });
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.workerBusy = false;
  }
}
