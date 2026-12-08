import { GPIOPinState, I2CMode, RP2040 } from 'rp2040js';
import type { I2cControllerBridge } from '../i2c/i2cBus';
import { parseIntelHex } from '../hexLoader';
import { distanceToEchoCycles } from '../ultrasonic';
import { Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult, PinPulseTracker } from './types';

const PICO_CPU_HZ = 12_000_000; // Effective virtual step budget per second for smooth browser emulation

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Extracts flash image bytes from a UF2 container into a contiguous buffer starting at 0x10000000.
 */
export function parseUf2ToFlash(uf2Bytes: Uint8Array): Uint8Array {
  const BLOCK_SIZE = 512;
  const FLASH_BASE = 0x10000000;
  let maxEnd = 0;
  const blocks: Array<{ offset: number; data: Uint8Array }> = [];

  for (let pos = 0; pos + BLOCK_SIZE <= uf2Bytes.length; pos += BLOCK_SIZE) {
    const dv = new DataView(uf2Bytes.buffer, uf2Bytes.byteOffset + pos, BLOCK_SIZE);
    const magic0 = dv.getUint32(0, true);
    const magic1 = dv.getUint32(4, true);
    if (magic0 !== 0x0a324655 || magic1 !== 0x9e5d5157) continue;
    const targetAddr = dv.getUint32(12, true);
    const payloadSize = dv.getUint32(16, true);
    if (targetAddr < FLASH_BASE || targetAddr >= FLASH_BASE + 2 * 1024 * 1024) continue;
    const offset = targetAddr - FLASH_BASE;
    const data = uf2Bytes.slice(pos + 32, pos + 32 + Math.min(payloadSize, 476));
    blocks.push({ offset, data });
    maxEnd = Math.max(maxEnd, offset + data.length);
  }

  const out = new Uint8Array(Math.max(256, maxEnd));
  for (const b of blocks) out.set(b.data, b.offset);
  return out;
}

export class Rp2040PicoRunner implements McuRunner {
  readonly boardType = 'rpi_pico' as const;
  readonly logicVoltage = 3.3;

  private payload: string;
  private format: 'bin' | 'hex' | 'uf2';
  private rp2040!: RP2040;
  private i2cBridge: I2cControllerBridge | null = null;
  private serialLine = '';
  private serialLines: string[] = [];
  private tracker = new PinPulseTracker();
  private echoWindows = new Map<string, { start: number; end: number; lastTrig: boolean }>();

  constructor(payload: string, format: 'bin' | 'hex' | 'uf2' = 'bin') {
    this.payload = payload;
    this.format = format;
    this.reset();
  }

  attachI2cBridge(bridge: I2cControllerBridge): void {
    this.i2cBridge = bridge;
  }

  reset(): void {
    this.rp2040 = new RP2040();
    let flashBytes: Uint8Array;
    if (this.format === 'hex') {
      const words = parseIntelHex(this.payload, 256 * 1024);
      flashBytes = new Uint8Array(words.buffer);
    } else if (this.format === 'uf2') {
      flashBytes = parseUf2ToFlash(decodeBase64(this.payload));
    } else {
      flashBytes = decodeBase64(this.payload);
    }

    // Minimal Cortex-M0+ bootrom vectors pointing SP to SRAM top and PC to flash entry
    const bootrom = new Uint32Array(16);
    bootrom[0] = 0x20042000;
    // Check if flash starts with a Cortex-M vector table at +0x100 (UF2 Pico SDK) or raw code at +0x00
    const dv = new DataView(flashBytes.buffer, flashBytes.byteOffset, flashBytes.byteLength);
    const hasBoot2 = flashBytes.length >= 264 && (dv.getUint32(0x100, true) & 0x20000000) === 0x20000000;
    if (hasBoot2) {
      bootrom[0] = dv.getUint32(0x100, true);
      bootrom[1] = dv.getUint32(0x104, true);
    } else {
      bootrom[1] = 0x10000001;
    }

    this.rp2040.loadBootrom(bootrom);
    this.rp2040.flash.set(flashBytes, 0);

    this.serialLine = '';
    this.serialLines = [];
    this.echoWindows.clear();
    this.rp2040.uart[0].onByte = (byte: number) => {
      const ch = String.fromCharCode(byte);
      if (ch === '\n') {
        this.serialLines.push(this.serialLine);
        this.serialLine = '';
      } else if (ch !== '\r') {
        this.serialLine += ch;
      }
    };

    for (const i2c of this.rp2040.i2c) {
      i2c.onStart = () => i2c.completeStart();
      i2c.onConnect = (addr, mode) => {
        const ack = this.i2cBridge ? this.i2cBridge.start(addr, mode === I2CMode.Read) : false;
        i2c.completeConnect(ack);
      };
      i2c.onWriteByte = (value) => {
        const ack = this.i2cBridge ? this.i2cBridge.writeByte(value) : false;
        i2c.completeWrite(ack);
      };
      i2c.onReadByte = (ack) => {
        const val = this.i2cBridge ? this.i2cBridge.readByte(ack) : 0xff;
        i2c.completeRead(val);
      };
      i2c.onStop = () => {
        this.i2cBridge?.stop();
        i2c.completeStop();
      };
    }
  }

