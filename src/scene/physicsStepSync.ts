export const FIXED_PHYSICS_DT_SEC = 1 / 120;
export const MAX_PHYSICS_SUBSTEPS_PER_FRAME = 8;
export const MAX_PENDING_PHYSICS_SEC = FIXED_PHYSICS_DT_SEC * MAX_PHYSICS_SUBSTEPS_PER_FRAME * 2;

export interface PhysicsSubstepPlan {
  steps: number;
  stepDt: number;
  advancedSec: number;
  remainingSec: number;
}

/**
 * Converts accumulated MCU-simulated time into deterministic fixed-timestep
 * Rapier substeps, capping work per frame to prevent spiral-of-death lag.
 */
export function planPhysicsSubsteps(
  pendingSec: number,
  fixedDt = FIXED_PHYSICS_DT_SEC,
  maxSubsteps = MAX_PHYSICS_SUBSTEPS_PER_FRAME,
): PhysicsSubstepPlan {
  if (!Number.isFinite(pendingSec) || pendingSec <= 0 || !Number.isFinite(fixedDt) || fixedDt <= 0 || maxSubsteps <= 0) {
    return { steps: 0, stepDt: fixedDt, advancedSec: 0, remainingSec: 0 };
  }

  // Small epsilon avoids losing an exact multiple to binary float rounding (e.g. 16667 us at 1/120 s)
  const rawSteps = Math.floor((pendingSec + 1e-9) / fixedDt);
  const steps = Math.min(rawSteps, maxSubsteps);
  const advancedSec = steps * fixedDt;
  const maxRemainder = fixedDt * maxSubsteps;
  const remainingSec = Math.min(maxRemainder, Math.max(0, pendingSec - advancedSec));

  return { steps, stepDt: fixedDt, advancedSec, remainingSec };
}
