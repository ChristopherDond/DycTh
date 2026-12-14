import { createSeededRng, sampleStandardNormal } from '../scene/arenaRealism';
import type { ImuMotionSample } from './simWorker';

export interface WorkbenchRealismConfig {
  enabled: boolean;
  /** Mechanical switch/button contact bounce duration in ms (0..40, default 12) */
  buttonBounceMs?: number;
  /** Gaussian ADC voltage noise RMS in mV (0..150, default 25) */
  adcNoiseMv?: number;
  /** Constant ADC offset bias in mV (-100..100, default 15) */
  adcOffsetMv?: number;
  /** Gradual MPU6050 gyroscope drift rate in deg/s per second of runtime (0..2, default 0.15) */
  gyroDriftDegPerSec?: number;
  /** Deterministic PRNG seed */
  seed?: number;
}

export interface ResolvedWorkbenchRealism {
  enabled: boolean;
  buttonBounceMs: number;
  adcNoiseMv: number;
  adcOffsetMv: number;
  gyroDriftDegPerSec: number;
  seed: number;
}

export const DEFAULT_WORKBENCH_REALISM: ResolvedWorkbenchRealism = {
  enabled: false,
  buttonBounceMs: 12,
  adcNoiseMv: 25,
  adcOffsetMv: 15,
  gyroDriftDegPerSec: 0.15,
  seed: 2026,
};

export function resolveWorkbenchRealism(
  cfg?: WorkbenchRealismConfig | null,
): ResolvedWorkbenchRealism {
  if (!cfg || !cfg.enabled) {
    return { ...DEFAULT_WORKBENCH_REALISM, enabled: false };
  }
  const clamp = (v: number | undefined, min: number, max: number, fallback: number) =>
    v !== undefined && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  return {
    enabled: true,
    buttonBounceMs: clamp(cfg.buttonBounceMs, 0, 40, DEFAULT_WORKBENCH_REALISM.buttonBounceMs),
    adcNoiseMv: clamp(cfg.adcNoiseMv, 0, 150, DEFAULT_WORKBENCH_REALISM.adcNoiseMv),
    adcOffsetMv: clamp(cfg.adcOffsetMv, -100, 100, DEFAULT_WORKBENCH_REALISM.adcOffsetMv),
    gyroDriftDegPerSec: clamp(
      cfg.gyroDriftDegPerSec,
      0,
      2,
      DEFAULT_WORKBENCH_REALISM.gyroDriftDegPerSec,
    ),
    seed:
      cfg.seed !== undefined && Number.isFinite(cfg.seed)
        ? Math.max(1, Math.floor(cfg.seed))
        : DEFAULT_WORKBENCH_REALISM.seed,
  };
}

interface BounceState {
  target: boolean;
  remainingMs: number;
  togglePeriodMs: number;
  phaseAccumMs: number;
  current: boolean;
}

/**
 * Deterministic contact-bounce generator for pushbuttons and mechanical switches.
 * When a switch changes state, outputs rapid micro-toggles over buttonBounceMs before settling.
 */
export class ButtonBounceTracker {
  private states = new Map<string, BounceState>();

  reset() {
    this.states.clear();
  }

  sample(
    key: string,
    desiredPressed: boolean,
    dtMs: number,
    cfg?: WorkbenchRealismConfig | null,
  ): boolean {
    const r = resolveWorkbenchRealism(cfg);
    if (!r.enabled || r.buttonBounceMs <= 0) {
      this.states.delete(key);
      return desiredPressed;
    }

    const existing = this.states.get(key);
    if (!existing) {
      this.states.set(key, {
        target: desiredPressed,
        remainingMs: 0,
        togglePeriodMs: Math.max(1.5, r.buttonBounceMs / 5),
        phaseAccumMs: 0,
        current: desiredPressed,
      });
      return desiredPressed;
    }

    if (desiredPressed !== existing.target) {
      existing.target = desiredPressed;
      existing.remainingMs = r.buttonBounceMs;
      existing.togglePeriodMs = Math.max(1.5, r.buttonBounceMs / 5);
      existing.phaseAccumMs = 0;
      // Start bounce with an immediate transition toward target, then chatter
      existing.current = desiredPressed;
      return existing.current;
    }

    if (existing.remainingMs > 0) {
      const step = Math.max(0, dtMs);
      existing.remainingMs = Math.max(0, existing.remainingMs - step);
      existing.phaseAccumMs += step;
      if (existing.remainingMs === 0) {
        existing.current = existing.target;
      } else if (existing.phaseAccumMs >= existing.togglePeriodMs) {
        const flips = Math.floor(existing.phaseAccumMs / existing.togglePeriodMs);
        existing.phaseAccumMs -= flips * existing.togglePeriodMs;
        if (flips % 2 === 1) {
          existing.current = !existing.current;
        }
      }
      return existing.current;
    }

    return desiredPressed;
  }
}

/**
 * Applies Gaussian noise (RMS mV) and fixed DC offset (mV) to an ADC pin voltage.
 */
export function applyAdcImperfection(
  voltage: number,
  vMax: number,
  rng: () => number,
  cfg?: WorkbenchRealismConfig | null,
): number {
  const r = resolveWorkbenchRealism(cfg);
  if (!r.enabled || (r.adcNoiseMv === 0 && r.adcOffsetMv === 0)) {
    return voltage;
  }
  const noiseV = (sampleStandardNormal(rng) * r.adcNoiseMv) / 1000;
  const offsetV = r.adcOffsetMv / 1000;
  return Math.max(0, Math.min(vMax, voltage + noiseV + offsetV));
}

/**
 * Applies gradual deterministic gyro bias drift (deg/s) on MPU6050 readings.
 */
export function applyGyroDrift(
  sample: ImuMotionSample,
  elapsedSec: number,
  cfg?: WorkbenchRealismConfig | null,
): ImuMotionSample {
  const r = resolveWorkbenchRealism(cfg);
  if (!r.enabled || r.gyroDriftDegPerSec <= 0 || elapsedSec <= 0) {
    return sample;
  }
  const rng = createSeededRng(r.seed ^ 0x51a7);
  const sx = rng() < 0.5 ? 1 : -1;
  const sy = rng() < 0.5 ? 1 : -1;
  const sz = rng() < 0.5 ? 1 : -1;
  // Cap drift at 25 deg/s so long sessions stay physically plausible
  const mag = Math.min(25, r.gyroDriftDegPerSec * elapsedSec);
  return {
    ...sample,
    gxDegS: sample.gxDegS + sx * mag * 0.6,
    gyDegS: sample.gyDegS + sy * mag * 0.45,
    gzDegS: sample.gzDegS + sz * mag,
  };
}

export function isAnalogPinId(pinId: string): boolean {
  return /^A\d+$/i.test(pinId) || /^GP2[6-8]$/.test(pinId) || /^G3[2-9]$/.test(pinId);
}
