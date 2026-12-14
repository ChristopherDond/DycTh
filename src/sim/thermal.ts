import { COMPONENT_CATALOG, type ComponentType, type PlacedComponent } from '../catalog/components';
import { computeDcMotorCurrentA, computeHBridgeDrive, type MotorLoadSample } from './hbridge';
import type { CircuitFault, LedVisualState, McuPinDrive, NetDriver, SolvedCircuit } from './solver/types';

export const DEFAULT_AMBIENT_TEMP_C = 25;
export const MIN_AMBIENT_TEMP_C = -40;
export const MAX_AMBIENT_TEMP_C = 80;

export const HEATSINK_RTH_FACTOR = 0.45;
export const FAN_RTH_FACTOR = 0.55;

export interface ThermalParams {
  /** Thermal resistance to ambient (°C/W) without cooling modifiers */
  rTh: number;
  /** Thermal capacitance (J/°C) */
  cTh: number;
  /** Maximum safe operating temperature (°C) before 'overheating' fault */
  tMaxC: number;
}

export interface ComponentThermalState {
  tempC: number;
  powerW: number;
  rThEff: number;
  tMaxC: number;
  overheating: boolean;
}

/**
 * Single thermal parameter table for all power-dissipating component types.
 * Values follow a lumped 1-node thermal RC network: C * dT/dt = P - (T - T_amb) / R_th.
 */
export const THERMAL_PARAMS: Partial<Record<ComponentType, ThermalParams>> = {
  resistor: { rTh: 220, cTh: 0.015, tMaxC: 125 },
  led: { rTh: 350, cTh: 0.01, tMaxC: 85 },
  regulator_7805: { rTh: 65, cTh: 0.12, tMaxC: 125 },
  regulator_ams1117: { rTh: 90, cTh: 0.06, tMaxC: 125 },
  l298n_module: { rTh: 38, cTh: 0.15, tMaxC: 130 },
  tb6612fng: { rTh: 75, cTh: 0.05, tMaxC: 130 },
  dc_motor: { rTh: 45, cTh: 0.18, tMaxC: 105 },
  relay_2ch: { rTh: 85, cTh: 0.09, tMaxC: 95 },
  transistor_npn: { rTh: 200, cTh: 0.02, tMaxC: 125 },
  transistor_pnp: { rTh: 200, cTh: 0.02, tMaxC: 125 },
  mosfet_n: { rTh: 62, cTh: 0.1, tMaxC: 150 },
  ic_555: { rTh: 110, cTh: 0.03, tMaxC: 85 },
  opamp_lm358: { rTh: 120, cTh: 0.03, tMaxC: 85 },
  a4988: { rTh: 55, cTh: 0.05, tMaxC: 135 },
  robot_chassis: { rTh: 35, cTh: 0.25, tMaxC: 110 },
  stepper_nema17: { rTh: 30, cTh: 0.3, tMaxC: 110 },
  servo: { rTh: 70, cTh: 0.08, tMaxC: 90 },
  robot_arm_3dof: { rTh: 45, cTh: 0.18, tMaxC: 95 },
  buzzer: { rTh: 120, cTh: 0.02, tMaxC: 85 },
  arduino_uno: { rTh: 80, cTh: 0.08, tMaxC: 85 },
  arduino_nano: { rTh: 95, cTh: 0.05, tMaxC: 85 },
  arduino_mega: { rTh: 65, cTh: 0.12, tMaxC: 85 },
  rpi_pico: { rTh: 90, cTh: 0.04, tMaxC: 85 },
  rpi_pico_w: { rTh: 80, cTh: 0.045, tMaxC: 85 },
  esp32_devkit: { rTh: 65, cTh: 0.06, tMaxC: 95 },
  esp32_s3: { rTh: 65, cTh: 0.06, tMaxC: 95 },
  rpi_sbc: { rTh: 28, cTh: 0.25, tMaxC: 85 },
};

const MCU_BASE_POWER_W: Partial<Record<ComponentType, number>> = {
  arduino_uno: 5.0 * 0.035,
  arduino_nano: 5.0 * 0.035,
  arduino_mega: 5.0 * 0.06,
  rpi_pico: 3.3 * 0.025,
  rpi_pico_w: 3.3 * 0.055,
  esp32_devkit: 3.3 * 0.08,
  esp32_s3: 3.3 * 0.08,
  rpi_sbc: 5.0 * 0.35,
};

