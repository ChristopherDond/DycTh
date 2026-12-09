import { GPIOPinState, I2CMode, RP2040 } from 'rp2040js';
import type { I2cControllerBridge } from '../i2c/i2cBus';
import type { VirtualMqttBroker } from '../iot/mqttBridge';
import { parseIntelHex } from '../hexLoader';
import type { SpiControllerBridge } from '../spi/spiBus';
import { distanceToEchoCycles } from '../ultrasonic';
import { Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult, PinPulseTracker } from './types';

const PICO_CPU_HZ = 12_000_000;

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
  readonly boardType: 'rpi_pico' | 'rpi_pico_w';
  readonly logicVoltage = 3.3;

  private payload: string;
  private format: 'bin' | 'hex' | 'uf2';
  private rp2040!: RP2040;
  private i2cBridge: I2cControllerBridge | null = null;
  private spiBridge: SpiControllerBridge | null = null;
  private uartTxCallback: ((txPin: string, byte: number) => void) | null = null;
  private mqttHandle: ReturnType<VirtualMqttBroker['registerLocalClient']> | null = null;
  private serialLine = '';
  private serialLines: string[] = [];
  private tracker = new PinPulseTracker();
  private echoWindows = new Map<string, { start: number; end: number; lastTrig: boolean }>();

  constructor(
    payload: string,
    format: 'bin' | 'hex' | 'uf2' = 'bin',
    boardType: 'rpi_pico' | 'rpi_pico_w' = 'rpi_pico',
  ) {
    this.payload = payload;
    this.format = format;
    this.boardType = boardType;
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

  attachMqttBroker(broker: VirtualMqttBroker): void {
    if (this.boardType !== 'rpi_pico_w') return;
    this.mqttHandle?.disconnect();
    this.mqttHandle = broker.registerLocalClient((topic, payload) => {
      const msg = `MQTT:MSG:${topic}:${payload}\n`;
      for (let i = 0; i < msg.length; i++) {
        this.rp2040.uart[0].feedByte(msg.charCodeAt(i) & 0xff);
      }
    });
  }

  receiveUartByte(rxPin: string, byte: number): void {
    if (rxPin === 'GP1') {
      this.rp2040.uart[0].feedByte(byte & 0xff);
    } else if (rxPin === 'GP5') {
      this.rp2040.uart[1].feedByte(byte & 0xff);
    }
  }

  private handleCyw43Line(line: string) {
    if (this.boardType !== 'rpi_pico_w' || !this.mqttHandle) return;
    if (line.startsWith('MQTT:PUB:')) {
      const rest = line.slice('MQTT:PUB:'.length);
      const idx = rest.indexOf(':');
      if (idx > 0) {
        this.mqttHandle.publish(rest.slice(0, idx), rest.slice(idx + 1));
      }
    } else if (line.startsWith('MQTT:SUB:')) {
      const topic = line.slice('MQTT:SUB:'.length).trim();
      if (topic) this.mqttHandle.subscribe(topic);
    }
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

    const bootrom = new Uint32Array(16);
    bootrom[0] = 0x20042000;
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
      this.uartTxCallback?.('GP0', byte);
      const ch = String.fromCharCode(byte);
      if (ch === '\n') {
        this.handleCyw43Line(this.serialLine);
        this.serialLines.push(this.serialLine);
        this.serialLine = '';
      } else if (ch !== '\r') {
        this.serialLine += ch;
      }
    };
    this.rp2040.uart[1].onByte = (byte: number) => {
      this.uartTxCallback?.('GP4', byte);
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

    for (const spi of this.rp2040.spi) {
      spi.onTransmit = (value: number) => {
        const rx = this.spiBridge ? this.spiBridge.transferByte(value) : 0xff;
        spi.completeTransmit(rx);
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

      for (let gp = 0; gp <= 28; gp++) {
        const st = this.readPinState(gp);
        const pid = `GP${gp}`;
        this.tracker.sample(pid, st.high, deltaUs, nowUs);
        if (st.outputActive) this.spiBridge?.setPinLevel(pid, st.high);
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
