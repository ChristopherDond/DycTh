import type { PlacedComponent, WireConnection } from '../catalog/components';
import type { MotorLoadSample } from './hbridge';
import { solveCircuitInternal, type SolveCircuitOptions } from './solver/solveComponents';
import type { McuPinDrive, SolvedCircuit } from './solver/types';

export type {
  CircuitFault,
  LedVisualState,
  McuPinDrive,
  NodeMeasurement,
  PowerBudget,
  SolvedCircuit,
} from './solver/types';
export type { SolveCircuitOptions } from './solver/solveComponents';

export {
  clearCircuitSolverCache,
  getBreadboardBusKey,
  measureCircuitNodes,
} from './solver/graph';

/**
 * Uncached electrical netlist & safety solver (kept for cache equivalence tests and benchmarks).
 */
export function solveCircuitUncached(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>> = {},
  motorLoad?: MotorLoadSample,
  options?: SolveCircuitOptions,
): SolvedCircuit {
  return solveCircuitInternal(components, wires, mcuOutputs, false, motorLoad, options);
}

/**
 * Pure electrical netlist & safety solver.
 * Builds conductive nets from wires, breadboard busbars, relays, and closed switches,
 * computes resistor-limited LED currents, detects shorts/overvoltage/overcurrent,
 * and resolves dynamic MCU pin bindings for sensors and actuators.
 */
export function solveCircuit(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>> = {},
  motorLoad?: MotorLoadSample,
  options?: SolveCircuitOptions,
): SolvedCircuit {
  return solveCircuitInternal(components, wires, mcuOutputs, true, motorLoad, options);
}
