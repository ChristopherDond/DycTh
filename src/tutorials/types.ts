import type { ComponentType, PlacedComponent, WireConnection } from '../catalog/components';
import type { DiagnosticInstrumentKind, DiagnosticInstrumentUsage } from '../sim/sabotage';
import type { SimTelemetry } from '../sim/simBridge';
import type { CircuitFault } from '../sim/solver/types';

export type StepCheck =
  | { kind: 'hasComponent'; type: ComponentType; count?: number }
  | { kind: 'hasWire'; fromType: ComponentType; fromPin: string; toType: ComponentType; toPin: string }
  | { kind: 'ledLit'; minBrightness?: number }
  | { kind: 'noFaults' }
  | { kind: 'hasFault'; faultKind: CircuitFault['kind'] }
  | { kind: 'hasProp'; type: ComponentType; prop: 'heatsink' | 'fan'; value?: boolean }
  | { kind: 'serialContains'; substring: string }
  | { kind: 'servoMoved' }
  | { kind: 'running' }
  | { kind: 'usedInstrument'; instrument: DiagnosticInstrumentKind }
  | { kind: 'all'; checks: StepCheck[] };

export interface TutorialTarget {
  componentType?: ComponentType;
  pinId?: string;
}

export interface TutorialStep {
  id: string;
  title: string;
  instruction: string;
  hint: string;
  target?: TutorialTarget;
  check: StepCheck;
}

export interface TutorialDefinition {
  id: string;
  title: string;
  description: string;
  difficulty: 'iniciante' | 'intermediário';
  starterProjectId?: string;
  steps: TutorialStep[];
}

export interface TutorialProgress {
  completedIds: string[];
  activeTutorialId: string | null;
  stepByTutorial: Record<string, number>;
}

export interface TutorialValidationContext {
  components: PlacedComponent[];
  wires: WireConnection[];
  telemetry: SimTelemetry;
  instrumentUsage?: DiagnosticInstrumentUsage;
}
