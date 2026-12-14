import { describe, expect, it } from 'vitest';
import { validateProject } from '../../projects/projectSchema';
import { BLANK_PROJECT } from '../../projects/projectStore';
import { createDefaultArenaConfig } from '../arenaConfig';
import {
  applyHcsr04Realism,
  computeWheelMotorGains,
  createSeededRng,
  getArenaGroundFriction,
  getChassisWheelFriction,
  HCSR04_MAX_RANGE_M,
  HCSR04_MIN_INCIDENCE_COS,
  HCSR04_MIN_RANGE_M,
  resolveArenaRealism,
} from '../arenaRealism';

describe('arenaRealism (F2 opt-in arena imperfections)', () => {
  it('leaves sensors, motors, and friction completely ideal when disabled or omitted', () => {
    const rng = createSeededRng(1337);
    expect(resolveArenaRealism(undefined).enabled).toBe(false);
    expect(applyHcsr04Realism(1.25, 0.1, rng, undefined)).toBe(1.25);
    expect(applyHcsr04Realism(1.25, 0.1, rng, { enabled: false })).toBe(1.25);
    expect(computeWheelMotorGains(undefined)).toEqual({ leftGain: 1, rightGain: 1 });
    expect(getArenaGroundFriction('line-track', undefined)).toBe(1.0);
    expect(getChassisWheelFriction('2wd', undefined)).toBe(1.5);
    expect(getChassisWheelFriction('tracked', undefined)).toBe(2.4);
  });

  it('produces reproducible seeded HC-SR04 Gaussian jitter clamped to datasheet range', () => {
    const cfg = { enabled: true, hcsr04Noise: true, seed: 42 };
    const rngA = createSeededRng(42);
    const rngB = createSeededRng(42);
    const samplesA: number[] = [];
    const samplesB: number[] = [];
    for (let i = 0; i < 40; i++) {
      const a = applyHcsr04Realism(1.0, 1.0, rngA, cfg);
      const b = applyHcsr04Realism(1.0, 1.0, rngB, cfg);
      expect(a).not.toBeNull();
      expect(a).toBe(b);
      expect(a!).toBeGreaterThanOrEqual(HCSR04_MIN_RANGE_M);
      expect(a!).toBeLessThanOrEqual(HCSR04_MAX_RANGE_M);
      samplesA.push(a!);
      samplesB.push(b!);
    }
    const mean = samplesA.reduce((s, v) => s + v, 0) / samplesA.length;
    const spread = Math.max(...samplesA) - Math.min(...samplesA);
    expect(mean).toBeGreaterThan(0.98);
    expect(mean).toBeLessThan(1.02);
    expect(spread).toBeGreaterThan(0.005); // non-zero realistic jitter
  });

  it('drops HC-SR04 echo on smooth grazing-angle surfaces (|normal · ray| < cos 65°)', () => {
    const cfg = { enabled: true, hcsr04Noise: true, seed: 7 };
    const rng = createSeededRng(7);
    expect(applyHcsr04Realism(0.8, HCSR04_MIN_INCIDENCE_COS - 0.05, rng, cfg)).toBeNull();
    expect(applyHcsr04Realism(0.8, HCSR04_MIN_INCIDENCE_COS + 0.05, rng, cfg)).not.toBeNull();
    expect(applyHcsr04Realism(null, 1.0, rng, cfg)).toBeNull();
  });

  it('computes deterministic motor asymmetry and reduced wheel/floor friction when enabled', () => {
    const cfg = { enabled: true, wheelSlip: true, motorMismatchPct: 6, seed: 99 };
    const g1 = computeWheelMotorGains(cfg);
    const g2 = computeWheelMotorGains(cfg);
    expect(g1).toEqual(g2);
    expect(Math.abs(g1.leftGain - g1.rightGain)).toBeCloseTo(0.06, 6);
    expect((g1.leftGain + g1.rightGain) / 2).toBeCloseTo(1.0, 6);

    expect(getArenaGroundFriction('line-track', cfg)).toBeLessThan(0.5);
    expect(getArenaGroundFriction('obstacles', cfg)).toBeLessThan(0.6);
    expect(getChassisWheelFriction('2wd', cfg)).toBeLessThan(0.6);
    expect(getChassisWheelFriction('tracked', cfg)).toBeLessThan(1.0);
  });

  it('validates optional arenaConfig.realism in projectSchema v2 without breaking legacy projects', () => {
    const arena = createDefaultArenaConfig();
    const res = validateProject({
      ...BLANK_PROJECT,
      schemaVersion: 2,
      arenaConfig: {
        ...arena,
        realism: {
          enabled: true,
          hcsr04Noise: true,
          wheelSlip: true,
          motorMismatchPct: 4,
          seed: 1337,
        },
      },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.arenaConfig?.realism?.enabled).toBe(true);
      expect(res.project.arenaConfig?.realism?.motorMismatchPct).toBe(4);
    }

    const bad = validateProject({
      ...BLANK_PROJECT,
      schemaVersion: 2,
      arenaConfig: {
        ...arena,
        realism: { enabled: true, motorMismatchPct: 50 },
      },
    });
    expect(bad.ok).toBe(false);
  });
});
