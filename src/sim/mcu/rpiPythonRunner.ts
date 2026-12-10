import type { McuPinDrive } from '../circuitSolver';
import type { I2cControllerBridge } from '../i2c/i2cBus';
import type { VirtualMqttBroker } from '../iot/mqttBridge';
import type { SpiControllerBridge } from '../spi/spiBus';
import { parseExpr, parsePythonProgram } from './rpi-python/parser';
import { buildRpiModules, createRpiBuiltins, formatPyVal, isPyTruthy, type RpiStdlibContext } from './rpi-python/stdlib';
import {
  BreakSignal,
  ContinueSignal,
  type Env,
  type Expr,
  type PinOutState,
  type PyFunc,
  type PyValue,
  ReturnSignal,
  RPI_GPIO_NUMS,
  type Stmt,
  type YieldSignal,
} from './rpi-python/types';
import type { Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult } from './types';

/**
 * Cooperative offline Python VM for Raspberry Pi SBC (40-pin GPIO header).
 * Supports gpiozero, RPi.GPIO, time.sleep, smbus2.SMBus, spidev.SpiDev, serial.Serial, paho.mqtt, and print.
 */
export class RpiPythonRunner implements McuRunner {
  readonly boardType = 'rpi_sbc' as const;
  readonly logicVoltage = 3.3;

  private source: string;
  private extraFiles: Record<string, string>;
  private loadedLocalModules = new Map<string, Record<string, PyValue>>();
  private loadingModules = new Set<string>();
  private i2cBridge: I2cControllerBridge | null = null;
  private spiBridge: SpiControllerBridge | null = null;
  private uartTxCallback: ((txPin: string, byte: number) => void) | null = null;
  private mqttBroker: VirtualMqttBroker | null = null;
  private mqttHandle: ReturnType<VirtualMqttBroker['registerLocalClient']> | null = null;
  private pendingMqttMessages: Array<{ topic: string; payload: string }> = [];
  private mqttCallback: PyValue = null;
  private mqttClientObj: Record<string, PyValue> | null = null;

  private pinStates = new Map<number, PinOutState>();
  private externalInputs: Record<string, { voltage: number; high: boolean }> = {};
  private uartRxQueue: number[] = [];
  private serialLines: string[] = [];
  private diagnostics: string[] = [];

  private nowUs = 0;
  private wakeUs = 0;
  private gen: Generator<YieldSignal, void, void> | null = null;
  private rootEnv: Env = {};

  constructor(source: string, extraFiles?: Record<string, string>) {
    this.source = source;
    this.extraFiles = extraFiles ? { ...extraFiles } : {};
    this.reset();
  }

