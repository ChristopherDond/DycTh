import { Esp32Board, type Esp32Socket } from '@hdevlop/esp32-wasm';
import type { I2cControllerBridge } from '../i2c/i2cBus';
import type { SpiControllerBridge } from '../spi/spiBus';
import { grbBytesToHex, Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult } from './types';

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const ESP32_DEVKIT_GPIOS = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35];
const ESP32_S3_GPIOS = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 35, 36, 37, 38, 39, 43, 44, 48];

export class Esp32WasmRunner implements McuRunner {
  readonly boardType: 'esp32_devkit' | 'esp32_s3';
  readonly logicVoltage = 3.3;

  private wasmBase64: string;
  private gpios: number[];
  private board!: Esp32Board;
  private i2cBridge: I2cControllerBridge | null = null;
  private spiBridge: SpiControllerBridge | null = null;
  private uartTxCallback: ((txPin: string, byte: number) => void) | null = null;
  private tcpHandler: ((socket: Esp32Socket) => void) | null = null;
  private neopixelFrames: Record<string, string[]> = {};
  private externalVoltages = new Map<number, number>();
  private serialLine = '';
  private serialLines: string[] = [];
  private diagnostics: string[] = [];
  private warnedS3HighPins = false;
  private warnedHcsr04Unsupported = false;
  private currentTimeUs = 0;

  constructor(wasmBase64: string, boardType: 'esp32_devkit' | 'esp32_s3' = 'esp32_devkit') {
    this.wasmBase64 = wasmBase64;
    this.boardType = boardType;
    this.gpios = boardType === 'esp32_s3' ? ESP32_S3_GPIOS : ESP32_DEVKIT_GPIOS;
    this.reset();
  }

  attachI2cBridge(bridge: I2cControllerBridge): void {
    this.i2cBridge = bridge;
  }

  attachSpiBridge(bridge: SpiControllerBridge): void {
    this.spiBridge = bridge;
  }

  attachUartTxCallback(cb: (txPin: string, byte: number) => void): void {
    this.uartTxCallback = cb;
  }

  receiveUartByte(rxPin: string, byte: number): void {
    const port =
      rxPin === 'G44' ? 0 : rxPin === 'G16' || rxPin === 'G18' ? 2 : 0;
    this.board.sendSerial(new Uint8Array([byte & 0xff]), port);
  }

  attachTcpHandler(handler: ((socket: Esp32Socket) => void) | null): void {
    this.tcpHandler = handler;
  }

  reset(): void {
    const bytes = decodeBase64(this.wasmBase64);
    this.serialLine = '';
    this.serialLines = [];
    this.diagnostics = [];
    this.warnedS3HighPins = false;
    this.warnedHcsr04Unsupported = false;
    this.neopixelFrames = {};
    this.currentTimeUs = 0;
    this.externalVoltages.clear();

    const decoder = new TextDecoder();
    this.board = Esp32Board.loadSync(bytes, {
      readVoltage: (gpio: number) => this.externalVoltages.get(gpio),
      pinChanged: (gpio, st) => {
        if (st.mode === 'output' || st.mode === 'open-drain') {
          this.spiBridge?.setPinLevel(`G${gpio}`, st.level === 1);
        }
      },
      serialOutput: (port: number, data: Uint8Array) => {
        const txPin =
          this.boardType === 'esp32_s3'
            ? port === 0
              ? 'G43'
              : 'G17'
            : port === 2
              ? 'G17'
              : 'G1';
        for (let i = 0; i < data.length; i++) {
          this.uartTxCallback?.(txPin, data[i]);
        }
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
      i2cStart: (_bus, address, read) => (this.i2cBridge ? this.i2cBridge.start(address, read) : false),
      i2cWrite: (_bus, byte) => (this.i2cBridge ? this.i2cBridge.writeByte(byte) : false),
      i2cRead: (_bus, last) => (this.i2cBridge ? this.i2cBridge.readByte(!last) : 0xff),
      i2cStop: () => this.i2cBridge?.stop(),
      spiTransfer: (_bus, byte) => (this.spiBridge ? this.spiBridge.transferByte(byte) : 0xff),
      pixelsShow: (gpio, raw) => {
        this.neopixelFrames[`G${gpio}`] = grbBytesToHex(raw);
      },
      tcpConnect: (socket) => {
        if (this.tcpHandler) this.tcpHandler(socket);
        else socket.refuse();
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
    hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult {
    if (hcsr04Sensors.length > 0 && !this.warnedHcsr04Unsupported) {
      this.warnedHcsr04Unsupported = true;
      this.diagnostics.push(
        '[warn] HC-SR04 pulseIn ainda não é injetado no backend @hdevlop/esp32-wasm; use Arduino Uno/Nano/Mega ou RP2040 Pico para leitura ultrassônica real.',
      );
    }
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
    for (const g of this.gpios) {
      // @hdevlop/esp32-wasm models ESP32 classic pin table (0..39); guard higher S3 pins safely
      if (g > 39) {
        if (!this.warnedS3HighPins) {
          this.warnedS3HighPins = true;
          this.diagnostics.push(
            '[warn] Pinos acima de G39 no ESP32-S3 (G43, G44, G48) não são simulados pelo backend @hdevlop/esp32-wasm e permanecem inativos.',
          );
        }
        pins[`G${g}`] = { outputActive: false, high: false, voltage: 0, duty: 0, pulseWidthUs: 0, freqHz: 0 };
        continue;
      }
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

    return {
      pins,
      serialLines,
      diagnostics,
      neopixelFrames: Object.keys(this.neopixelFrames).length > 0 ? { ...this.neopixelFrames } : undefined,
    };
  }
}
