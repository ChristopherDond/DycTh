import type { StepCheck, TutorialProgress, TutorialStep, TutorialValidationContext } from './types';

const STORAGE_KEY = 'dycth_tutorial_progress_v1';

export function validateTutorialCheck(check: StepCheck, ctx: TutorialValidationContext): boolean {
  switch (check.kind) {
    case 'hasComponent': {
      const count = ctx.components.filter((c) => c.type === check.type).length;
      return count >= (check.count ?? 1);
    }
    case 'hasWire': {
      const byId = new Map(ctx.components.map((c) => [c.id, c]));
      return ctx.wires.some((w) => {
        const fromComp = byId.get(w.fromComponentId);
        const toComp = byId.get(w.toComponentId);
        if (!fromComp || !toComp) return false;
        const forward =
          fromComp.type === check.fromType &&
          w.fromPinId === check.fromPin &&
          toComp.type === check.toType &&
          w.toPinId === check.toPin;
        const reverse =
          toComp.type === check.fromType &&
          w.toPinId === check.fromPin &&
          fromComp.type === check.toType &&
          w.fromPinId === check.toPin;
        return forward || reverse;
      });
    }
    case 'ledLit': {
      const minB = check.minBrightness ?? 0.05;
      return Object.values(ctx.telemetry.ledStates).some((st) => !st.burnedOut && st.brightness >= minB);
    }
    case 'noFaults':
      return ctx.telemetry.faults.length === 0;
    case 'hasFault':
      return ctx.telemetry.faults.some((f) => f.kind === check.faultKind);
    case 'hasProp': {
      const expected = check.value ?? true;
      return ctx.components.some(
        (c) => c.type === check.type && Boolean(c.props?.[check.prop]) === expected,
      );
    }
    case 'serialContains': {
      const needle = check.substring.toLowerCase();
      return ctx.telemetry.serialLogs.some((line) => line.toLowerCase().includes(needle));
    }
    case 'servoMoved':
      return Object.values(ctx.telemetry.servoAngles).some((deg) => Math.abs(deg) > 1);
    case 'running':
      return ctx.telemetry.running;
    case 'usedInstrument':
      return Boolean(ctx.instrumentUsage?.[check.instrument]);
    case 'all':
      return check.checks.every((sub) => validateTutorialCheck(sub, ctx));
  }
}

export function evaluateTutorialStep(step: TutorialStep, ctx: TutorialValidationContext): boolean {
  return validateTutorialCheck(step.check, ctx);
}

export function createEmptyTutorialProgress(): TutorialProgress {
  return { completedIds: [], activeTutorialId: null, stepByTutorial: {} };
}

export function loadTutorialProgress(storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null): TutorialProgress {
  if (!storage) return createEmptyTutorialProgress();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyTutorialProgress();
    const parsed = JSON.parse(raw) as Partial<TutorialProgress>;
    return {
      completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds.filter((x): x is string => typeof x === 'string') : [],
      activeTutorialId: typeof parsed.activeTutorialId === 'string' ? parsed.activeTutorialId : null,
      stepByTutorial:
        parsed.stepByTutorial && typeof parsed.stepByTutorial === 'object' ? parsed.stepByTutorial : {},
    };
  } catch {
    return createEmptyTutorialProgress();
  }
}

export function saveTutorialProgress(
  progress: TutorialProgress,
  storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null,
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* Ignore quota/private-mode storage errors for optional tutorial progress */
  }
}