export function clampAmbientTempC(tempC: number): number {
  if (!Number.isFinite(tempC)) return DEFAULT_AMBIENT_TEMP_C;
  return Math.max(MIN_AMBIENT_TEMP_C, Math.min(MAX_AMBIENT_TEMP_C, tempC));
}

export function getThermalParams(type: ComponentType): ThermalParams | null {
  return THERMAL_PARAMS[type] ?? null;
}

export function getEffectiveRth(
  type: ComponentType,
  props?: PlacedComponent['props'],
): number | null {
  const params = THERMAL_PARAMS[type];
  if (!params) return null;
  const heatsinkFactor = props?.heatsink ? HEATSINK_RTH_FACTOR : 1;
  const fanFactor = props?.fan ? FAN_RTH_FACTOR : 1;
  return params.rTh * heatsinkFactor * fanFactor;
}

/**
 * Integrates the thermal RC ODE: C * dT/dt = P - (T - T_amb) / R_th.
 * Uses explicit Euler substepped so h <= 0.25 * tau for unconditional stability
 * (single arithmetic step per tick at typical 16-100ms frame intervals).
 */
export function integrateThermalStep(
  prevTempC: number,
  powerW: number,
  rTh: number,
  cTh: number,
  ambientTempC: number,
  dtSec: number,
): number {
  if (!Number.isFinite(dtSec) || dtSec <= 0 || rTh <= 0 || cTh <= 0) {
    return prevTempC;
  }
  const p = Number.isFinite(powerW) && powerW > 0 ? powerW : 0;
  const tau = rTh * cTh;
  const maxStep = Math.max(1e-4, 0.25 * tau);
  const steps = Math.ceil(dtSec / maxStep);

  if (steps > 1000) {
    // Fallback to exact analytical step only for huge single-jump dtSec (> 250 * tau)
    const tEq = ambientTempC + p * rTh;
    return tEq + (prevTempC - tEq) * Math.exp(-dtSec / tau);
  }

  const h = dtSec / steps;
  let temp = prevTempC;
  for (let i = 0; i < steps; i++) {
    temp += (h / cTh) * (p - (temp - ambientTempC) / rTh);
  }
  return temp;
}

interface ResistorEdge {
  id: string;
  n1: string;
  n2: string;
  ohm: number;
}

interface LedCurrentInjection {
  anodeNet: string;
  cathodeNet: string;
  currentA: number;
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let bestAbs = Math.abs(a[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(a[r][col]);
      if (v > bestAbs) {
        bestAbs = v;
        pivot = r;
      }
    }
    if (bestAbs < 1e-12) continue;
    if (pivot !== col) {
      const tmp = a[col];
      a[col] = a[pivot];
      a[pivot] = tmp;
    }
    const diag = a[col][col];
    for (let c = col; c <= n; c++) a[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = a[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        a[r][c] -= factor * a[col][c];
      }
    }
  }
  return a.map((row) => row[n]);
}

