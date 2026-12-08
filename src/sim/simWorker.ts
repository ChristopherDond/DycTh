import { PlacedComponent, WireConnection } from '../catalog/components';
import { CircuitFault, LedVisualState, McuPinDrive, solveCircuit, SolvedCircuit } from './circuitSolver';
import { computeHBridgeDrive, MotorCommand } from './hbridge';
import { AvrUnoRunner } from './mcu/avrRunner';
import { Esp32WasmRunner } from './mcu/esp32Runner';
import { Rp2040PicoRunner } from './mcu/rp2040Runner';
import { Hcsr04SensorInput, IrSensorInput, McuRunner } from './mcu/types';

export type SimWorkerInMessage =
  | { type: 'syncCircuit'; components: PlacedComponent[]; wires: WireConnection[]; resetMcus?: boolean }
  | {
      type: 'tick';
      durationUs: number;
      distancesBySensorId: Record<string, number | null>;
      irBlackBySensorId: Record<string, boolean>;
    }
  | { type: 'reset' };

export interface SimTickSnapshot {
  faults: CircuitFault[];
  halted: boolean;
  ledStates: Record<string, LedVisualState>;
  servoAngles: Record<string, number>;
  buzzerFreqs: Record<string, number>;
  mcuOutputs: Record<string, Record<string, McuPinDrive>>;
  motors: MotorCommand;
  robotBindings: SolvedCircuit['robotBindings'];
  hcsr04Bindings: SolvedCircuit['hcsr04Bindings'];
  irBindings: SolvedCircuit['irBindings'];
  servoBindings: SolvedCircuit['servoBindings'];
  serialLines: string[];
  diagnostics: string[];
}

export type SimWorkerOutMessage =
  | { type: 'ready'; snapshot: SimTickSnapshot }
  | { type: 'tickResult'; snapshot: SimTickSnapshot }
  | { type: 'error'; message: string };

let components: PlacedComponent[] = [];
let wires: WireConnection[] = [];
const runners = new Map<string, McuRunner>();
const runnerKeys = new Map<string, string>();
let mcuOutputs: Record<string, Record<string, McuPinDrive>> = {};

function createRunner(comp: PlacedComponent): McuRunner | null {
  const payload = comp.props?.hexOrBin;
  if (!payload) return null;
  if (comp.type === 'arduino_uno') {
    return new AvrUnoRunner(payload);
  }
  if (comp.type === 'rpi_pico') {
    const fmt = comp.props?.binaryFormat;
    return new Rp2040PicoRunner(payload, fmt === 'hex' || fmt === 'uf2' ? fmt : 'bin');
  }
  if (comp.type === 'esp32_devkit') {
    return new Esp32WasmRunner(payload);
  }
  return null;
}

function syncRunners(forceReset = false) {
  const activeIds = new Set<string>();
  for (const comp of components) {
    if (comp.type !== 'arduino_uno' && comp.type !== 'rpi_pico' && comp.type !== 'esp32_devkit') {
      continue;
    }
    activeIds.add(comp.id);
    const sig = `${comp.type}:${comp.props?.binaryFormat ?? ''}:${comp.props?.hexOrBin ?? ''}`;
    if (forceReset || !runners.has(comp.id) || runnerKeys.get(comp.id) !== sig) {
      const r = createRunner(comp);
      if (r) {
        runners.set(comp.id, r);
        runnerKeys.set(comp.id, sig);
      } else {
        runners.delete(comp.id);
        runnerKeys.delete(comp.id);
      }
      delete mcuOutputs[comp.id];
    }
  }
  for (const id of Array.from(runners.keys())) {
    if (!activeIds.has(id)) {
      runners.delete(id);
      runnerKeys.delete(id);
      delete mcuOutputs[id];
    }
  }
}

function buildSnapshot(serialLines: string[], diagnostics: string[]): SimTickSnapshot {
  const solved = solveCircuit(components, wires, mcuOutputs);
  let motors: MotorCommand = { left: 0, right: 0 };

  if (!solved.halted && solved.robotBindings.mcuId && solved.robotBindings.pins) {
    const mcuDrive = mcuOutputs[solved.robotBindings.mcuId] ?? {};
    const p = solved.robotBindings.pins;
    const isHigh = (pin?: string) => (pin ? Boolean(mcuDrive[pin]?.high) : false);
    const dutyOf = (pin?: string) => (pin ? (mcuDrive[pin]?.duty ?? 1) : 1);
    motors = computeHBridgeDrive(
      isHigh(p.in1),
      isHigh(p.in2),
      dutyOf(p.ena),
      isHigh(p.in3),
      isHigh(p.in4),
      dutyOf(p.enb),
    );
  }

  return {
    faults: solved.faults,
    halted: solved.halted,
    ledStates: solved.ledStates,
    servoAngles: solved.servoAngles,
    buzzerFreqs: solved.buzzerFreqs,
    mcuOutputs: { ...mcuOutputs },
    motors,
    robotBindings: solved.robotBindings,
    hcsr04Bindings: solved.hcsr04Bindings,
    irBindings: solved.irBindings,
    servoBindings: solved.servoBindings,
    serialLines,
    diagnostics,
  };
}

self.onmessage = (event: MessageEvent<SimWorkerInMessage>) => {
  const msg = event.data;
  try {
    if (msg.type === 'syncCircuit') {
      components = msg.components;
      wires = msg.wires;
      syncRunners(Boolean(msg.resetMcus));
      self.postMessage({ type: 'ready', snapshot: buildSnapshot([], []) } satisfies SimWorkerOutMessage);
    } else if (msg.type === 'reset') {
      mcuOutputs = {};
      for (const r of runners.values()) r.reset();
      self.postMessage({ type: 'ready', snapshot: buildSnapshot([], []) } satisfies SimWorkerOutMessage);
    } else if (msg.type === 'tick') {
      const preSolved = solveCircuit(components, wires, mcuOutputs);
      const serialLines: string[] = [];
      const diagnostics: string[] = [];

      if (!preSolved.halted) {
        for (const [mcuId, runner] of runners.entries()) {
          const hcsr: Hcsr04SensorInput[] = preSolved.hcsr04Bindings
            .filter((b) => b.mcuId === mcuId && b.powered)
            .map((b) => ({
              sensorId: b.sensorId,
              trigPin: b.trigPin,
              echoPin: b.echoPin,
              distanceM: msg.distancesBySensorId[b.sensorId] ?? null,
            }));

          const irs: IrSensorInput[] = preSolved.irBindings
            .filter((b) => b.mcuId === mcuId && b.powered)
            .map((b) => ({
              sensorId: b.sensorId,
              outPin: b.outPin,
              detectedBlack: msg.irBlackBySensorId[b.sensorId] ?? false,
            }));

          const stepRes = runner.step(
            msg.durationUs,
            preSolved.mcuInputs[mcuId] ?? {},
            hcsr,
            irs,
          );
          mcuOutputs[mcuId] = stepRes.pins;
          serialLines.push(...stepRes.serialLines);
          diagnostics.push(...stepRes.diagnostics);
        }
      }

      self.postMessage({
        type: 'tickResult',
        snapshot: buildSnapshot(serialLines, diagnostics),
      } satisfies SimWorkerOutMessage);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({ type: 'error', message } satisfies SimWorkerOutMessage);
  }
};
