import type { McuPinDrive } from '../circuitSolver';

export type McuBoardType = 'arduino_uno' | 'rpi_pico' | 'esp32_devkit';

export interface Hcsr04SensorInput {
  sensorId: string;
  trigPin: string;
  echoPin: string;
  distanceM: number | null;
}

export interface IrSensorInput {
  sensorId: string;
  outPin: string;
  detectedBlack: boolean;
}

export interface McuStepResult {
  pins: Record<string, McuPinDrive>;
  serialLines: string[];
  diagnostics: string[];
}

export interface McuRunner {
  readonly boardType: McuBoardType;
  readonly logicVoltage: number;
  reset(): void;
  step(
    durationUs: number,
    externalInputs: Record<string, { voltage: number; high: boolean }>,
    hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult;
}

/**
 * Helper to track PWM duty cycle, pulse width (us), and toggle frequency (Hz) on digital pins.
 */
export class PinPulseTracker {
  private highUs = new Map<string, number>();
  private lastHigh = new Map<string, boolean>();
  private riseTimeUs = new Map<string, number>();
  private lastPulseWidthUs = new Map<string, number>();
  private transitions = new Map<string, number>();
  private windowUs = 0;

  beginFrame() {
    this.highUs.clear();
    this.transitions.clear();
    this.windowUs = 0;
  }

  sample(pinId: string, isHigh: boolean, deltaUs: number, nowUs: number) {
    if (isHigh) {
      this.highUs.set(pinId, (this.highUs.get(pinId) ?? 0) + deltaUs);
    }
    const prev = this.lastHigh.get(pinId) ?? false;
    if (isHigh && !prev) {
      this.riseTimeUs.set(pinId, nowUs);
      this.transitions.set(pinId, (this.transitions.get(pinId) ?? 0) + 1);
    } else if (!isHigh && prev) {
      const start = this.riseTimeUs.get(pinId);
      if (start !== undefined) {
        this.lastPulseWidthUs.set(pinId, nowUs - start);
      }
      this.transitions.set(pinId, (this.transitions.get(pinId) ?? 0) + 1);
    }
    this.lastHigh.set(pinId, isHigh);
  }

  advanceWindow(deltaUs: number) {
    this.windowUs += deltaUs;
  }

  buildDrive(pinId: string, outputActive: boolean, currentHigh: boolean, vLogic: number): McuPinDrive {
    const win = Math.max(1, this.windowUs);
    const duty = outputActive ? Math.max(0, Math.min(1, (this.highUs.get(pinId) ?? 0) / win)) : 0;
    const trans = this.transitions.get(pinId) ?? 0;
    const freqHz = outputActive && trans >= 2 ? (trans / 2) / (win / 1_000_000) : 0;
    return {
      outputActive,
      high: currentHigh,
      voltage: outputActive ? duty * vLogic : 0,
      duty,
      pulseWidthUs: outputActive ? this.lastPulseWidthUs.get(pinId) ?? 0 : 0,
      freqHz,
    };
  }
}