function solveFloatingResistorVoltages(
  resistors: ResistorEdge[],
  netVoltages: Map<string, number>,
  ledInjections: LedCurrentInjection[],
): Map<string, number> {
  const resolved = new Map<string, number>();
  if (resistors.length === 0) return resolved;

  const floatingAdj = new Map<string, Array<{ other: string; g: number }>>();
  const fixedNeighbors = new Map<string, Array<{ v: number; g: number }>>();

  const addFloatingEdge = (a: string, b: string, g: number) => {
    const arr = floatingAdj.get(a);
    if (arr) arr.push({ other: b, g });
    else floatingAdj.set(a, [{ other: b, g }]);
  };
  const addFixedNeighbor = (floatNode: string, v: number, g: number) => {
    const arr = fixedNeighbors.get(floatNode);
    if (arr) arr.push({ v, g });
    else fixedNeighbors.set(floatNode, [{ v, g }]);
  };

  for (const r of resistors) {
    const g = 1 / r.ohm;
    const v1 = netVoltages.get(r.n1);
    const v2 = netVoltages.get(r.n2);
    if (v1 !== undefined && v2 !== undefined) continue;
    if (v1 === undefined && v2 === undefined) {
      addFloatingEdge(r.n1, r.n2, g);
      addFloatingEdge(r.n2, r.n1, g);
    } else if (v1 === undefined && v2 !== undefined) {
      if (!floatingAdj.has(r.n1)) floatingAdj.set(r.n1, []);
      addFixedNeighbor(r.n1, v2, g);
    } else if (v1 !== undefined && v2 === undefined) {
      if (!floatingAdj.has(r.n2)) floatingAdj.set(r.n2, []);
      addFixedNeighbor(r.n2, v1, g);
    }
  }

  if (floatingAdj.size === 0) return resolved;

  const netInjectionA = new Map<string, number>();
  for (const led of ledInjections) {
    if (led.currentA <= 0) continue;
    if (!netVoltages.has(led.anodeNet)) {
      netInjectionA.set(led.anodeNet, (netInjectionA.get(led.anodeNet) ?? 0) - led.currentA);
    }
    if (!netVoltages.has(led.cathodeNet)) {
      netInjectionA.set(led.cathodeNet, (netInjectionA.get(led.cathodeNet) ?? 0) + led.currentA);
    }
  }

  const visited = new Set<string>();
  for (const start of floatingAdj.keys()) {
    if (visited.has(start)) continue;
    const compNodes: string[] = [];
    const queue = [start];
    visited.add(start);
    while (queue.length > 0) {
      const cur = queue.pop()!;
      compNodes.push(cur);
      for (const edge of floatingAdj.get(cur) ?? []) {
        if (!visited.has(edge.other)) {
          visited.add(edge.other);
          queue.push(edge.other);
        }
      }
    }

    const hasBoundary = compNodes.some((n) => (fixedNeighbors.get(n)?.length ?? 0) > 0);
    if (!hasBoundary) continue;

    const k = compNodes.length;
    if (k === 1) {
      const node = compNodes[0];
      let gSum = 0;
      let rhs = netInjectionA.get(node) ?? 0;
      for (const fn of fixedNeighbors.get(node) ?? []) {
        gSum += fn.g;
        rhs += fn.g * fn.v;
      }
      if (gSum > 0) resolved.set(node, rhs / gSum);
      continue;
    }

    const indexByNode = new Map(compNodes.map((n, i) => [n, i]));
    if (k <= 32) {
      const mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
      const rhs = new Array<number>(k).fill(0);
      for (let i = 0; i < k; i++) {
        const node = compNodes[i];
        let gSum = 0;
        let b = netInjectionA.get(node) ?? 0;
        for (const fn of fixedNeighbors.get(node) ?? []) {
          gSum += fn.g;
          b += fn.g * fn.v;
        }
        for (const edge of floatingAdj.get(node) ?? []) {
          gSum += edge.g;
          const j = indexByNode.get(edge.other);
          if (j !== undefined) mat[i][j] -= edge.g;
        }
        mat[i][i] += gSum;
        rhs[i] = b;
      }
      const sol = solveLinearSystem(mat, rhs);
      for (let i = 0; i < k; i++) {
        if (Number.isFinite(sol[i])) resolved.set(compNodes[i], sol[i]);
      }
    } else {
      const vals = new Float64Array(k);
      for (let iter = 0; iter < 40; iter++) {
        for (let i = 0; i < k; i++) {
          const node = compNodes[i];
          let gSum = 0;
          let sum = netInjectionA.get(node) ?? 0;
          for (const fn of fixedNeighbors.get(node) ?? []) {
            gSum += fn.g;
            sum += fn.g * fn.v;
          }
          for (const edge of floatingAdj.get(node) ?? []) {
            gSum += edge.g;
            const j = indexByNode.get(edge.other);
            if (j !== undefined) sum += edge.g * vals[j];
          }
          if (gSum > 0) vals[i] = sum / gSum;
        }
      }
      for (let i = 0; i < k; i++) resolved.set(compNodes[i], vals[i]);
    }
  }

  return resolved;
}

export interface ThermalPowerSolveInput {
  components: PlacedComponent[];
  halted: boolean;
  getPinNet: (compId: string, pinId: string) => string;
  netVoltages: Map<string, number>;
  effectiveSource: (net: string) => { voltage: number; seriesOhm: number; driver?: NetDriver } | null;
  ledStates: Record<string, LedVisualState>;
  buzzerFreqs: Record<string, number>;
  relayStates: Record<string, boolean>;
  activeRegulators: Set<string>;
  mcuOutputs: Record<string, Record<string, McuPinDrive>>;
  robotBindings: SolvedCircuit['robotBindings'];
  l298nBindings: SolvedCircuit['l298nBindings'];
  servoBindings: SolvedCircuit['servoBindings'];
  stepperBindings: SolvedCircuit['stepperBindings'];
  armAngles: SolvedCircuit['armAngles'];
  motorLoad?: MotorLoadSample;
}

