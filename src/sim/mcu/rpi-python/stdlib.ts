import type { I2cControllerBridge } from '../../i2c/i2cBus';
import type { VirtualMqttBroker } from '../../iot/mqttBridge';
import type { SpiControllerBridge } from '../../spi/spiBus';
import type { Env, PinOutState, PyValue } from './types';

export interface RpiStdlibContext {
  getNowUs: () => number;
  getPinState: (pin: number) => PinOutState | undefined;
  clearPinStates: () => void;
  deletePinState: (pin: number) => void;
  setGpioOutput: (pin: number, duty: number, freqHz?: number, pulseWidthUs?: number) => void;
  readGpioInput: (pin: number) => boolean;
  getI2cBridge: () => I2cControllerBridge | null;
  getSpiBridge: () => SpiControllerBridge | null;
  emitUartTx: (txPin: string, byte: number) => void;
  getUartRxLength: () => number;
  shiftUartRx: () => number | undefined;
  ensureMqttHandle: () => ReturnType<VirtualMqttBroker['registerLocalClient']> | null;
  disconnectMqtt: () => void;
  getMqttCallback: () => PyValue;
  setMqttCallback: (fn: PyValue) => void;
  setMqttClientObj: (obj: Record<string, PyValue>) => void;
  pushSerialLine: (line: string) => void;
}

export function formatPyVal(val: PyValue): string {
  if (val === null || val === undefined) return 'None';
  if (typeof val === 'boolean') return val ? 'True' : 'False';
  if (Array.isArray(val)) return `[${val.map((v) => formatPyVal(v)).join(', ')}]`;
  return String(val);
}

