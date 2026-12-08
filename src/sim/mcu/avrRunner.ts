import {
  adcConfig,
  AVRADC,
  avrInstruction,
  AVRIOPort,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  CPU,
  PinState,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
} from 'avr8js';
import type { I2cControllerBridge } from '../i2c/i2cBus';
import { parseIntelHex } from '../hexLoader';
import { distanceToEchoCycles } from '../ultrasonic';
import { Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult, PinPulseTracker, Ws2812Decoder } from './types';

const CPU_FREQ_HZ = 16_000_000;

const UNO_PIN_MAP: Record<string, { port: 'B' | 'C' | 'D'; bit: number; adcChannel?: number }> = {
  D0: { port: 'D', bit: 0 },
  D1: { port: 'D', bit: 1 },
  D2: { port: 'D', bit: 2 },
  D3: { port: 'D', bit: 3 },
  D4: { port: 'D', bit: 4 },
  D5: { port: 'D', bit: 5 },
  D6: { port: 'D', bit: 6 },
  D7: { port: 'D', bit: 7 },
  D8: { port: 'B', bit: 0 },
  D9: { port: 'B', bit: 1 },
  D10: { port: 'B', bit: 2 },
  D11: { port: 'B', bit: 3 },
  D12: { port: 'B', bit: 4 },
  D13: { port: 'B', bit: 5 },
  A0: { port: 'C', bit: 0, adcChannel: 0 },
  A1: { port: 'C', bit: 1, adcChannel: 1 },
  A2: { port: 'C', bit: 2, adcChannel: 2 },
  A3: { port: 'C', bit: 3, adcChannel: 3 },
  A4: { port: 'C', bit: 4, adcChannel: 4 },
  A5: { port: 'C', bit: 5, adcChannel: 5 },
};

export class AvrUnoRunner implements McuRunner {
  readonly boardType = 'arduino_uno' as const;
  readonly logicVoltage = 5.0;

  private hex: string;
  private cpu!: CPU;
  private ports!: { B: AVRIOPort; C: AVRIOPort; D: AVRIOPort };
  private adc!: AVRADC;
  private twi!: AVRTWI;
  private i2cBridge: I2cControllerBridge | null = null;
  private ws2812 = new Ws2812Decoder();
  private serialBuffer: string[] = [];
  private tracker = new PinPulseTracker();
  private echoWindows = new Map<string, { start: number; end: number; lastTrig: boolean }>();

  constructor(hex: string) {
    this.hex = hex;
    this.reset();
  }

  attachI2cBridge(bridge: I2cControllerBridge): void {
    this.i2cBridge = bridge;
  }

  reset(): void {
    const progMem = parseIntelHex(this.hex);
    this.cpu = new CPU(progMem);
    this.ports = {
      B: new AVRIOPort(this.cpu, portBConfig),
      C: new AVRIOPort(this.cpu, portCConfig),
      D: new AVRIOPort(this.cpu, portDConfig),
    };
    this.adc = new AVRADC(this.cpu, adcConfig);
    new AVRTimer(this.cpu, timer0Config);
    new AVRTimer(this.cpu, timer1Config);
    new AVRTimer(this.cpu, timer2Config);

    this.twi = new AVRTWI(this.cpu, twiConfig, CPU_FREQ_HZ);
    this.twi.eventHandler = {
      start: () => this.twi.completeStart(),
      stop: () => {
        this.i2cBridge?.stop();
        this.twi.completeStop();
      },
      connectToSlave: (addr, write) => {
        const ack = this.i2cBridge ? this.i2cBridge.start(addr, !write) : false;
        this.twi.completeConnect(ack);
      },
      writeByte: (value) => {
        const ack = this.i2cBridge ? this.i2cBridge.writeByte(value) : false;
        this.twi.completeWrite(ack);
      },
      readByte: (ack) => {
        const val = this.i2cBridge ? this.i2cBridge.readByte(ack) : 0xff;
        this.twi.completeRead(val);
      },
    };

    for (const [portName, port] of Object.entries(this.ports) as Array<['B' | 'C' | 'D', AVRIOPort]>) {
      port.addListener(() => {
        const nowUs = (this.cpu.cycles * 1_000_000) / CPU_FREQ_HZ;
        for (const [pid, map] of Object.entries(UNO_PIN_MAP)) {
          if (map.port === portName) {
            const st = port.pinState(map.bit);
            if (st === PinState.High || st === PinState.Low) {
              this.ws2812.sample(pid, st === PinState.High, nowUs);
            }
          }
        }
      });
    }

    const usart = new AVRUSART(this.cpu, usart0Config, CPU_FREQ_HZ);
    usart.onLineTransmit = (line: string) => {
      this.serialBuffer.push(line);
    };

    this.ws2812 = new Ws2812Decoder();
    this.serialBuffer = [];
    this.echoWindows.clear();
  }