  private resolveLocalModule(
    modName: string,
    modules: Record<string, Record<string, PyValue>>,
  ): Record<string, PyValue> | undefined {
    const cached = this.loadedLocalModules.get(modName);
    if (cached) return cached;
    const fileSrc = this.extraFiles[`${modName}.py`] ?? this.extraFiles[modName];
    if (typeof fileSrc !== 'string') return undefined;
    if (this.loadingModules.has(modName)) {
      this.diagnostics.push(`[python] Import circular ignorado: ${modName}`);
      return {};
    }
    this.loadingModules.add(modName);
    const modEnv: Env = Object.create(this.rootEnv) as Env;
    try {
      const modAst = parsePythonProgram(fileSrc);
      const g = this.execBlock(modAst, modEnv, modules);
      let r = g.next();
      let guard = 0;
      while (!r.done && guard++ < 2000) r = g.next();
    } catch (err) {
      if (!(err instanceof ReturnSignal)) {
        this.diagnostics.push(`[python:${modName}] ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      this.loadingModules.delete(modName);
    }
    this.loadedLocalModules.set(modName, modEnv);
    return modEnv;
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
    this.mqttBroker = broker;
  }

  receiveUartByte(_rxPin: string, byte: number): void {
    this.uartRxQueue.push(byte & 0xff);
    if (this.uartRxQueue.length > 512) this.uartRxQueue.shift();
  }

  private setGpioOutput(pin: number, duty: number, freqHz = 0, pulseWidthUs = 0) {
    const clamped = Math.max(0, Math.min(1, duty));
    this.pinStates.set(pin, { outputActive: true, duty: clamped, freqHz, pulseWidthUs });
    this.spiBridge?.setPinLevel(`GPIO${pin}`, clamped >= 0.5);
  }

  private readGpioInput(pin: number): boolean {
    const ext = this.externalInputs[`GPIO${pin}`];
    if (ext) return ext.high;
    const out = this.pinStates.get(pin);
    return out ? out.duty >= 0.5 : false;
  }

  private createStdlibContext(): RpiStdlibContext {
    return {
      getNowUs: () => this.nowUs,
      getPinState: (pin) => this.pinStates.get(pin),
      clearPinStates: () => this.pinStates.clear(),
      deletePinState: (pin) => {
        this.pinStates.delete(pin);
      },
      setGpioOutput: (pin, duty, freqHz, pulseWidthUs) => this.setGpioOutput(pin, duty, freqHz, pulseWidthUs),
      readGpioInput: (pin) => this.readGpioInput(pin),
      getI2cBridge: () => this.i2cBridge,
      getSpiBridge: () => this.spiBridge,
      emitUartTx: (txPin, byte) => this.uartTxCallback?.(txPin, byte),
      getUartRxLength: () => this.uartRxQueue.length,
      shiftUartRx: () => this.uartRxQueue.shift(),
      ensureMqttHandle: () => {
        if (this.mqttBroker && !this.mqttHandle) {
          this.mqttHandle = this.mqttBroker.registerLocalClient((topic, payload) => {
            this.pendingMqttMessages.push({ topic, payload });
          });
        }
        return this.mqttHandle;
      },
      disconnectMqtt: () => {
        this.mqttHandle?.disconnect();
        this.mqttHandle = null;
      },
      getMqttCallback: () => this.mqttCallback,
      setMqttCallback: (fn) => {
        this.mqttCallback = fn;
      },
      setMqttClientObj: (obj) => {
        this.mqttClientObj = obj;
      },
      pushSerialLine: (line) => this.serialLines.push(line),
    };
  }

  private evalExpr(expr: Expr, env: Env, modules: Record<string, Record<string, PyValue>>): PyValue {
    switch (expr.kind) {
      case 'lit':
        return expr.value;
      case 'fstr':
        return expr.raw.replace(/\{([^}]+)\}/g, (_, inner: string) => {
          const v = this.evalExpr(parseExpr(inner), env, modules);
          return formatPyVal(v);
        });
      case 'var':
        if (expr.name in env) return env[expr.name];
        if (expr.name in this.rootEnv) return this.rootEnv[expr.name];
        return undefined;
      case 'list':
        return expr.items.map((item) => this.evalExpr(item, env, modules));
      case 'dict': {
        const obj: Record<string, PyValue> = {};
        for (const [k, v] of expr.pairs) {
          obj[String(this.evalExpr(k, env, modules))] = this.evalExpr(v, env, modules);
        }
        return obj;
      }
      case 'unary': {
        const v = this.evalExpr(expr.arg, env, modules);
        if (expr.op === '-') return -Number(v);
        if (expr.op === '+') return +Number(v);
        if (expr.op === '~') return ~Number(v);
        if (expr.op === 'not') return !isPyTruthy(v);
        return null;
      }
      case 'bin': {
        if (expr.op === 'and') {
          const l = this.evalExpr(expr.left, env, modules);
          return isPyTruthy(l) ? this.evalExpr(expr.right, env, modules) : l;
        }
        if (expr.op === 'or') {
          const l = this.evalExpr(expr.left, env, modules);
          return isPyTruthy(l) ? l : this.evalExpr(expr.right, env, modules);
        }
        const l = this.evalExpr(expr.left, env, modules);
        const r = this.evalExpr(expr.right, env, modules);
        switch (expr.op) {
          case '+':
            return typeof l === 'string' || typeof r === 'string' ? String(l) + String(r) : Number(l) + Number(r);
          case '-':
            return Number(l) - Number(r);
          case '*':
            return Number(l) * Number(r);
          case '/':
            return Number(r) === 0 ? 0 : Number(l) / Number(r);
          case '//':
            return Number(r) === 0 ? 0 : Math.floor(Number(l) / Number(r));
          case '%':
            return Number(r) === 0 ? 0 : Number(l) % Number(r);
          case '&':
            return Number(l) & Number(r);
          case '|':
            return Number(l) | Number(r);
          case '^':
            return Number(l) ^ Number(r);
          case '<<':
            return Number(l) << Number(r);
          case '>>':
            return Number(l) >> Number(r);
          case '==':
            return l === r;
          case '!=':
            return l !== r;
          case '<':
            return Number(l) < Number(r);
          case '<=':
            return Number(l) <= Number(r);
          case '>':
            return Number(l) > Number(r);
          case '>=':
            return Number(l) >= Number(r);
          case 'in':
            if (typeof r === 'string') return r.includes(String(l));
            if (Array.isArray(r)) return r.includes(l);
            return false;
          case 'not in':
            if (typeof r === 'string') return !r.includes(String(l));
            if (Array.isArray(r)) return !r.includes(l);
            return true;
        }
        return null;
      }
      case 'attr': {
        const obj = this.evalExpr(expr.obj, env, modules);
        if (typeof obj === 'string') {
          if (expr.prop === 'strip') return () => obj.trim();
          if (expr.prop === 'upper') return () => obj.toUpperCase();
          if (expr.prop === 'lower') return () => obj.toLowerCase();
          if (expr.prop === 'encode') return () => obj;
          if (expr.prop === 'decode') return () => obj;
          if (expr.prop === 'split') return (sep?: string) => (sep ? obj.split(sep) : obj.trim().split(/\s+/));
        }
        if (Array.isArray(obj)) {
          if (expr.prop === 'append') return (x: PyValue) => { obj.push(x); return null; };
          if (expr.prop === 'pop') return () => obj.pop();
        }
        if (obj && typeof obj === 'object') {
          return (obj as Record<string, PyValue>)[expr.prop];
        }
        return undefined;
      }
      case 'index': {
        const obj = this.evalExpr(expr.obj, env, modules);
        const key = this.evalExpr(expr.key, env, modules);
        if (Array.isArray(obj) || typeof obj === 'string') {
          const i = Number(key);
          return obj[i < 0 ? obj.length + i : i];
        }
        if (obj && typeof obj === 'object') {
          return (obj as Record<string, PyValue>)[String(key)];
        }
        return undefined;
      }
      case 'call': {
        const fn = this.evalExpr(expr.callee, env, modules);
        const posArgs: PyValue[] = [];
        const kwArgs: Record<string, PyValue> = {};
        for (const a of expr.args) {
          const val = this.evalExpr(a.expr, env, modules);
          if (a.kw) kwArgs[a.kw] = val;
          else posArgs.push(val);
        }
        if (typeof fn === 'function') {
          return (fn as (...args: PyValue[]) => PyValue)(...posArgs, ...(Object.keys(kwArgs).length ? [kwArgs] : []));
        }
        if (fn && typeof fn === 'object' && '__pyFunc' in fn) {
          const pyFn = fn as PyFunc;
          const localEnv: Env = Object.create(pyFn.closure) as Env;
          pyFn.params.forEach((p, i) => {
            localEnv[p] = p in kwArgs ? kwArgs[p] : posArgs[i];
          });
          // Synchronous execution for helper functions
          const g = this.execBlock(pyFn.body, localEnv, modules);
          try {
            let r = g.next();
            let guard = 0;
            while (!r.done && guard++ < 500) r = g.next();
          } catch (sig) {
            if (sig instanceof ReturnSignal) return sig.value;
            throw sig;
          }
          return null;
        }
        return null;
      }
    }
  }

  private assignTarget(target: string, op: string, val: PyValue, env: Env, modules: Record<string, Record<string, PyValue>>) {
    const applyOp = (cur: PyValue) =>
      op === '+='
        ? typeof cur === 'string' || typeof val === 'string'
          ? String(cur) + String(val)
          : Number(cur) + Number(val)
        : op === '-='
          ? Number(cur) - Number(val)
          : op === '*='
            ? Number(cur) * Number(val)
            : val;

    if (target.includes('.') || target.includes('[')) {
      const parsed = parseExpr(target);
      if (parsed.kind === 'attr') {
        const obj = this.evalExpr(parsed.obj, env, modules) as Record<string, PyValue> | undefined;
        if (obj && typeof obj === 'object') {
          obj[parsed.prop] = applyOp(obj[parsed.prop]);
        }
        return;
      }
      if (parsed.kind === 'index') {
        const obj = this.evalExpr(parsed.obj, env, modules) as Record<string, PyValue> | PyValue[] | undefined;
        const key = this.evalExpr(parsed.key, env, modules);
        if (Array.isArray(obj)) {
          obj[Number(key)] = applyOp(obj[Number(key)]);
        } else if (obj && typeof obj === 'object') {
          obj[String(key)] = applyOp(obj[String(key)]);
        }
        return;
      }
    }

    const cur = target in env ? env[target] : this.rootEnv[target];
    env[target] = applyOp(cur);
  }

  private *execBlock(
    stmts: Stmt[],
    env: Env,
    modules: Record<string, Record<string, PyValue>>,
  ): Generator<YieldSignal, void, void> {
    for (const stmt of stmts) {
      if (this.pendingMqttMessages.length > 0 && this.mqttCallback) {
        const msgs = this.pendingMqttMessages.splice(0);
        for (const m of msgs) {
          const msgObj = { topic: m.topic, payload: m.payload };
          if (this.mqttCallback && typeof this.mqttCallback === 'object' && '__pyFunc' in this.mqttCallback) {
            const pyFn = this.mqttCallback as PyFunc;
            const localEnv: Env = Object.create(pyFn.closure) as Env;
            if (pyFn.params[0]) localEnv[pyFn.params[0]] = this.mqttClientObj;
            if (pyFn.params[1]) localEnv[pyFn.params[1]] = null;
            if (pyFn.params[2]) localEnv[pyFn.params[2]] = msgObj;
            try {
              yield* this.execBlock(pyFn.body, localEnv, modules);
            } catch (sig) {
              if (!(sig instanceof ReturnSignal)) throw sig;
            }
          }
        }
      }

      switch (stmt.kind) {
        case 'pass':
          break;
        case 'break':
          throw new BreakSignal();
        case 'continue':
          throw new ContinueSignal();
        case 'return':
          throw new ReturnSignal(stmt.expr ? this.evalExpr(stmt.expr, env, modules) : null);
        case 'import': {
          const mod = modules[stmt.module] ?? this.resolveLocalModule(stmt.module, modules);
          if (mod) {
            if (stmt.names) {
              for (const n of stmt.names) {
                env[n.alias ?? n.name] = mod[n.name];
              }
            } else {
              env[stmt.alias ?? stmt.module.split('.')[0]] = stmt.alias
                ? mod
                : modules[stmt.module.split('.')[0]] ?? mod;
            }
          }
          break;
        }
        case 'assign': {
          const val = this.evalExpr(stmt.expr, env, modules);
          this.assignTarget(stmt.target, stmt.op, val, env, modules);
          break;
        }
        case 'expr': {
          const res = this.evalExpr(stmt.expr, env, modules);
          if (res && typeof res === 'object' && '__sleepUs' in res) {
            yield { sleepUs: (res as { __sleepUs: number }).__sleepUs };
          }
          break;
        }
        case 'if': {
          for (const br of stmt.branches) {
            if (!br.cond || isPyTruthy(this.evalExpr(br.cond, env, modules))) {
              yield* this.execBlock(br.body, env, modules);
              break;
            }
          }
          break;
        }
        case 'while': {
          while (isPyTruthy(this.evalExpr(stmt.cond, env, modules))) {
            yield { step: true };
            try {
              yield* this.execBlock(stmt.body, env, modules);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          break;
        }
        case 'for': {
          const iter = this.evalExpr(stmt.iter, env, modules);
          const list = Array.isArray(iter) ? iter : typeof iter === 'string' ? Array.from(iter) : [];
          for (const item of list) {
            env[stmt.varName] = item;
            yield { step: true };
            try {
              yield* this.execBlock(stmt.body, env, modules);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          break;
        }
        case 'def': {
          const fn: PyFunc = {
            __pyFunc: true,
            name: stmt.name,
            params: stmt.params,
            body: stmt.body,
            closure: env,
          };
          env[stmt.name] = fn;
          break;
        }
        case 'try': {
          try {
            yield* this.execBlock(stmt.body, env, modules);
          } catch (sig) {
            if (sig instanceof ReturnSignal || sig instanceof BreakSignal || sig instanceof ContinueSignal) {
              throw sig;
            }
            yield* this.execBlock(stmt.exceptBody, env, modules);
          }
          break;
        }
      }
    }
  }

  reset(): void {
    this.mqttHandle?.disconnect();
    this.mqttHandle = null;
    this.pendingMqttMessages = [];
    this.mqttCallback = null;
    this.mqttClientObj = null;
    this.pinStates.clear();
    this.uartRxQueue = [];
    this.serialLines = [];
    this.diagnostics = [];
    this.loadedLocalModules.clear();
    this.loadingModules.clear();
    this.nowUs = 0;
    this.wakeUs = 0;

    const ctx = this.createStdlibContext();
    const modules = buildRpiModules(ctx);
    this.rootEnv = createRpiBuiltins(ctx);

    try {
      const ast = parsePythonProgram(this.source);
      this.gen = this.execBlock(ast, this.rootEnv, modules);
    } catch (err) {
      this.diagnostics.push(`[python] ${err instanceof Error ? err.message : String(err)}`);
      this.gen = null;
    }
  }

  step(
    durationUs: number,
    externalInputs: Record<string, { voltage: number; high: boolean }>,
    _hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult {
    this.externalInputs = { ...externalInputs };
    for (const ir of irSensors) {
      this.externalInputs[ir.outPin] = {
        voltage: ir.detectedBlack ? 3.3 : 0,
        high: ir.detectedBlack,
      };
    }

    this.nowUs += Math.max(100, durationUs);

    let ops = 0;
    const MAX_OPS = 400;
    while (this.gen && this.nowUs >= this.wakeUs && ops < MAX_OPS) {
      ops++;
      try {
        const res = this.gen.next();
        if (res.done) {
          this.gen = null;
          break;
        }
        if (res.value?.sleepUs && res.value.sleepUs > 0) {
          this.wakeUs = this.nowUs + res.value.sleepUs;
          break;
        }
      } catch (err) {
        this.diagnostics.push(`[python] ${err instanceof Error ? err.message : String(err)}`);
        this.gen = null;
        break;
      }
    }

    const pins: Record<string, McuPinDrive> = {};
    for (const gp of RPI_GPIO_NUMS) {
      const st = this.pinStates.get(gp);
      if (st?.outputActive) {
        pins[`GPIO${gp}`] = {
          outputActive: true,
          high: st.duty >= 0.5,
          voltage: st.duty * this.logicVoltage,
          duty: st.duty,
          pulseWidthUs: st.pulseWidthUs,
          freqHz: st.freqHz,
        };
      } else {
        pins[`GPIO${gp}`] = {
          outputActive: false,
          high: false,
          voltage: 0,
          duty: 0,
          pulseWidthUs: 0,
          freqHz: 0,
        };
      }
    }

    const serialLines = this.serialLines;
    const diagnostics = this.diagnostics;
    this.serialLines = [];
    this.diagnostics = [];

    return { pins, serialLines, diagnostics };
  }
}
