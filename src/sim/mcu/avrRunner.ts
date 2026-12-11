import {
  adcConfig,
  AVRADC,
  avrInstruction,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  CPU,
  PinState,
  portAConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  portEConfig,
  portFConfig,
  portGConfig,
  portHConfig,
  portJConfig,
  portKConfig,
  portLConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
} from 'avr8js';

type USARTConfig = typeof usart0Config;
import type { I2cControllerBridge } from '../i2c/i2cBus';
import { parseIntelHex } from '../hexLoader';
import type { SpiControllerBridge } from '../spi/spiBus';
import { distanceToEchoCycles } from '../ultrasonic';
import { Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult, PinPulseTracker, Ws2812Decoder } from './types';

const CPU_FREQ_HZ = 16_000_000;

export type AvrBoardType = 'arduino_uno' | 'arduino_nano' | 'arduino_mega';
type PortName = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'J' | 'K' | 'L';

interface AvrPinMapping {
  port?: PortName;
  bit?: number;
  adcChannel?: number;
}

const UNO_PIN_MAP: Record<string, AvrPinMapping> = {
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

const NANO_PIN_MAP: Record<string, AvrPinMapping> = {
  ...UNO_PIN_MAP,
  A6: { adcChannel: 6 },
  A7: { adcChannel: 7 },
};

const MEGA_PIN_MAP: Record<string, AvrPinMapping> = {
  D0: { port: 'E', bit: 0 },
  D1: { port: 'E', bit: 1 },
  D2: { port: 'E', bit: 4 },
  D3: { port: 'E', bit: 5 },
  D4: { port: 'G', bit: 5 },
  D5: { port: 'E', bit: 3 },
  D6: { port: 'H', bit: 3 },
  D7: { port: 'H', bit: 4 },
  D8: { port: 'H', bit: 5 },
  D9: { port: 'H', bit: 6 },
  D10: { port: 'B', bit: 4 },
  D11: { port: 'B', bit: 5 },
  D12: { port: 'B', bit: 6 },
  D13: { port: 'B', bit: 7 },
  D14: { port: 'J', bit: 1 },
  D15: { port: 'J', bit: 0 },
  D16: { port: 'H', bit: 1 },
  D17: { port: 'H', bit: 0 },
  D18: { port: 'D', bit: 3 },
  D19: { port: 'D', bit: 2 },
  D20: { port: 'D', bit: 1 },
  D21: { port: 'D', bit: 0 },
  D22: { port: 'A', bit: 0 },
  D23: { port: 'A', bit: 1 },
  D24: { port: 'A', bit: 2 },
  D25: { port: 'A', bit: 3 },
  D26: { port: 'A', bit: 4 },
  D27: { port: 'A', bit: 5 },
  D28: { port: 'A', bit: 6 },
  D29: { port: 'A', bit: 7 },
  D30: { port: 'C', bit: 7 },
  D31: { port: 'C', bit: 6 },
  D32: { port: 'C', bit: 5 },
  D33: { port: 'C', bit: 4 },
  D34: { port: 'C', bit: 3 },
  D35: { port: 'C', bit: 2 },
  D36: { port: 'C', bit: 1 },
  D37: { port: 'C', bit: 0 },
  D38: { port: 'D', bit: 7 },
  D39: { port: 'G', bit: 2 },
  D40: { port: 'G', bit: 1 },
  D41: { port: 'G', bit: 0 },
  D42: { port: 'L', bit: 7 },
  D43: { port: 'L', bit: 6 },
  D44: { port: 'L', bit: 5 },
  D45: { port: 'L', bit: 4 },
  D46: { port: 'L', bit: 3 },
  D47: { port: 'L', bit: 2 },
  D48: { port: 'L', bit: 1 },
  D49: { port: 'L', bit: 0 },
  D50: { port: 'B', bit: 3 },
  D51: { port: 'B', bit: 2 },
  D52: { port: 'B', bit: 1 },
  D53: { port: 'B', bit: 0 },
  A0: { port: 'F', bit: 0, adcChannel: 0 },
  A1: { port: 'F', bit: 1, adcChannel: 1 },
  A2: { port: 'F', bit: 2, adcChannel: 2 },
  A3: { port: 'F', bit: 3, adcChannel: 3 },
  A4: { port: 'F', bit: 4, adcChannel: 4 },
  A5: { port: 'F', bit: 5, adcChannel: 5 },
  A6: { port: 'F', bit: 6, adcChannel: 6 },
  A7: { port: 'F', bit: 7, adcChannel: 7 },
  A8: { port: 'K', bit: 0, adcChannel: 8 },
  A9: { port: 'K', bit: 1, adcChannel: 9 },
  A10: { port: 'K', bit: 2, adcChannel: 10 },
  A11: { port: 'K', bit: 3, adcChannel: 11 },
  A12: { port: 'K', bit: 4, adcChannel: 12 },
  A13: { port: 'K', bit: 5, adcChannel: 13 },
  A14: { port: 'K', bit: 6, adcChannel: 14 },
  A15: { port: 'K', bit: 7, adcChannel: 15 },
};

const MEGA_USART_CONFIGS: Array<{ config: USARTConfig; txPin: string; rxPin: string; label?: string }> = [
  {
    config: { ...usart0Config, rxCompleteInterrupt: 0x32, dataRegisterEmptyInterrupt: 0x34, txCompleteInterrupt: 0x36 },
    txPin: 'D1',
    rxPin: 'D0',
  },
  {
    config: {
      rxCompleteInterrupt: 0x48,
      dataRegisterEmptyInterrupt: 0x4a,
      txCompleteInterrupt: 0x4c,
      UCSRA: 0xc8,
      UCSRB: 0xc9,
      UCSRC: 0xca,
      UBRRL: 0xcc,
      UBRRH: 0xcd,
      UDR: 0xce,
    },
    txPin: 'D18',
    rxPin: 'D19',
    label: 'UART1',
  },
  {
    config: {
      rxCompleteInterrupt: 0x66,
      dataRegisterEmptyInterrupt: 0x68,
      txCompleteInterrupt: 0x6a,
      UCSRA: 0xd0,
      UCSRB: 0xd1,
      UCSRC: 0xd2,
      UBRRL: 0xd4,
      UBRRH: 0xd5,
      UDR: 0xd6,
    },
    txPin: 'D16',
    rxPin: 'D17',
    label: 'UART2',
  },
  {
    config: {
      rxCompleteInterrupt: 0x6c,
      dataRegisterEmptyInterrupt: 0x6e,
      txCompleteInterrupt: 0x70,
      UCSRA: 0x130,
      UCSRB: 0x131,
      UCSRC: 0x132,
      UBRRL: 0x134,
      UBRRH: 0x135,
      UDR: 0x136,
    },
    txPin: 'D14',
    rxPin: 'D15',
    label: 'UART3',
  },
];

export class AvrUnoRunner implements McuRunner {
  readonly boardType: AvrBoardType;
  readonly logicVoltage = 5.0;

  private hex: string;
  private pinMap: Record<string, AvrPinMapping>;
  private pinKeys: string[];
  private cpu!: CPU;
  private ports!: Partial<Record<PortName, AVRIOPort>>;
  private adc!: AVRADC;
  private twi!: AVRTWI;
  private spi!: AVRSPI;
  private usartsByRxPin = new Map<string, AVRUSART>();
  private uartRxQueues = new Map<string, number[]>();
  private i2cBridge: I2cControllerBridge | null = null;
  private spiBridge: SpiControllerBridge | null = null;
  private uartTxCallback: ((txPin: string, byte: number) => void) | null = null;
  private ws2812 = new Ws2812Decoder();
  private serialBuffer: string[] = [];
  private tracker = new PinPulseTracker();
  private echoWindows = new Map<string, { start: number; end: number; lastTrig: boolean }>();

  constructor(hex: string, boardType: AvrBoardType = 'arduino_uno') {
    this.hex = hex;
    this.boardType = boardType;
    this.pinMap =
      boardType === 'arduino_mega'
        ? MEGA_PIN_MAP
        : boardType === 'arduino_nano'
          ? NANO_PIN_MAP
          : UNO_PIN_MAP;
    this.pinKeys = Object.keys(this.pinMap);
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
    const q = this.uartRxQueues.get(rxPin) ?? [];
    q.push(byte & 0xff);
    if (q.length > 256) q.shift();
    this.uartRxQueues.set(rxPin, q);
  }

  reset(): void {
    const isMega = this.boardType === 'arduino_mega';
    const progMem = parseIntelHex(this.hex, isMega ? 262_144 : 32_768);
    this.cpu = new CPU(progMem, isMega ? 0x2200 : 0x800);

    if (isMega) {
      this.ports = {
        A: new AVRIOPort(this.cpu, portAConfig),
        B: new AVRIOPort(this.cpu, portBConfig),
        C: new AVRIOPort(this.cpu, portCConfig),
        D: new AVRIOPort(this.cpu, portDConfig),
        E: new AVRIOPort(this.cpu, portEConfig),
        F: new AVRIOPort(this.cpu, portFConfig),
        G: new AVRIOPort(this.cpu, portGConfig),
        H: new AVRIOPort(this.cpu, portHConfig),
        J: new AVRIOPort(this.cpu, portJConfig),
        K: new AVRIOPort(this.cpu, portKConfig),
        L: new AVRIOPort(this.cpu, portLConfig),
      };
    } else {
      this.ports = {
        B: new AVRIOPort(this.cpu, portBConfig),
        C: new AVRIOPort(this.cpu, portCConfig),
        D: new AVRIOPort(this.cpu, portDConfig),
      };
    }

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

    this.spi = new AVRSPI(this.cpu, spiConfig, CPU_FREQ_HZ);
    this.spi.onByte = (value) => {
      const rx = this.spiBridge ? this.spiBridge.transferByte(value) : 0xff;
      this.spi.completeTransfer(rx);
    };

    const pinsByPort = new Map<PortName, Array<{ pid: string; bit: number }>>();
    for (const [pid, map] of Object.entries(this.pinMap)) {
      if (map.port !== undefined && map.bit !== undefined) {
        const list = pinsByPort.get(map.port) ?? [];
        list.push({ pid, bit: map.bit });
        pinsByPort.set(map.port, list);
      }
    }

    for (const [portName, port] of Object.entries(this.ports) as Array<[PortName, AVRIOPort]>) {
      const portPins = pinsByPort.get(portName) ?? [];
      port.addListener(() => {
        const nowUs = (this.cpu.cycles * 1_000_000) / CPU_FREQ_HZ;
        for (const { pid, bit } of portPins) {
          const st = port.pinState(bit);
          if (st === PinState.High || st === PinState.Low) {
            const isHigh = st === PinState.High;
            this.ws2812.sample(pid, isHigh, nowUs);
            this.spiBridge?.setPinLevel(pid, isHigh);
          }
        }
      });
    }

    this.usartsByRxPin.clear();
    this.uartRxQueues.clear();

    const uartSpecs = isMega
      ? MEGA_USART_CONFIGS
      : [{ config: usart0Config, txPin: 'D1', rxPin: 'D0', label: undefined }];

    for (const spec of uartSpecs) {
      const usart = new AVRUSART(this.cpu, spec.config, CPU_FREQ_HZ);
      this.usartsByRxPin.set(spec.rxPin, usart);
      usart.onByteTransmit = (b: number) => {
        this.uartTxCallback?.(spec.txPin, b);
      };
      usart.onLineTransmit = (line: string) => {
        const clean = line.replace(/\r$/, '');
        this.serialBuffer.push(spec.label ? `[${spec.label}] ${clean}` : clean);
      };
    }

    this.ws2812 = new Ws2812Decoder();
    this.serialBuffer = [];
    this.echoWindows.clear();
  }

  private setPinInput(pinId: string, high: boolean, voltage?: number) {
    const map = this.pinMap[pinId];
    if (!map) return;
    if (map.port !== undefined && map.bit !== undefined) {
      this.ports[map.port]?.setPin(map.bit, high);
    }
    if (map.adcChannel !== undefined && voltage !== undefined) {
      this.adc.channelValues[map.adcChannel] = Math.max(0, Math.min(5, voltage));
    }
  }

  private readPinState(pinId: string): { outputActive: boolean; high: boolean } {
    const map = this.pinMap[pinId];
    if (!map || map.port === undefined || map.bit === undefined) {
      return { outputActive: false, high: false };
    }
    const port = this.ports[map.port];
    if (!port) return { outputActive: false, high: false };
    const st = port.pinState(map.bit);
    return {
      outputActive: st === PinState.High || st === PinState.Low,
      high: st === PinState.High,
    };
  }

  private flushUartRx() {
    for (const [rxPin, queue] of this.uartRxQueues.entries()) {
      if (queue.length === 0) continue;
      const usart = this.usartsByRxPin.get(rxPin);
      if (usart && !usart.rxBusy) {
        const nextByte = queue.shift();
        if (nextByte !== undefined) usart.writeByte(nextByte);
      }
    }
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
      this.setPinInput(ir.outPin, ir.detectedBlack, ir.detectedBlack ? 5.0 : 0.0);
    }

    const targetCycles = Math.max(1, Math.round((durationUs * CPU_FREQ_HZ) / 1_000_000));
    const startCycle = this.cpu.cycles;
    const endCycle = startCycle + targetCycles;
    let prevCycle = startCycle;

    this.tracker.beginFrame();

    while (this.cpu.cycles < endCycle) {
      this.flushUartRx();
      avrInstruction(this.cpu);
      this.cpu.tick();

      const deltaCycles = this.cpu.cycles - prevCycle;
      prevCycle = this.cpu.cycles;
      const deltaUs = (deltaCycles * 1_000_000) / CPU_FREQ_HZ;
      const nowUs = (this.cpu.cycles * 1_000_000) / CPU_FREQ_HZ;

      this.tracker.advanceWindow(deltaUs);

      for (const pid of this.pinKeys) {
        const st = this.readPinState(pid);
        this.tracker.sample(pid, st.high, deltaUs, nowUs);
      }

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
    for (const pid of this.pinKeys) {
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
