import type { McuPinDrive } from '../circuitSolver';
import type { I2cControllerBridge } from '../i2c/i2cBus';
import type { VirtualMqttBroker } from '../iot/mqttBridge';
import type { SpiControllerBridge } from '../spi/spiBus';

export type McuBoardType =
  | 'arduino_uno'
  | 'arduino_nano'
  | 'arduino_mega'
  | 'rpi_pico'
  | 'rpi_pico_w'
  | 'esp32_devkit'
  | 'esp32_s3'
  | 'rpi_sbc';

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
  neopixelFrames?: Record<string, string[]>;
}

export interface McuRunner {
  readonly boardType: McuBoardType;
  readonly logicVoltage: number;
  reset(): void;
  attachI2cBridge?(bridge: I2cControllerBridge): void;
  attachSpiBridge?(bridge: SpiControllerBridge): void;
  attachUartTxCallback?(cb: (txPin: string, byte: number) => void): void;
  receiveUartByte?(rxPin: string, byte: number): void;
  attachMqttBroker?(broker: VirtualMqttBroker): void;
  step(
    durationUs: number,
    externalInputs: Record<string, { voltage: number; high: boolean }>,
    hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult;
}

export function grbBytesToHex(bytes: Uint8Array): string[] {
  const colors: string[] = [];
  for (let i = 0; i + 2 < bytes.length; i += 3) {
    const r = bytes[i + 1].toString(16).padStart(2, '0');
    const g = bytes[i].toString(16).padStart(2, '0');
    const b = bytes[i + 2].toString(16).padStart(2, '0');
    colors.push(`#${r}${g}${b}`);
  }
  return colors;
}

/**
 * Decodes 800 kHz WS2812 bitbang pulses into RGB hex frames.
 */
export class Ws2812Decoder {
  private states = new Map<string, { riseUs: number; lastLowUs: number; high: boolean; bytes: number[]; curByte: number; bitCount: number }>();
  private latestFrames: Record<string, string[]> = {};

  sample(pinId: string, high: boolean, nowUs: number) {
    let st = this.states.get(pinId);
    if (!st) {
      st = { riseUs: nowUs, lastLowUs: nowUs, high: false, bytes: [], curByte: 0, bitCount: 0 };
      this.states.set(pinId, st);
    }
    if (high === st.high) return;
    st.high = high;

    if (high) {
      if (nowUs - st.lastLowUs > 45 && st.bytes.length >= 3) {
        this.latestFrames[pinId] = grbBytesToHex(new Uint8Array(st.bytes));
        st.bytes = [];
        st.curByte = 0;
        st.bitCount = 0;
      }
      st.riseUs = nowUs;
    } else {
      const pulseUs = nowUs - st.riseUs;
      st.lastLowUs = nowUs;
      if (pulseUs >= 0.1 && pulseUs <= 1.5) {
        const bit = pulseUs >= 0.55 ? 1 : 0;
        st.curByte = (st.curByte << 1) | bit;
        st.bitCount++;
        if (st.bitCount === 8) {
          st.bytes.push(st.curByte);
          st.curByte = 0;
          st.bitCount = 0;
        }
      }
    }
  }

  flush(nowUs: number): Record<string, string[]> | undefined {
    let any = false;
    for (const [pinId, st] of this.states.entries()) {
      if (!st.high && st.bytes.length >= 3 && nowUs - st.lastLowUs > 45) {
        this.latestFrames[pinId] = grbBytesToHex(new Uint8Array(st.bytes));
        st.bytes = [];
        st.curByte = 0;
        st.bitCount = 0;
      }
      if (this.latestFrames[pinId]?.length) any = true;
    }
    return any ? { ...this.latestFrames } : undefined;
  }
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
