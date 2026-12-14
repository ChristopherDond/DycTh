import type { PlacedComponent, WireConnection } from '../catalog/components';

export type DiagnosticInstrumentKind = 'multimeter' | 'oscilloscope' | 'logic_analyzer';

export type SabotageFault =
  | {
      id: string;
      kind: 'broken_wire';
      /** Wire stays rendered in 3D, but is electrically disconnected (open circuit) */
      wireId: string;
      hint?: string;
    }
  | {
      id: string;
      kind: 'resistor_drift';
      /** Resistor looks nominal in 3D bands, but simulates with actualOhm */
      componentId: string;
      actualOhm: number;
      hint?: string;
    }
  | {
      id: string;
      kind: 'shorted_pin';
      /** Component pin internally shorted to GND or open-circuited (burned pin) */
      componentId: string;
      pinId: string;
      mode: 'gnd' | 'open';
      hint?: string;
    }
  | {
      id: string;
      kind: 'undervoltage';
      /** Power supply component delivers actualVoltage instead of nominal */
      componentId: string;
      actualVoltage: number;
      hint?: string;
    };

export interface DiagnosticInstrumentUsage {
  multimeter: boolean;
  oscilloscope: boolean;
  logic_analyzer: boolean;
}

export const EMPTY_INSTRUMENT_USAGE: DiagnosticInstrumentUsage = {
  multimeter: false,
  oscilloscope: false,
  logic_analyzer: false,
};

export interface SabotagedCircuit {
  components: PlacedComponent[];
  wires: WireConnection[];
  /** Pins forced directly to 0V (GND) inside the solver */
  shortedToGndPins: Array<{ componentId: string; pinId: string }>;
  /** Supply voltage overrides by componentId */
  supplyVoltageOverrides: Record<string, number>;
}

/**
 * Applies hidden teacher-injected sabotage faults to the electrical netlist
 * without modifying visual component geometry or visible 3D wires.
 */
export function applySabotageToCircuit(
  components: PlacedComponent[],
  wires: WireConnection[],
  sabotageFaults?: SabotageFault[] | null,
): SabotagedCircuit {
  if (!sabotageFaults || sabotageFaults.length === 0) {
    return {
      components,
      wires,
      shortedToGndPins: [],
      supplyVoltageOverrides: {},
    };
  }

  const brokenWireIds = new Set<string>();
  const resistorOverrides = new Map<string, number>();
  const openPins = new Set<string>();
  const shortedToGndPins: Array<{ componentId: string; pinId: string }> = [];
  const supplyVoltageOverrides: Record<string, number> = {};

  for (const fault of sabotageFaults) {
    if (fault.kind === 'broken_wire') {
      brokenWireIds.add(fault.wireId);
    } else if (fault.kind === 'resistor_drift') {
      resistorOverrides.set(fault.componentId, Math.max(1, fault.actualOhm));
    } else if (fault.kind === 'shorted_pin') {
      if (fault.mode === 'open') {
        openPins.add(`${fault.componentId}:${fault.pinId}`);
      } else {
        shortedToGndPins.push({ componentId: fault.componentId, pinId: fault.pinId });
      }
    } else if (fault.kind === 'undervoltage') {
      supplyVoltageOverrides[fault.componentId] = Math.max(0, fault.actualVoltage);
    }
  }

  const nextComponents =
    resistorOverrides.size === 0
      ? components
      : components.map((c) => {
          const overrideOhm = resistorOverrides.get(c.id);
          if (overrideOhm === undefined || c.type !== 'resistor') return c;
          return { ...c, props: { ...c.props, resistanceOhm: overrideOhm } };
        });

  const nextWires =
    brokenWireIds.size === 0 && openPins.size === 0
      ? wires
      : wires.filter((w) => {
          if (brokenWireIds.has(w.id)) return false;
          if (openPins.has(`${w.fromComponentId}:${w.fromPinId}`)) return false;
          if (openPins.has(`${w.toComponentId}:${w.toPinId}`)) return false;
          return true;
        });

  return {
    components: nextComponents,
    wires: nextWires,
    shortedToGndPins,
    supplyVoltageOverrides,
  };
}