  private setPinInput(pinId: string, high: boolean, voltage?: number) {
    const map = UNO_PIN_MAP[pinId];
    if (!map) return;
    this.ports[map.port].setPin(map.bit, high);
    if (map.adcChannel !== undefined && voltage !== undefined) {
      this.adc.channelValues[map.adcChannel] = Math.max(0, Math.min(5, voltage));
    }
  }

  private readPinState(pinId: string): { outputActive: boolean; high: boolean } {
    const map = UNO_PIN_MAP[pinId];
    if (!map) return { outputActive: false, high: false };
    const st = this.ports[map.port].pinState(map.bit);
    return {
      outputActive: st === PinState.High || st === PinState.Low,
      high: st === PinState.High,
    };
  }

  step(
    durationUs: number,
    externalInputs: Record<string, { voltage: number; high: boolean }>,
    hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult {
    // Apply external circuit inputs (buttons, potentiometers, etc.)
    for (const [pinId, val] of Object.entries(externalInputs)) {
      this.setPinInput(pinId, val.high, val.voltage);
    }

    // Apply IR sensor outputs
    for (const ir of irSensors) {
      this.setPinInput(ir.outPin, ir.detectedBlack, ir.detectedBlack ? 5.0 : 0.0);
    }

    const targetCycles = Math.max(1, Math.round((durationUs * CPU_FREQ_HZ) / 1_000_000));
    const startCycle = this.cpu.cycles;
    const endCycle = startCycle + targetCycles;
    let prevCycle = startCycle;

    this.tracker.beginFrame();
    const pinKeys = Object.keys(UNO_PIN_MAP);

    while (this.cpu.cycles < endCycle) {
      avrInstruction(this.cpu);
      this.cpu.tick();

      const deltaCycles = this.cpu.cycles - prevCycle;
      prevCycle = this.cpu.cycles;
      const deltaUs = (deltaCycles * 1_000_000) / CPU_FREQ_HZ;
      const nowUs = (this.cpu.cycles * 1_000_000) / CPU_FREQ_HZ;

      this.tracker.advanceWindow(deltaUs);

      for (const pid of pinKeys) {
        const st = this.readPinState(pid);
        this.tracker.sample(pid, st.high, deltaUs, nowUs);
      }

      // Dynamic HC-SR04 trigger -> echo handling on whichever pins are wired
      for (const sensor of hcsr04Sensors) {
        const win = this.echoWindows.get(sensor.sensorId) ?? { start: 0, end: 0, lastTrig: false };
        const trigHigh = this.readPinState(sensor.trigPin).high;
        if (win.lastTrig && !trigHigh) {
          const echoCycles = distanceToEchoCycles(sensor.distanceM, CPU_FREQ_HZ);
          win.start = this.cpu.cycles + 160;
          win.end = win.start + echoCycles;
          this.setPinInput(sensor.echoPin, false);
        }
        win.lastTrig = trigHigh;

        if (win.end > 0) {
          if (this.cpu.cycles >= win.end) {
            this.setPinInput(sensor.echoPin, false);
            win.start = 0;
            win.end = 0;
          } else if (this.cpu.cycles >= win.start) {
            this.setPinInput(sensor.echoPin, true);
          }
        }
        this.echoWindows.set(sensor.sensorId, win);
      }
    }

    const pins: Record<string, ReturnType<PinPulseTracker['buildDrive']>> = {};
    for (const pid of pinKeys) {
      const st = this.readPinState(pid);
      pins[pid] = this.tracker.buildDrive(pid, st.outputActive, st.high, this.logicVoltage);
    }

    const serialLines = this.serialBuffer;
    this.serialBuffer = [];
    const nowUs = (this.cpu.cycles * 1_000_000) / CPU_FREQ_HZ;
    const neopixelFrames = this.ws2812.flush(nowUs);

    return { pins, serialLines, diagnostics: [], neopixelFrames };
  }
}