/**
 * Estimates electrical power dissipation (W) for each component from solved node
 * voltages, LED currents, active bindings, and documented component approximations:
 * - Resistors: exact nodal KCL over direct + floating resistor nets (P = ΔV² / R).
 * - LEDs: P = Vf * I using solver current (Vf ≈ 2.0 V).
 * - 7805 linear regulator: P = (V_in - 5.0) * I_load + V_in * 5 mA (load current summed
 *   from powered devices and resistors driven by the regulator's OUT net).
 * - L298N / A4988 / Robot DC chassis / Stepper / Servo / Arm / Buzzer: behavioral losses
 *   derived from supply voltage, H-bridge PWM duty, and nominal active/idle currents.
 * - MCUs: nominal quiescent core power (V * I_quiescent) + GPIO driver loss (I_pin² * 25 Ω).
 */
export function computeComponentPowerW(input: ThermalPowerSolveInput): Record<string, number> {
  const powerW: Record<string, number> = {};
  if (input.halted) return powerW;

  const {
    components,
    getPinNet,
    netVoltages,
    effectiveSource,
    ledStates,
    buzzerFreqs,
    relayStates,
    activeRegulators,
    mcuOutputs,
    robotBindings,
    l298nBindings,
    servoBindings,
    stepperBindings,
    armAngles,
  } = input;

  // 1. Collect resistors & LED current injections for nodal KCL
  const resistors: ResistorEdge[] = [];
  const ledInjections: LedCurrentInjection[] = [];
  for (const comp of components) {
    if (comp.type === 'resistor') {
      resistors.push({
        id: comp.id,
        n1: getPinNet(comp.id, 'P1'),
        n2: getPinNet(comp.id, 'P2'),
        ohm: Math.max(1, comp.props?.resistanceOhm ?? 220),
      });
    } else if (comp.type === 'led') {
      const st = ledStates[comp.id];
      const currentA = (st?.currentMa ?? 0) / 1000;
      if (currentA > 0) {
        powerW[comp.id] = 2.0 * currentA;
        ledInjections.push({
          anodeNet: getPinNet(comp.id, 'A'),
          cathodeNet: getPinNet(comp.id, 'K'),
          currentA,
        });
      }
    }
  }

  const floatingV = solveFloatingResistorVoltages(resistors, netVoltages, ledInjections);
  const getResNodeV = (net: string): number | undefined => netVoltages.get(net) ?? floatingV.get(net);

  const regulatorExtraLoadA = new Map<string, number>();
  const gpioLoadA = new Map<string, Map<string, number>>();
  const addGpioLoad = (mcuId: string, pinId: string, currentA: number) => {
    let m = gpioLoadA.get(mcuId);
    if (!m) {
      m = new Map();
      gpioLoadA.set(mcuId, m);
    }
    m.set(pinId, (m.get(pinId) ?? 0) + currentA);
  };

  for (const r of resistors) {
    const v1 = getResNodeV(r.n1);
    const v2 = getResNodeV(r.n2);
    if (v1 !== undefined && v2 !== undefined) {
      const dv = v1 - v2;
      const iAbs = Math.abs(dv) / r.ohm;
      powerW[r.id] = (dv * dv) / r.ohm;

      // Attribute current from direct drivers (7805 OUT or MCU GPIO) on resistor endpoints
      if (iAbs > 0) {
        const s1 = netVoltages.has(r.n1) ? effectiveSource(r.n1)?.driver : undefined;
        const s2 = netVoltages.has(r.n2) ? effectiveSource(r.n2)?.driver : undefined;
        if ((s1?.kind === '5v' || s1?.kind === '3v3') && activeRegulators.has(s1.componentId) && v1 > v2) {
          regulatorExtraLoadA.set(s1.componentId, (regulatorExtraLoadA.get(s1.componentId) ?? 0) + iAbs);
        } else if ((s2?.kind === '5v' || s2?.kind === '3v3') && activeRegulators.has(s2.componentId) && v2 > v1) {
          regulatorExtraLoadA.set(s2.componentId, (regulatorExtraLoadA.get(s2.componentId) ?? 0) + iAbs);
        }
        if (s1?.kind === 'gpio') addGpioLoad(s1.componentId, s1.pinId, iAbs);
        if (s2?.kind === 'gpio') addGpioLoad(s2.componentId, s2.pinId, iAbs);
      }
    }
  }

  // Attribute LED GPIO loads (for LEDs without series resistor, effectiveSource still identifies GPIO)
  for (const comp of components) {
    if (comp.type !== 'led') continue;
    const iA = (ledStates[comp.id]?.currentMa ?? 0) / 1000;
    if (iA <= 0) continue;
    const srcA = effectiveSource(getPinNet(comp.id, 'A'));
    const srcK = effectiveSource(getPinNet(comp.id, 'K'));
    if (srcA?.seriesOhm === 0 && srcA.driver?.kind === 'gpio') {
      addGpioLoad(srcA.driver.componentId, srcA.driver.pinId, iA);
    } else if (srcK?.seriesOhm === 0 && srcK.driver?.kind === 'gpio') {
      addGpioLoad(srcK.driver.componentId, srcK.driver.pinId, iA);
    }
  }

  const hbridgeCmd = (mcuId: string | undefined, pins: Record<string, string> | undefined) => {
    if (!mcuId || !pins) return { left: 0, right: 0 };
    const drive = mcuOutputs[mcuId] ?? {};
    const isHigh = (pin?: string) => (pin ? Boolean(drive[pin]?.high) : false);
    const dutyOf = (pin?: string) => (pin ? (drive[pin]?.duty ?? 1) : 1);
    return computeHBridgeDrive(
      isHigh(pins.in1),
      isHigh(pins.in2),
      dutyOf(pins.ena),
      isHigh(pins.in3),
      isHigh(pins.in4),
      dutyOf(pins.enb),
    );
  };

  const isPoweredPair = (vccNet: string, gndNet: string): boolean => {
    const vcc = netVoltages.get(vccNet) ?? 0;
    const gnd = netVoltages.get(gndNet);
    return vcc >= 3.0 && gnd === 0;
  };

  const supplyLoadByDriverA = new Map<string, number>();
  const recordSupplyLoad = (compId: string, pinId: string, loadA: number) => {
    const src = effectiveSource(getPinNet(compId, pinId));
    if (src?.driver) {
      supplyLoadByDriverA.set(
        src.driver.componentId,
        (supplyLoadByDriverA.get(src.driver.componentId) ?? 0) + loadA,
      );
    }
  };

  const servoById = new Map(servoBindings.map((b) => [b.servoId, b]));
  const l298nById = new Map(l298nBindings.map((b) => [b.moduleId, b]));

  for (const comp of components) {
    if (comp.type === 'servo') {
      const binding = servoById.get(comp.id);
      const powered = binding?.powered ?? isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'));
      if (powered) {
        const activeDrive = binding ? Boolean(mcuOutputs[binding.mcuId]?.[binding.sigPin]?.outputActive) : false;
        powerW[comp.id] = activeDrive ? 0.45 : 0.08;
        recordSupplyLoad(comp.id, 'VCC', activeDrive ? 0.18 : 0.015);
      }
    } else if (comp.type === 'robot_arm_3dof') {
      const arm = armAngles[comp.id];
      if (arm?.powered) {
        const active =
          Math.abs(arm.baseDeg - 90) > 1 ||
          Math.abs(arm.shoulderDeg - 90) > 1 ||
          Math.abs(arm.elbowDeg - 90) > 1 ||
          Math.abs(arm.gripDeg - 90) > 1;
        powerW[comp.id] = active ? 1.2 : 0.25;
        recordSupplyLoad(comp.id, 'VCC', active ? 0.32 : 0.05);
      }
    } else if (comp.type === 'buzzer') {
      if ((buzzerFreqs[comp.id] ?? 0) >= 40) {
        powerW[comp.id] = 0.12;
      }
    } else if (comp.type === 'l298n_module') {
      const b = l298nById.get(comp.id);
      if (b) {
        const cmd = hbridgeCmd(b.mcuId, b.pins);
        const iLeft = input.motorLoad
          ? computeDcMotorCurrentA(cmd.left, b.supplyVoltage, input.motorLoad.left)
          : Math.abs(cmd.left) * 0.55 * (b.supplyVoltage / 5.0);
        const iRight = input.motorLoad
          ? computeDcMotorCurrentA(cmd.right, b.supplyVoltage, input.motorLoad.right)
          : Math.abs(cmd.right) * 0.55 * (b.supplyVoltage / 5.0);
        powerW[comp.id] = 0.18 + 2.0 * (iLeft + iRight);
        recordSupplyLoad(comp.id, 'VCC', 0.036 + iLeft + iRight);
      }
    } else if (comp.type === 'robot_chassis') {
      if (robotBindings.chassisId === comp.id && (robotBindings.supplyVoltage ?? 0) >= 3.0) {
        const vSup = robotBindings.supplyVoltage!;
        const cmd = hbridgeCmd(robotBindings.mcuId, robotBindings.pins);
        const payloadScale = 1 + 0.4 * (comp.props?.payloadMassKg ?? 0);
        if (input.motorLoad) {
          const slipL = Math.max(0, Math.min(1, input.motorLoad.left));
          const slipR = Math.max(0, Math.min(1, input.motorLoad.right));
          const iLeft = computeDcMotorCurrentA(cmd.left, vSup, slipL);
          const iRight = computeDcMotorCurrentA(cmd.right, vSup, slipR);
          // At free spin ~25% of electrical input dissipates as heat; at full stall 100% becomes winding heat
          const windingLossW = vSup * (iLeft * (0.25 + 0.75 * slipL) + iRight * (0.25 + 0.75 * slipR));
          powerW[comp.id] = 0.15 + windingLossW * payloadScale;
          recordSupplyLoad(comp.id, 'VCC', 0.05 + iLeft + iRight);
        } else {
          const driveSum = Math.abs(cmd.left) + Math.abs(cmd.right);
          powerW[comp.id] = 0.15 + driveSum * (0.55 + 0.12 * vSup) * payloadScale;
          recordSupplyLoad(comp.id, 'VCC', 0.05 + driveSum * 0.25);
        }
      }
    } else if (comp.type === 'a4988') {
      const sb = stepperBindings.find((s) => s.driverId === comp.id);
      if (sb?.powered) {
        const drive = sb.mcuId ? mcuOutputs[sb.mcuId] : undefined;
        const enDrive = sb.enPin ? drive?.[sb.enPin] : undefined;
        const enabled = enDrive?.outputActive ? !enDrive.high : true;
        const stepDrive = sb.stepPin ? drive?.[sb.stepPin] : undefined;
        const stepping = enabled && Boolean(stepDrive?.high || (stepDrive?.freqHz ?? 0) >= 20);
        const vMot = netVoltages.get(getPinNet(comp.id, 'VMOT')) ?? 7.4;
        powerW[comp.id] = enabled ? 0.65 + 0.08 * vMot + (stepping ? 0.35 : 0) : 0.05;
        recordSupplyLoad(comp.id, 'VMOT', enabled ? 0.35 : 0.01);
      }
    } else if (comp.type === 'stepper_nema17') {
      const sb = stepperBindings.find((s) => s.motorId === comp.id && s.powered);
      if (sb) {
        const drive = sb.mcuId ? mcuOutputs[sb.mcuId] : undefined;
        const enDrive = sb.enPin ? drive?.[sb.enPin] : undefined;
        const enabled = enDrive?.outputActive ? !enDrive.high : true;
        const stepDrive = sb.stepPin ? drive?.[sb.stepPin] : undefined;
        const stepping = enabled && Boolean(stepDrive?.high || (stepDrive?.freqHz ?? 0) >= 20);
        if (enabled) {
          powerW[comp.id] = 1.6 + (stepping ? 0.45 : 0);
        }
      }
    } else if (comp.type === 'relay_5v' && relayStates[comp.id]) {
      recordSupplyLoad(comp.id, 'VCC', 0.07);
    } else if (comp.type === 'neopixel' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      recordSupplyLoad(comp.id, 'VCC', 0.06);
    } else if (
      (comp.type === 'oled_ssd1306' ||
        comp.type === 'lcd_16x2' ||
        comp.type === 'dht22' ||
        comp.type === 'mpu6050' ||
        comp.type === 'hcsr04' ||
        comp.type === 'ir_sensor' ||
        comp.type === 'microsd_module' ||
        comp.type === 'nrf24_radio') &&
      isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))
    ) {
      const ma =
        comp.type === 'microsd_module' ? 0.045 : comp.type === 'lcd_16x2' ? 0.025 : comp.type === 'oled_ssd1306' ? 0.02 : 0.015;
      recordSupplyLoad(comp.id, 'VCC', ma);
    } else if (COMPONENT_CATALOG[comp.type].isMcu) {
      const baseW = MCU_BASE_POWER_W[comp.type] ?? 0.175;
      let gpioOhmicW = 0;
      const pinLoads = gpioLoadA.get(comp.id);
      if (pinLoads) {
        for (const iPin of pinLoads.values()) {
          gpioOhmicW += iPin * iPin * 25;
        }
      }
      powerW[comp.id] = baseW + gpioOhmicW;
      // If MCU has a 5V pin wired to a regulator's OUT, count MCU load on regulator
      const fiveVPin = COMPONENT_CATALOG[comp.type].pins.find((p) => p.role === 'power_5v');
      if (fiveVPin) {
        const mcuSupplyMa = comp.type === 'rpi_sbc' ? 0.35 : comp.type === 'arduino_mega' ? 0.06 : 0.035;
        const src = effectiveSource(getPinNet(comp.id, fiveVPin.id));
        if (src?.driver && src.driver.componentId !== comp.id && activeRegulators.has(src.driver.componentId)) {
          supplyLoadByDriverA.set(
            src.driver.componentId,
            (supplyLoadByDriverA.get(src.driver.componentId) ?? 0) + mcuSupplyMa,
          );
        }
      }
    }
  }

  // 7805 (5.0V) and AMS1117 (3.3V) linear regulators: P = (V_in - V_out) * I_load + V_in * I_q
  const compById = new Map(components.map((c) => [c.id, c]));
  for (const regId of activeRegulators) {
    const isAms = compById.get(regId)?.type === 'regulator_ams1117';
    const vOut = isAms ? 3.3 : 5.0;
    const vIn = netVoltages.get(getPinNet(regId, isAms ? 'VIN' : 'IN')) ?? vOut;
    const iLoadA = (supplyLoadByDriverA.get(regId) ?? 0) + (regulatorExtraLoadA.get(regId) ?? 0);
    powerW[regId] = Math.max(0, vIn - vOut) * iLoadA + vIn * 0.005;
  }

  for (const comp of components) {
    if (comp.type === 'dc_motor') {
      const vPlus = netVoltages.get(getPinNet(comp.id, 'M+'));
      const vMinus = netVoltages.get(getPinNet(comp.id, 'M-'));
      if (vPlus !== undefined && vMinus !== undefined) {
        const dv = Math.abs(vPlus - vMinus);
        if (dv >= 0.8) powerW[comp.id] = dv * (0.14 + (dv / 5.0) * 0.15) * 0.35;
      }
    } else if (comp.type === 'relay_2ch' && relayStates[comp.id]) {
      powerW[comp.id] = 0.35;
    } else if (comp.type === 'tb6612fng' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      powerW[comp.id] = 0.08;
    }
  }

  return powerW;
}

export function buildOverheatingFaults(
  components: PlacedComponent[],
  thermalStates: Record<string, ComponentThermalState>,
): CircuitFault[] {
  const faults: CircuitFault[] = [];
  for (const comp of components) {
    const st = thermalStates[comp.id];
    if (!st?.overheating) continue;
    faults.push({
      id: `overheat-${comp.id}`,
      severity: 'error',
      kind: 'overheating',
      componentId: comp.id,
      message: `Superaquecimento em ${comp.label} (${st.tempC.toFixed(1)}°C > máx ${st.tMaxC}°C)!`,
      explanation: `${comp.label} está dissipando ${st.powerW.toFixed(2)} W com R_th = ${st.rThEff.toFixed(0)} °C/W, atingindo ${st.tempC.toFixed(1)} °C (limite ${st.tMaxC} °C).`,
      suggestedAction:
        comp.type === 'resistor'
          ? 'Aumente a resistência (Ω), reduza a tensão ou ative Dissipador/Ventilador nas propriedades da peça.'
          : 'Reduza a carga/tensão ou ative Dissipador e Ventilador nas propriedades do componente.',
      targets: [comp.id],
    });
  }
  return faults;
}
