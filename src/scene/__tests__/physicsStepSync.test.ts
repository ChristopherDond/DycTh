import { describe, expect, it } from 'vitest';
import {
  FIXED_PHYSICS_DT_SEC,
  MAX_PHYSICS_SUBSTEPS_PER_FRAME,
  planPhysicsSubsteps,
} from '../physicsStepSync';

describe('planPhysicsSubsteps (F1 lockstep physics sync)', () => {
  it('returns 0 steps for zero, negative, or non-finite pending time', () => {
    expect(planPhysicsSubsteps(0)).toEqual({
      steps: 0,
      stepDt: FIXED_PHYSICS_DT_SEC,
      advancedSec: 0,
      remainingSec: 0,
    });
    expect(planPhysicsSubsteps(-0.01)).toEqual({
      steps: 0,
      stepDt: FIXED_PHYSICS_DT_SEC,
      advancedSec: 0,
      remainingSec: 0,
    });
    expect(planPhysicsSubsteps(Number.NaN)).toEqual({
      steps: 0,
      stepDt: FIXED_PHYSICS_DT_SEC,
      advancedSec: 0,
      remainingSec: 0,
    });
  });

  it('splits exact 60Hz frame (1/60s) into two deterministic 120Hz substeps with ~0 remainder', () => {
    const plan = planPhysicsSubsteps(1 / 60);
    expect(plan.steps).toBe(2);
    expect(plan.stepDt).toBeCloseTo(1 / 120, 9);
    expect(plan.advancedSec).toBeCloseTo(1 / 60, 9);
    expect(plan.remainingSec).toBeCloseTo(0, 9);
  });

  it('carries sub-step remainders across frames without losing simulated time', () => {
    let pending = 0;
    let totalAdvanced = 0;
    const tickSec = 0.005; // 5 ms ticks (smaller than 8.333 ms fixed substep)
    for (let i = 0; i < 20; i++) {
      pending += tickSec;
      const plan = planPhysicsSubsteps(pending);
      totalAdvanced += plan.advancedSec;
      pending = plan.remainingSec;
    }
    // 20 * 5 ms = 100 ms -> exactly 12 substeps of 1/120 s (100 ms)
    expect(totalAdvanced).toBeCloseTo(0.1, 6);
    expect(pending).toBeCloseTo(0, 6);
  });

  it('caps substeps per frame and bounds backlog to prevent spiral of death', () => {
    const plan = planPhysicsSubsteps(1.0);
    expect(plan.steps).toBe(MAX_PHYSICS_SUBSTEPS_PER_FRAME);
    expect(plan.remainingSec).toBeLessThanOrEqual(FIXED_PHYSICS_DT_SEC * MAX_PHYSICS_SUBSTEPS_PER_FRAME + 1e-9);
  });
});