export function isPyTruthy(val: PyValue): boolean {
  if (val === null || val === undefined || val === false || val === 0 || val === '') return false;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

export function createRpiBuiltins(ctx: RpiStdlibContext): Env {
  return {
    print: (...args: PyValue[]) => {
      ctx.pushSerialLine(args.map((a) => formatPyVal(a)).join(' '));
      return null;
    },
    len: (x: PyValue) => (Array.isArray(x) || typeof x === 'string' ? x.length : 0),
    int: (x: PyValue, base?: number) =>
      typeof x === 'string' && base ? parseInt(x, Number(base)) : Math.trunc(Number(x)),
    float: (x: PyValue) => Number(x),
    str: (x: PyValue) => formatPyVal(x),
    bool: (x: PyValue) => isPyTruthy(x),
    abs: (x: PyValue) => Math.abs(Number(x)),
    min: (...xs: PyValue[]) => Math.min(...xs.map(Number)),
    max: (...xs: PyValue[]) => Math.max(...xs.map(Number)),
    round: (x: PyValue, d = 0) => {
      const f = 10 ** Number(d);
      return Math.round(Number(x) * f) / f;
    },
    chr: (n: PyValue) => String.fromCharCode(Number(n)),
    ord: (s: PyValue) => String(s).charCodeAt(0) || 0,
    hex: (n: PyValue) => `0x${(Number(n) >>> 0).toString(16)}`,
    bytes: (x: PyValue) => (typeof x === 'string' ? x : Array.isArray(x) ? x : []),
    range: (a: PyValue, b?: PyValue, step = 1) => {
      const start = b === undefined ? 0 : Number(a);
      const stop = b === undefined ? Number(a) : Number(b);
      const st = Number(step) || 1;
      const out: number[] = [];
      for (let i = start; st > 0 ? i < stop : i > stop; i += st) {
        out.push(i);
        if (out.length > 2000) break;
      }
      return out;
    },
  };
}

export function buildRpiModules(ctx: RpiStdlibContext): Record<string, Record<string, PyValue>> {
  const timeMod: Record<string, PyValue> = {
    sleep: (secs: number) => ({ __sleepUs: Math.max(0, Number(secs) * 1_000_000) }),
    monotonic: () => ctx.getNowUs() / 1_000_000,
    time: () => ctx.getNowUs() / 1_000_000,
  };

  const gpiozeroMod: Record<string, PyValue> = {
    LED: (pin: number) => {
      const p = Number(pin);
      ctx.setGpioOutput(p, 0);
      const obj: Record<string, PyValue> = {
        pin: p,
        on: () => ctx.setGpioOutput(p, 1),
        off: () => ctx.setGpioOutput(p, 0),
        toggle: () => ctx.setGpioOutput(p, (ctx.getPinState(p)?.duty ?? 0) >= 0.5 ? 0 : 1),
      };
      Object.defineProperty(obj, 'value', {
        get: () => ctx.getPinState(p)?.duty ?? 0,
        set: (v: number) => ctx.setGpioOutput(p, Number(v) ? 1 : 0),
        enumerable: true,
      });
      return obj;
    },
    PWMLED: (pin: number) => {
      const p = Number(pin);
      ctx.setGpioOutput(p, 0, 500);
      const obj: Record<string, PyValue> = {
        pin: p,
        on: () => ctx.setGpioOutput(p, 1, 500),
        off: () => ctx.setGpioOutput(p, 0, 500),
      };
      Object.defineProperty(obj, 'value', {
        get: () => ctx.getPinState(p)?.duty ?? 0,
        set: (v: number) => ctx.setGpioOutput(p, Number(v), 500),
        enumerable: true,
      });
      return obj;
    },
    Buzzer: (pin: number) => {
      const p = Number(pin);
      ctx.setGpioOutput(p, 0, 0);
      return {
        pin: p,
        on: () => ctx.setGpioOutput(p, 0.5, 1000),
        off: () => ctx.setGpioOutput(p, 0, 0),
      };
    },
    Servo: (pin: number) => {
      const p = Number(pin);
      ctx.setGpioOutput(p, 0.075, 50, 1500);
      const obj: Record<string, PyValue> = {
        pin: p,
        min: () => ctx.setGpioOutput(p, 0.03, 50, 600),
        mid: () => ctx.setGpioOutput(p, 0.075, 50, 1500),
        max: () => ctx.setGpioOutput(p, 0.12, 50, 2400),
      };
      Object.defineProperty(obj, 'value', {
        get: () => (((ctx.getPinState(p)?.pulseWidthUs ?? 1500) - 1500) / 900),
        set: (v: number) => {
          const clamped = Math.max(-1, Math.min(1, Number(v)));
          const pw = 1500 + clamped * 900;
          ctx.setGpioOutput(p, pw / 20_000, 50, pw);
        },
        enumerable: true,
      });
      return obj;
    },
    Button: (pin: number) => {
      const p = Number(pin);
      const obj: Record<string, PyValue> = { pin: p };
      Object.defineProperty(obj, 'is_pressed', {
        get: () => ctx.readGpioInput(p),
        enumerable: true,
      });
      Object.defineProperty(obj, 'value', {
        get: () => (ctx.readGpioInput(p) ? 1 : 0),
        enumerable: true,
      });
      return obj;
    },
  };

  const rpiGpioMod: Record<string, PyValue> = {
    BCM: 'BCM',
    BOARD: 'BOARD',
    OUT: 'OUT',
    IN: 'IN',
    HIGH: 1,
    LOW: 0,
    PUD_UP: 'PUD_UP',
    PUD_DOWN: 'PUD_DOWN',
    setwarnings: () => null,
    setmode: () => null,
    setup: (pin: number, dir: string) => {
      const p = Number(pin);
      if (dir === 'OUT') ctx.setGpioOutput(p, 0);
      else ctx.deletePinState(p);
    },
    output: (pin: number, val: PyValue) => {
      ctx.setGpioOutput(Number(pin), val ? 1 : 0);
    },
    input: (pin: number) => (ctx.readGpioInput(Number(pin)) ? 1 : 0),
    PWM: (pin: number, freq: number) => {
      const p = Number(pin);
      let curFreq = Number(freq) || 50;
      let curDuty = 0;
      return {
        start: (dc: number) => {
          curDuty = Math.max(0, Math.min(100, Number(dc))) / 100;
          ctx.setGpioOutput(p, curDuty, curFreq, curFreq > 0 ? (curDuty * 1_000_000) / curFreq : 0);
        },
        ChangeDutyCycle: (dc: number) => {
          curDuty = Math.max(0, Math.min(100, Number(dc))) / 100;
          ctx.setGpioOutput(p, curDuty, curFreq, curFreq > 0 ? (curDuty * 1_000_000) / curFreq : 0);
        },
        ChangeFrequency: (f: number) => {
          curFreq = Number(f) || 50;
          ctx.setGpioOutput(p, curDuty, curFreq, curFreq > 0 ? (curDuty * 1_000_000) / curFreq : 0);
        },
        stop: () => ctx.setGpioOutput(p, 0, 0, 0),
      };
    },
    cleanup: () => {
      ctx.clearPinStates();
    },
  };

  const smbusMod: Record<string, PyValue> = {
    SMBus: () => ({
      write_byte: (addr: number, val: number) => {
        const i2c = ctx.getI2cBridge();
        if (!i2c) return;
        if (i2c.start(Number(addr), false)) {
          i2c.writeByte(Number(val));
          i2c.stop();
        }
      },
      write_byte_data: (addr: number, reg: number, val: number) => {
        const i2c = ctx.getI2cBridge();
        if (!i2c) return;
        if (i2c.start(Number(addr), false)) {
          i2c.writeByte(Number(reg));
          i2c.writeByte(Number(val));
          i2c.stop();
        }
      },
      write_i2c_block_data: (addr: number, reg: number, data: number[]) => {
        const i2c = ctx.getI2cBridge();
        if (!i2c) return;
        if (i2c.start(Number(addr), false)) {
          i2c.writeByte(Number(reg));
          for (const b of Array.isArray(data) ? data : []) {
            i2c.writeByte(Number(b));
          }
          i2c.stop();
        }
      },
      read_byte_data: (addr: number, reg: number) => {
        const i2c = ctx.getI2cBridge();
        if (!i2c) return 0xff;
        if (i2c.start(Number(addr), false)) {
          i2c.writeByte(Number(reg));
          i2c.stop();
        }
        let val = 0xff;
        if (i2c.start(Number(addr), true)) {
          val = i2c.readByte(false);
          i2c.stop();
        }
        return val;
      },
      read_i2c_block_data: (addr: number, reg: number, length: number) => {
        const out: number[] = [];
        const len = Math.max(0, Number(length));
        const i2c = ctx.getI2cBridge();
        if (!i2c) return Array.from({ length: len }, () => 0xff);
        if (i2c.start(Number(addr), false)) {
          i2c.writeByte(Number(reg));
          i2c.stop();
        }
        if (i2c.start(Number(addr), true)) {
          for (let i = 0; i < len; i++) {
            out.push(i2c.readByte(i < len - 1));
          }
          i2c.stop();
        }
        return out;
      },
      close: () => null,
    }),
  };

  const spidevMod: Record<string, PyValue> = {
    SpiDev: () => {
      let csPin = 'GPIO8';
      return {
        max_speed_hz: 1_000_000,
        open: (_bus = 0, dev = 0) => {
          csPin = Number(dev) === 1 ? 'GPIO7' : 'GPIO8';
        },
        xfer2: (bytes: number[]) => {
          const arr = Array.isArray(bytes) ? bytes.map((b) => Number(b) & 0xff) : [];
          const spi = ctx.getSpiBridge();
          return spi ? spi.transferBuffer(arr, csPin) : arr.map(() => 0xff);
        },
        xfer: (bytes: number[]) => {
          const arr = Array.isArray(bytes) ? bytes.map((b) => Number(b) & 0xff) : [];
          const spi = ctx.getSpiBridge();
          return spi ? spi.transferBuffer(arr, csPin) : arr.map(() => 0xff);
        },
        close: () => null,
      };
    },
  };

  const serialMod: Record<string, PyValue> = {
    Serial: () => {
      const obj: Record<string, PyValue> = {
        write: (data: PyValue) => {
          const bytes: number[] =
            typeof data === 'string'
              ? Array.from(data, (ch) => ch.charCodeAt(0) & 0xff)
              : Array.isArray(data)
                ? data.map((b) => Number(b) & 0xff)
                : [];
          for (const b of bytes) ctx.emitUartTx('GPIO14', b);
          return bytes.length;
        },
        readline: () => {
          if (ctx.getUartRxLength() === 0) return '';
          let out = '';
          while (ctx.getUartRxLength() > 0) {
            const b = ctx.shiftUartRx()!;
            out += String.fromCharCode(b);
            if (b === 10) break;
          }
          return out;
        },
        read: (size = 1) => {
          const n = Math.min(Number(size), ctx.getUartRxLength());
          let out = '';
          for (let i = 0; i < n; i++) out += String.fromCharCode(ctx.shiftUartRx()!);
          return out;
        },
        close: () => null,
      };
      Object.defineProperty(obj, 'in_waiting', {
        get: () => ctx.getUartRxLength(),
        enumerable: true,
      });
      return obj;
    },
  };

  const pahoClientMod: Record<string, PyValue> = {
    Client: () => {
      const clientObj: Record<string, PyValue> = {
        on_message: null,
        connect: () => {
          ctx.ensureMqttHandle();
          return 0;
        },
        publish: (topic: string, payload: PyValue) => {
          ctx.ensureMqttHandle()?.publish(String(topic), String(payload));
        },
        subscribe: (topic: string) => {
          ctx.ensureMqttHandle()?.subscribe(String(topic));
        },
        loop_start: () => null,
        loop_stop: () => null,
        loop: () => null,
        disconnect: () => {
          ctx.disconnectMqtt();
        },
      };
      ctx.setMqttClientObj(clientObj);
      Object.defineProperty(clientObj, 'on_message', {
        get: () => ctx.getMqttCallback(),
        set: (fn: PyValue) => {
          ctx.setMqttCallback(fn);
        },
        enumerable: true,
      });
      return clientObj;
    },
  };

  const pahoMqttMod: Record<string, PyValue> = { client: pahoClientMod, Client: pahoClientMod.Client };
  const pahoMod: Record<string, PyValue> = { mqtt: pahoMqttMod };
  const rpiRootMod: Record<string, PyValue> = { GPIO: rpiGpioMod };

  return {
    time: timeMod,
    gpiozero: gpiozeroMod,
    'RPi.GPIO': rpiGpioMod,
    RPi: rpiRootMod,
    smbus2: smbusMod,
    smbus: smbusMod,
    spidev: spidevMod,
    serial: serialMod,
    'paho.mqtt.client': pahoClientMod,
    'paho.mqtt': pahoMqttMod,
    paho: pahoMod,
  };
}
