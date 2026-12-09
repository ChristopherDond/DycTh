export interface StepperMotorState {
  steps: number;
  angleDeg: number;
  rpm: number;
  lastStepHigh: boolean;
}

export interface A4988DriveInput {
  powered: boolean;
  /** A4988 EN pin is active-LOW; when true (default), driver outputs are enabled. */
  enabled: boolean;
  dirHigh: boolean;
  stepHigh: boolean;
  /** Optional measured STEP pulse frequency (Hz) when MCU toggles faster than tick rate. */
  stepFreqHz?: number;
  dtSec: number;
  stepsPerRev?: number;
  microstep?: 1 | 2 | 4 | 8 | 16;
}

export function createStepperState(): StepperMotorState {
  return { steps: 0, angleDeg: 0, rpm: 0, lastStepHigh: false };
}

/**
 * Advances an A4988 + NEMA 17 stepper motor from STEP/DIR/EN signals.
 * Supports both single-step rising-edge transitions and high-frequency pulse trains.
 */
export function advanceA4988Stepper(
  state: StepperMotorState,
  input: A4988DriveInput,
): StepperMotorState {
  const stepsPerRev = (input.stepsPerRev ?? 200) * (input.microstep ?? 1);
  if (!input.powered || !input.enabled) {
    return { ...state, rpm: 0, lastStepHigh: input.stepHigh };
  }

  const sign = input.dirHigh ? 1 : -1;
  let deltaSteps = 0;

  if ((input.stepFreqHz ?? 0) >= 20 && input.dtSec > 0) {
    deltaSteps = Math.max(1, Math.round((input.stepFreqHz ?? 0) * input.dtSec));
  } else if (input.stepHigh && !state.lastStepHigh) {
    deltaSteps = 1;
  }

  const nextSteps = state.steps + sign * deltaSteps;
  const rawAngle = (nextSteps * 360) / stepsPerRev;
  const angleDeg = ((rawAngle % 360) + 360) % 360;
  const rpm = input.dtSec > 0 ? (sign * deltaSteps * 60) / (stepsPerRev * input.dtSec) : 0;

  return {
    steps: nextSteps,
    angleDeg,
    rpm,
    lastStepHigh: input.stepHigh,
  };
}

export interface QuadratureReading {
  a: boolean;
  b: boolean;
  ticks: number;
}

/**
 * Gray-code 2-bit quadrature sequence (00 -> 01 -> 11 -> 10) for CW rotation,
 * reversed for CCW rotation so MCU interrupt handlers can decode speed & direction.
 */
const QUAD_GRAY: Array<[boolean, boolean]> = [
  [false, false],
  [false, true],
  [true, true],
  [true, false],
];

export function sampleQuadratureEncoder(
  totalAngleRad: number,
  ticksPerRev = 20,
): QuadratureReading {
  const ticks = Math.floor((totalAngleRad / (Math.PI * 2)) * ticksPerRev);
  const phase = ((ticks % 4) + 4) % 4;
  const [a, b] = QUAD_GRAY[phase];
  return { a, b, ticks };
}
