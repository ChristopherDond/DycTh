import { Esp32Board } from '@hdevlop/esp32-wasm';
import { Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult } from './types';

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const ESP32_GPIOS = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35];

export class Esp32WasmRunner implements McuRunner {
  readonly boardType = 'esp32_devkit' as const;
  readonly logicVoltage = 3.3;

  private wasmBase64: string;
  private board!: Esp32Board;
  private externalVoltages = new Map<number, number>();
  private serialLine = '';
  private serialLines: string[] = [];
  private diagnostics: string[] = [];
  private currentTimeUs = 0;

  constructor(wasmBase64: string) {
    this.wasmBase64 = wasmBase64;
    this.reset();
  }

  reset(): void {
    const bytes = decodeBase64(this.wasmBase64);
    this.serialLine = '';
    this.serialLines = [];
    this.diagnostics = [];
    this.currentTimeUs = 0;
    this.externalVoltages.clear();

    const decoder = new TextDecoder();
    this.board = Esp32Board.loadSync(bytes, {
      readVoltage: (gpio: number) => this.externalVoltages.get(gpio),
      serialOutput: (_port: number, data: Uint8Array) => {
        const text = decoder.decode(data);
        for (const ch of text) {
          if (ch === '\n') {
            this.serialLines.push(this.serialLine);
            this.serialLine = '';
          } else if (ch !== '\r') {
            this.serialLine += ch;
          }
        }
      },
      diagnostic: (d) => {
        this.diagnostics.push(`[${d.level}] ${d.message}`);
      },
    });
  }

  private gpioNum(pinId: string): number | null {
    const m = /^G(\d+)$/.exec(pinId);
    return m ? Number(m[1]) : null;
  }

  step(
    durationUs: number,
    externalInputs: Record<string, { voltage: number; high: boolean }>,
    _hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult {
    this.externalVoltages.clear();
    for (const [pinId, val] of Object.entries(externalInputs)) {
      const g = this.gpioNum(pinId);
      if (g !== null) this.externalVoltages.set(g, val.voltage);
    }
    for (const ir of irSensors) {
      const g = this.gpioNum(ir.outPin);
      if (g !== null) this.externalVoltages.set(g, ir.detectedBlack ? 3.3 : 0);
    }

    this.currentTimeUs += Math.max(100, durationUs);
    this.board.runUntil(this.currentTimeUs);

    const pins: McuStepResult['pins'] = {};
    for (const g of ESP32_GPIOS) {
      const st = this.board.pin(g);
      const outputActive = st.mode === 'output' || st.mode === 'open-drain';
      const duty = st.pwm ? st.pwm.duty : st.level;
      const high = duty >= 0.5;
      const freqHz = st.pwm ? st.pwm.frequency : 0;
      pins[`G${g}`] = {
        outputActive,
        high,
        voltage: outputActive ? duty * this.logicVoltage : 0,
        duty: outputActive ? duty : 0,
        pulseWidthUs: st.pwm && st.pwm.frequency > 0 ? (st.pwm.duty * 1_000_000) / st.pwm.frequency : 0,
        freqHz,
      };
    }

    const serialLines = this.serialLines;
    const diagnostics = this.diagnostics;
    this.serialLines = [];
    this.diagnostics = [];

    return { pins, serialLines, diagnostics };
  }
}
