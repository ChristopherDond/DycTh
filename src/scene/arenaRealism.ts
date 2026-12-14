import {
  type ArenaMode,
  type ArenaRealismConfig,
  DEFAULT_ARENA_REALISM,
} from './arenaConfig';

export const HCSR04_MIN_RANGE_M = 0.02;
export const HCSR04_MAX_RANGE_M = 4.0;
/** Ultrasonic echo drops out on smooth surfaces shallower than ~65 deg from normal */
export const HCSR04_MIN_INCIDENCE_COS = Math.cos((65 * Math.PI) / 180);

export interface ResolvedArenaRealism {
  enabled: boolean;
  hcsr04Noise: boolean;
  wheelSlip: boolean;
  motorMismatchPct: number;
  seed: number;
}

export function resolveArenaRealism(realism?: ArenaRealismConfig): ResolvedArenaRealism {
  if (!realism || !realism.enabled) {
    return { ...DEFAULT_ARENA_REALISM, enabled: false };
  }
  const mismatch = Number.isFinite(realism.motorMismatchPct)
    ? Math.max(0, Math.min(15, realism.motorMismatchPct!))
    : DEFAULT_ARENA_REALISM.motorMismatchPct;
  const seed = Number.isFinite(realism.seed)
    ? Math.max(0, Math.floor(realism.seed!))
    : DEFAULT_ARENA_REALISM.seed;
  return {
    enabled: true,
    hcsr04Noise: realism.hcsr04Noise ?? true,
    wheelSlip: realism.wheelSlip ?? true,
    motorMismatchPct: mismatch,
    seed,
  };
}

/** Mulberry32 deterministic PRNG returning uniform values in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller transform for zero-mean, unit-variance Gaussian noise. */
export function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Applies realistic HC-SR04 imperfections when enabled:
 * - Grazing-angle specular echo dropout when |normal · rayDir| < cos(65°)
 * - Range-dependent Gaussian jitter (sigma = 3 mm + 0.5% of distance)
 */
export function applyHcsr04Realism(
  rawDistanceM: number | null,
  incidenceCosAbs: number | null,
  rng: () => number,
  realism?: ArenaRealismConfig,
): number | null {
  const cfg = resolveArenaRealism(realism);
  if (!cfg.enabled || !cfg.hcsr04Noise || rawDistanceM === null) {
    return rawDistanceM;
  }
  if (incidenceCosAbs !== null && incidenceCosAbs < HCSR04_MIN_INCIDENCE_COS) {
    return null;
  }
  const sigma = 0.003 + 0.005 * rawDistanceM;
  const noisy = rawDistanceM + sampleStandardNormal(rng) * sigma;
  return Math.max(HCSR04_MIN_RANGE_M, Math.min(HCSR04_MAX_RANGE_M, noisy));
}

/**
 * Deterministic left/right DC motor gain asymmetry centered around 1.0
 * (e.g. 4% mismatch -> 1.02 on one side, 0.98 on the other).
 */
export function computeWheelMotorGains(
  realism?: ArenaRealismConfig,
): { leftGain: number; rightGain: number } {
  const cfg = resolveArenaRealism(realism);
  if (!cfg.enabled || cfg.motorMismatchPct <= 0) {
    return { leftGain: 1, rightGain: 1 };
  }
  const rng = createSeededRng(cfg.seed);
  const sign = rng() < 0.5 ? 1 : -1;
  const halfDelta = (cfg.motorMismatchPct / 100) * 0.5;
  return {
    leftGain: 1 + sign * halfDelta,
    rightGain: 1 - sign * halfDelta,
  };
}

export function getArenaGroundFriction(mode: ArenaMode, realism?: ArenaRealismConfig): number {
  const cfg = resolveArenaRealism(realism);
  if (!cfg.enabled || !cfg.wheelSlip) return 1.0;
  return mode === 'line-track' ? 0.35 : 0.45;
}

export function getChassisWheelFriction(
  drive: '2wd' | '4wd' | 'tracked',
  realism?: ArenaRealismConfig,
): number {
  const cfg = resolveArenaRealism(realism);
  if (!cfg.enabled || !cfg.wheelSlip) {
    return drive === 'tracked' ? 2.4 : 1.5;
  }
  return drive === 'tracked' ? 0.75 : 0.42;
}