  private pinIndex(pinId: string): number | null {
    const m = /^GP(\d+)$/.exec(pinId);
    if (!m) return null;
    const idx = Number(m[1]);
    return idx >= 0 && idx <= 28 ? idx : null;
  }

  private setPinInput(pinId: string, high: boolean, voltage?: number) {
    const idx = this.pinIndex(pinId);
    if (idx === null) return;
    this.rp2040.gpio[idx].setInputValue(high);
    if (idx >= 26 && idx <= 28 && voltage !== undefined) {
      this.rp2040.adc.channelValues[idx - 26] = Math.max(0, Math.min(3.3, voltage));
    }
  }

  private readPinState(idx: number): { outputActive: boolean; high: boolean } {
    const st = this.rp2040.gpio[idx].value;
    return {
      outputActive: st === GPIOPinState.High || st === GPIOPinState.Low,
      high: st === GPIOPinState.High,
    };
  }

  step(
    durationUs: number,
    externalInputs: Record<string, { voltage: number; high: boolean }>,
    hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult {
    for (const [pinId, val] of Object.entries(externalInputs)) {
      this.setPinInput(pinId, val.high, val.voltage);
    }
    for (const ir of irSensors) {
      this.setPinInput(ir.outPin, ir.detectedBlack, ir.detectedBlack ? 3.3 : 0);
    }

    const totalCycles = Math.max(1, Math.round((durationUs * PICO_CPU_HZ) / 1_000_000));
    const startCycles = this.rp2040.core.cycles;
    const endCycles = startCycles + totalCycles;
    let prevCycles = startCycles;

    this.tracker.beginFrame();

    while (this.rp2040.core.cycles < endCycles) {
      this.rp2040.step();
      const deltaCycles = Math.max(1, this.rp2040.core.cycles - prevCycles);
      prevCycles = this.rp2040.core.cycles;
      const deltaUs = (deltaCycles * 1_000_000) / PICO_CPU_HZ;
      const nowUs = (this.rp2040.core.cycles * 1_000_000) / PICO_CPU_HZ;
      this.tracker.advanceWindow(deltaUs);

      // Sample active GPIOs
      for (let gp = 0; gp <= 28; gp++) {
        const st = this.readPinState(gp);
        this.tracker.sample(`GP${gp}`, st.high, deltaUs, nowUs);
      }

      for (const sensor of hcsr04Sensors) {
        const trigIdx = this.pinIndex(sensor.trigPin);
        if (trigIdx === null) continue;
        const win = this.echoWindows.get(sensor.sensorId) ?? { start: 0, end: 0, lastTrig: false };
        const trigHigh = this.readPinState(trigIdx).high;
        if (win.lastTrig && !trigHigh) {
          const echoCycles = distanceToEchoCycles(sensor.distanceM, PICO_CPU_HZ);
          win.start = this.rp2040.core.cycles + 120;
          win.end = win.start + echoCycles;
          this.setPinInput(sensor.echoPin, false);
        }
        win.lastTrig = trigHigh;
        if (win.end > 0) {
          if (this.rp2040.core.cycles >= win.end) {
            this.setPinInput(sensor.echoPin, false);
            win.start = 0;
            win.end = 0;
          } else if (this.rp2040.core.cycles >= win.start) {
            this.setPinInput(sensor.echoPin, true);
          }
        }
        this.echoWindows.set(sensor.sensorId, win);
      }
    }

    const pins: Record<string, ReturnType<PinPulseTracker['buildDrive']>> = {};
    for (let gp = 0; gp <= 28; gp++) {
      const st = this.readPinState(gp);
      pins[`GP${gp}`] = this.tracker.buildDrive(`GP${gp}`, st.outputActive, st.high, this.logicVoltage);
    }

    const serialLines = this.serialLines;
    this.serialLines = [];

    return { pins, serialLines, diagnostics: [] };
  }
}
