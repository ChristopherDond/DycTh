import type { McuPinDrive } from '../circuitSolver';
import type { I2cControllerBridge } from '../i2c/i2cBus';
import type { VirtualMqttBroker } from '../iot/mqttBridge';
import type { SpiControllerBridge } from '../spi/spiBus';
import type { Hcsr04SensorInput, IrSensorInput, McuRunner, McuStepResult } from './types';

const RPI_GPIO_NUMS = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
];

type PyValue = unknown;

interface PyFunc {
  __pyFunc: true;
  name: string;
  params: string[];
  body: Stmt[];
  closure: Env;
}

type Env = Record<string, PyValue>;

// --- Minimal Tokenizer & Expression Parser ---

type TokKind = 'num' | 'str' | 'fstr' | 'id' | 'op' | 'eof';
interface Tok {
  kind: TokKind;
  val: string;
}

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', '//', '<<', '>>', '+=', '-=', '*=']);
const SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', '&', '|', '^', '~']);

function stripComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function tokenizeExpr(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    // Prefixed string literals: f"...", b"..."
    if ((ch === 'f' || ch === 'F' || ch === 'b' || ch === 'B') && (src[i + 1] === '"' || src[i + 1] === "'")) {
      const prefix = ch.toLowerCase();
      const q = src[i + 1];
      i += 2;
      let out = '';
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\' && i + 1 < src.length) {
          const esc = src[i + 1];
          out += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc;
          i += 2;
        } else {
          out += src[i++];
        }
      }
      i++;
      toks.push({ kind: prefix === 'f' ? 'fstr' : 'str', val: out });
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      let out = '';
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\' && i + 1 < src.length) {
          const esc = src[i + 1];
          out += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc;
          i += 2;
        } else {
          out += src[i++];
        }
      }
      i++;
      toks.push({ kind: 'str', val: out });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      if (ch === '0' && (src[end] === 'x' || src[end] === 'X' || src[end] === 'b' || src[end] === 'B')) {
        end++;
        while (end < src.length && /[0-9a-fA-F_]/.test(src[end])) end++;
      } else {
        while (end < src.length && /[0-9._]/.test(src[end])) end++;
      }
      toks.push({ kind: 'num', val: src.slice(i, end).replace(/_/g, '') });
      i = end;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let end = i + 1;
      while (end < src.length && /[a-zA-Z0-9_]/.test(src[end])) end++;
      toks.push({ kind: 'id', val: src.slice(i, end) });
      i = end;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      toks.push({ kind: 'op', val: two });
      i += 2;
      continue;
    }
    if (SINGLE_OPS.has(ch)) {
      toks.push({ kind: 'op', val: ch });
      i++;
      continue;
    }
    i++;
  }
  toks.push({ kind: 'eof', val: '' });
  return toks;
}

type Expr =
  | { kind: 'lit'; value: PyValue }
  | { kind: 'fstr'; raw: string }
  | { kind: 'var'; name: string }
  | { kind: 'list'; items: Expr[] }
  | { kind: 'dict'; pairs: Array<[Expr, Expr]> }
  | { kind: 'unary'; op: string; arg: Expr }
  | { kind: 'bin'; op: string; left: Expr; right: Expr }
  | { kind: 'attr'; obj: Expr; prop: string }
  | { kind: 'index'; obj: Expr; key: Expr }
  | { kind: 'call'; callee: Expr; args: Array<{ kw?: string; expr: Expr }> };

function parseExpr(src: string): Expr {
  const toks = tokenizeExpr(src);
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];
  const match = (kind: TokKind, val?: string) => {
    const t = peek();
    if (t.kind === kind && (val === undefined || t.val === val)) {
      pos++;
      return true;
    }
    return false;
  };

  function parseOr(): Expr {
    let left = parseAnd();
    while (match('id', 'or')) left = { kind: 'bin', op: 'or', left, right: parseAnd() };
    return left;
  }
  function parseAnd(): Expr {
    let left = parseNot();
    while (match('id', 'and')) left = { kind: 'bin', op: 'and', left, right: parseNot() };
    return left;
  }
  function parseNot(): Expr {
    if (match('id', 'not')) return { kind: 'unary', op: 'not', arg: parseNot() };
    return parseCmp();
  }
  function parseCmp(): Expr {
    let left = parseBitOr();
    while (true) {
      const t = peek();
      if (t.kind === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.val)) {
        next();
        left = { kind: 'bin', op: t.val, left, right: parseBitOr() };
      } else if (t.kind === 'id' && t.val === 'in') {
        next();
        left = { kind: 'bin', op: 'in', left, right: parseBitOr() };
      } else if (t.kind === 'id' && t.val === 'not' && toks[pos + 1]?.kind === 'id' && toks[pos + 1].val === 'in') {
        pos += 2;
        left = { kind: 'bin', op: 'not in', left, right: parseBitOr() };
      } else {
        break;
      }
    }
    return left;
  }
  function parseBitOr(): Expr {
    let left = parseBitXor();
    while (match('op', '|')) left = { kind: 'bin', op: '|', left, right: parseBitXor() };
    return left;
  }
  function parseBitXor(): Expr {
    let left = parseBitAnd();
    while (match('op', '^')) left = { kind: 'bin', op: '^', left, right: parseBitAnd() };
    return left;
  }
  function parseBitAnd(): Expr {
    let left = parseShift();
    while (match('op', '&')) left = { kind: 'bin', op: '&', left, right: parseShift() };
    return left;
  }
  function parseShift(): Expr {
    let left = parseAdd();
    while (peek().kind === 'op' && (peek().val === '<<' || peek().val === '>>')) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseAdd() };
    }
    return left;
  }
  function parseAdd(): Expr {
    let left = parseMul();
    while (peek().kind === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseMul() };
    }
    return left;
  }
  function parseMul(): Expr {
    let left = parseUnary();
    while (peek().kind === 'op' && ['*', '/', '//', '%'].includes(peek().val)) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseUnary() };
    }
    return left;
  }
  function parseUnary(): Expr {
    if (peek().kind === 'op' && (peek().val === '-' || peek().val === '+' || peek().val === '~')) {
      const op = next().val;
      return { kind: 'unary', op, arg: parseUnary() };
    }
    return parsePostfix();
  }
  function parsePostfix(): Expr {
    let node = parsePrimary();
    while (true) {
      if (match('op', '.')) {
        const prop = next().val;
        node = { kind: 'attr', obj: node, prop };
      } else if (match('op', '[')) {
        const key = parseOr();
        match('op', ']');
        node = { kind: 'index', obj: node, key };
      } else if (match('op', '(')) {
        const args: Array<{ kw?: string; expr: Expr }> = [];
        while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === ')')) {
          if (peek().kind === 'id' && toks[pos + 1]?.kind === 'op' && toks[pos + 1].val === '=') {
            const kw = next().val;
            next();
            args.push({ kw, expr: parseOr() });
          } else {
            args.push({ expr: parseOr() });
          }
          if (!match('op', ',')) break;
        }
        match('op', ')');
        node = { kind: 'call', callee: node, args };
      } else {
        break;
      }
    }
    return node;
  }
  function parsePrimary(): Expr {
    const t = peek();
    if (t.kind === 'num') {
      next();
      const num = t.val.startsWith('0x') || t.val.startsWith('0X')
        ? parseInt(t.val, 16)
        : t.val.startsWith('0b') || t.val.startsWith('0B')
          ? parseInt(t.val.slice(2), 2)
          : Number(t.val);
      return { kind: 'lit', value: num };
    }
    if (t.kind === 'str') {
      next();
      return { kind: 'lit', value: t.val };
    }
    if (t.kind === 'fstr') {
      next();
      return { kind: 'fstr', raw: t.val };
    }
    if (t.kind === 'id') {
      next();
      if (t.val === 'True') return { kind: 'lit', value: true };
      if (t.val === 'False') return { kind: 'lit', value: false };
      if (t.val === 'None') return { kind: 'lit', value: null };
      return { kind: 'var', name: t.val };
    }
    if (match('op', '(')) {
      if (match('op', ')')) return { kind: 'list', items: [] };
      const first = parseOr();
      if (match('op', ',')) {
        const items = [first];
        while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === ')')) {
          items.push(parseOr());
          if (!match('op', ',')) break;
        }
        match('op', ')');
        return { kind: 'list', items };
      }
      match('op', ')');
      return first;
    }
    if (match('op', '[')) {
      const items: Expr[] = [];
      while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === ']')) {
        items.push(parseOr());
        if (!match('op', ',')) break;
      }
      match('op', ']');
      return { kind: 'list', items };
    }
    if (match('op', '{')) {
      const pairs: Array<[Expr, Expr]> = [];
      while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === '}')) {
        const k = parseOr();
        match('op', ':');
        const v = parseOr();
        pairs.push([k, v]);
        if (!match('op', ',')) break;
      }
      match('op', '}');
      return { kind: 'dict', pairs };
    }
    next();
    return { kind: 'lit', value: null };
  }

  return parseOr();
}

// --- Indentation-based Statement Parser ---

type Stmt =
  | { kind: 'pass' }
  | { kind: 'break' }
  | { kind: 'continue' }
  | { kind: 'return'; expr?: Expr }
  | { kind: 'import'; module: string; alias?: string; names?: Array<{ name: string; alias?: string }> }
  | { kind: 'assign'; target: string; op: string; expr: Expr }
  | { kind: 'expr'; expr: Expr }
  | { kind: 'if'; branches: Array<{ cond?: Expr; body: Stmt[] }> }
  | { kind: 'while'; cond: Expr; body: Stmt[] }
  | { kind: 'for'; varName: string; iter: Expr; body: Stmt[] }
  | { kind: 'def'; name: string; params: string[]; body: Stmt[] }
  | { kind: 'try'; body: Stmt[]; exceptBody: Stmt[] };

interface CodeLine {
  indent: number;
  text: string;
}

function findTopLevelAssign(text: string): { target: string; op: string; rhs: string } | null {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0) {
      const two = text.slice(i, i + 2);
      if (two === '+=' || two === '-=' || two === '*=') {
        return { target: text.slice(0, i).trim(), op: two, rhs: text.slice(i + 2).trim() };
      }
      if (ch === '=' && text[i + 1] !== '=' && !['!', '<', '>'].includes(text[i - 1] ?? '')) {
        return { target: text.slice(0, i).trim(), op: '=', rhs: text.slice(i + 1).trim() };
      }
    }
  }
  return null;
}

function parsePythonProgram(source: string): Stmt[] {
  const lines: CodeLine[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const cleaned = stripComment(raw);
    if (!cleaned.trim()) continue;
    const expanded = cleaned.replace(/\t/g, '    ');
    const indent = expanded.length - expanded.trimStart().length;
    lines.push({ indent, text: expanded.trim() });
  }

  let idx = 0;
  function parseBlock(minIndent: number): Stmt[] {
    const stmts: Stmt[] = [];
    while (idx < lines.length && lines[idx].indent >= minIndent) {
      const cur = lines[idx];
      const text = cur.text;
      idx++;

      if (text === 'pass') {
        stmts.push({ kind: 'pass' });
      } else if (text === 'break') {
        stmts.push({ kind: 'break' });
      } else if (text === 'continue') {
        stmts.push({ kind: 'continue' });
      } else if (text === 'return' || text.startsWith('return ')) {
        const rhs = text.slice(6).trim();
        stmts.push({ kind: 'return', expr: rhs ? parseExpr(rhs) : undefined });
      } else if (text.startsWith('import ')) {
        const parts = text.slice(7).split(',');
        for (const p of parts) {
          const m = /^([a-zA-Z0-9_.]+)(?:\s+as\s+([a-zA-Z0-9_]+))?$/.exec(p.trim());
          if (m) stmts.push({ kind: 'import', module: m[1], alias: m[2] });
        }
      } else if (text.startsWith('from ')) {
        const m = /^from\s+([a-zA-Z0-9_.]+)\s+import\s+(.+)$/.exec(text);
        if (m) {
          const names = m[2].split(',').map((item) => {
            const nm = /^([a-zA-Z0-9_*]+)(?:\s+as\s+([a-zA-Z0-9_]+))?$/.exec(item.trim());
            return nm ? { name: nm[1], alias: nm[2] } : { name: item.trim() };
          });
          stmts.push({ kind: 'import', module: m[1], names });
        }
      } else if (text.startsWith('if ') && text.endsWith(':')) {
        const branches: Array<{ cond?: Expr; body: Stmt[] }> = [
          { cond: parseExpr(text.slice(3, -1)), body: parseBlock(cur.indent + 1) },
        ];
        while (idx < lines.length && lines[idx].indent === cur.indent) {
          const t2 = lines[idx].text;
          if (t2.startsWith('elif ') && t2.endsWith(':')) {
            idx++;
            branches.push({ cond: parseExpr(t2.slice(5, -1)), body: parseBlock(cur.indent + 1) });
          } else if (t2 === 'else:') {
            idx++;
            branches.push({ body: parseBlock(cur.indent + 1) });
            break;
          } else {
            break;
          }
        }
        stmts.push({ kind: 'if', branches });
      } else if (text.startsWith('while ') && text.endsWith(':')) {
        const cond = parseExpr(text.slice(6, -1));
        const body = parseBlock(cur.indent + 1);
        stmts.push({ kind: 'while', cond, body });
      } else if (text.startsWith('for ') && text.endsWith(':')) {
        const m = /^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+in\s+(.+):$/.exec(text);
        const body = parseBlock(cur.indent + 1);
        if (m) stmts.push({ kind: 'for', varName: m[1], iter: parseExpr(m[2]), body });
      } else if (text.startsWith('def ') && text.endsWith(':')) {
        const m = /^def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\):$/.exec(text);
        const body = parseBlock(cur.indent + 1);
        if (m) {
          const params = m[2]
            .split(',')
            .map((p) => p.trim().split('=')[0].trim())
            .filter(Boolean);
          stmts.push({ kind: 'def', name: m[1], params, body });
        }
      } else if (text === 'try:') {
        const body = parseBlock(cur.indent + 1);
        let exceptBody: Stmt[] = [];
        if (idx < lines.length && lines[idx].indent === cur.indent && lines[idx].text.startsWith('except')) {
          idx++;
          exceptBody = parseBlock(cur.indent + 1);
        }
        stmts.push({ kind: 'try', body, exceptBody });
      } else {
        const assign = findTopLevelAssign(text);
        if (assign) {
          stmts.push({ kind: 'assign', target: assign.target, op: assign.op, expr: parseExpr(assign.rhs) });
        } else {
          stmts.push({ kind: 'expr', expr: parseExpr(text) });
        }
      }
    }
    return stmts;
  }

  return parseBlock(0);
}

interface PinOutState {
  outputActive: boolean;
  duty: number;
  freqHz: number;
  pulseWidthUs: number;
}

interface YieldSignal {
  sleepUs?: number;
  step?: boolean;
}

class ReturnSignal {
  constructor(public value: PyValue) {}
}
class BreakSignal {}
class ContinueSignal {}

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

  private buildModules(): Record<string, Record<string, PyValue>> {
    const self = this;

    const timeMod: Record<string, PyValue> = {
      sleep: (secs: number) => ({ __sleepUs: Math.max(0, Number(secs) * 1_000_000) }),
      monotonic: () => self.nowUs / 1_000_000,
      time: () => self.nowUs / 1_000_000,
    };

    const gpiozeroMod: Record<string, PyValue> = {
      LED: (pin: number) => {
        const p = Number(pin);
        self.setGpioOutput(p, 0);
        const obj: Record<string, PyValue> = {
          pin: p,
          on: () => self.setGpioOutput(p, 1),
          off: () => self.setGpioOutput(p, 0),
          toggle: () => self.setGpioOutput(p, (self.pinStates.get(p)?.duty ?? 0) >= 0.5 ? 0 : 1),
        };
        Object.defineProperty(obj, 'value', {
          get: () => self.pinStates.get(p)?.duty ?? 0,
          set: (v: number) => self.setGpioOutput(p, Number(v) ? 1 : 0),
          enumerable: true,
        });
        return obj;
      },
      PWMLED: (pin: number) => {
        const p = Number(pin);
        self.setGpioOutput(p, 0, 500);
        const obj: Record<string, PyValue> = {
          pin: p,
          on: () => self.setGpioOutput(p, 1, 500),
          off: () => self.setGpioOutput(p, 0, 500),
        };
        Object.defineProperty(obj, 'value', {
          get: () => self.pinStates.get(p)?.duty ?? 0,
          set: (v: number) => self.setGpioOutput(p, Number(v), 500),
          enumerable: true,
        });
        return obj;
      },
      Buzzer: (pin: number) => {
        const p = Number(pin);
        self.setGpioOutput(p, 0, 0);
        return {
          pin: p,
          on: () => self.setGpioOutput(p, 0.5, 1000),
          off: () => self.setGpioOutput(p, 0, 0),
        };
      },
      Servo: (pin: number) => {
        const p = Number(pin);
        self.setGpioOutput(p, 0.075, 50, 1500);
        const obj: Record<string, PyValue> = {
          pin: p,
          min: () => self.setGpioOutput(p, 0.03, 50, 600),
          mid: () => self.setGpioOutput(p, 0.075, 50, 1500),
          max: () => self.setGpioOutput(p, 0.12, 50, 2400),
        };
        Object.defineProperty(obj, 'value', {
          get: () => (((self.pinStates.get(p)?.pulseWidthUs ?? 1500) - 1500) / 900),
          set: (v: number) => {
            const clamped = Math.max(-1, Math.min(1, Number(v)));
            const pw = 1500 + clamped * 900;
            self.setGpioOutput(p, pw / 20_000, 50, pw);
          },
          enumerable: true,
        });
        return obj;
      },
      Button: (pin: number) => {
        const p = Number(pin);
        const obj: Record<string, PyValue> = { pin: p };
        Object.defineProperty(obj, 'is_pressed', {
          get: () => self.readGpioInput(p),
          enumerable: true,
        });
        Object.defineProperty(obj, 'value', {
          get: () => (self.readGpioInput(p) ? 1 : 0),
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
        if (dir === 'OUT') self.setGpioOutput(p, 0);
        else self.pinStates.delete(p);
      },
      output: (pin: number, val: PyValue) => {
        self.setGpioOutput(Number(pin), val ? 1 : 0);
      },
      input: (pin: number) => (self.readGpioInput(Number(pin)) ? 1 : 0),
      PWM: (pin: number, freq: number) => {
        const p = Number(pin);
        let curFreq = Number(freq) || 50;
        let curDuty = 0;
        return {
          start: (dc: number) => {
            curDuty = Math.max(0, Math.min(100, Number(dc))) / 100;
            self.setGpioOutput(p, curDuty, curFreq, curFreq > 0 ? (curDuty * 1_000_000) / curFreq : 0);
          },
          ChangeDutyCycle: (dc: number) => {
            curDuty = Math.max(0, Math.min(100, Number(dc))) / 100;
            self.setGpioOutput(p, curDuty, curFreq, curFreq > 0 ? (curDuty * 1_000_000) / curFreq : 0);
          },
          ChangeFrequency: (f: number) => {
            curFreq = Number(f) || 50;
            self.setGpioOutput(p, curDuty, curFreq, curFreq > 0 ? (curDuty * 1_000_000) / curFreq : 0);
          },
          stop: () => self.setGpioOutput(p, 0, 0, 0),
        };
      },
      cleanup: () => {
        self.pinStates.clear();
      },
    };

    const smbusMod: Record<string, PyValue> = {
      SMBus: () => ({
        write_byte: (addr: number, val: number) => {
          if (!self.i2cBridge) return;
          if (self.i2cBridge.start(Number(addr), false)) {
            self.i2cBridge.writeByte(Number(val));
            self.i2cBridge.stop();
          }
        },
        write_byte_data: (addr: number, reg: number, val: number) => {
          if (!self.i2cBridge) return;
          if (self.i2cBridge.start(Number(addr), false)) {
            self.i2cBridge.writeByte(Number(reg));
            self.i2cBridge.writeByte(Number(val));
            self.i2cBridge.stop();
          }
        },
        write_i2c_block_data: (addr: number, reg: number, data: number[]) => {
          if (!self.i2cBridge) return;
          if (self.i2cBridge.start(Number(addr), false)) {
            self.i2cBridge.writeByte(Number(reg));
            for (const b of Array.isArray(data) ? data : []) {
              self.i2cBridge.writeByte(Number(b));
            }
            self.i2cBridge.stop();
          }
        },
        read_byte_data: (addr: number, reg: number) => {
          if (!self.i2cBridge) return 0xff;
          if (self.i2cBridge.start(Number(addr), false)) {
            self.i2cBridge.writeByte(Number(reg));
            self.i2cBridge.stop();
          }
          let val = 0xff;
          if (self.i2cBridge.start(Number(addr), true)) {
            val = self.i2cBridge.readByte(false);
            self.i2cBridge.stop();
          }
          return val;
        },
        read_i2c_block_data: (addr: number, reg: number, length: number) => {
          const out: number[] = [];
          const len = Math.max(0, Number(length));
          if (!self.i2cBridge) return Array.from({ length: len }, () => 0xff);
          if (self.i2cBridge.start(Number(addr), false)) {
            self.i2cBridge.writeByte(Number(reg));
            self.i2cBridge.stop();
          }
          if (self.i2cBridge.start(Number(addr), true)) {
            for (let i = 0; i < len; i++) {
              out.push(self.i2cBridge.readByte(i < len - 1));
            }
            self.i2cBridge.stop();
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
            return self.spiBridge ? self.spiBridge.transferBuffer(arr, csPin) : arr.map(() => 0xff);
          },
          xfer: (bytes: number[]) => {
            const arr = Array.isArray(bytes) ? bytes.map((b) => Number(b) & 0xff) : [];
            return self.spiBridge ? self.spiBridge.transferBuffer(arr, csPin) : arr.map(() => 0xff);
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
            for (const b of bytes) self.uartTxCallback?.('GPIO14', b);
            return bytes.length;
          },
          readline: () => {
            if (self.uartRxQueue.length === 0) return '';
            let out = '';
            while (self.uartRxQueue.length > 0) {
              const b = self.uartRxQueue.shift()!;
              out += String.fromCharCode(b);
              if (b === 10) break;
            }
            return out;
          },
          read: (size = 1) => {
            const n = Math.min(Number(size), self.uartRxQueue.length);
            let out = '';
            for (let i = 0; i < n; i++) out += String.fromCharCode(self.uartRxQueue.shift()!);
            return out;
          },
          close: () => null,
        };
        Object.defineProperty(obj, 'in_waiting', {
          get: () => self.uartRxQueue.length,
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
            if (self.mqttBroker && !self.mqttHandle) {
              self.mqttHandle = self.mqttBroker.registerLocalClient((topic, payload) => {
                self.pendingMqttMessages.push({ topic, payload });
              });
            }
            return 0;
          },
          publish: (topic: string, payload: PyValue) => {
            if (self.mqttBroker && !self.mqttHandle) {
              self.mqttHandle = self.mqttBroker.registerLocalClient((t, p) => {
                self.pendingMqttMessages.push({ topic: t, payload: p });
              });
            }
            self.mqttHandle?.publish(String(topic), String(payload));
          },
          subscribe: (topic: string) => {
            if (self.mqttBroker && !self.mqttHandle) {
              self.mqttHandle = self.mqttBroker.registerLocalClient((t, p) => {
                self.pendingMqttMessages.push({ topic: t, payload: p });
              });
            }
            self.mqttHandle?.subscribe(String(topic));
          },
          loop_start: () => null,
          loop_stop: () => null,
          loop: () => null,
          disconnect: () => {
            self.mqttHandle?.disconnect();
            self.mqttHandle = null;
          },
        };
        self.mqttClientObj = clientObj;
        Object.defineProperty(clientObj, 'on_message', {
          get: () => self.mqttCallback,
          set: (fn: PyValue) => {
            self.mqttCallback = fn;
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

  private formatPyVal(val: PyValue): string {
    if (val === null || val === undefined) return 'None';
    if (typeof val === 'boolean') return val ? 'True' : 'False';
    if (Array.isArray(val)) return `[${val.map((v) => this.formatPyVal(v)).join(', ')}]`;
    return String(val);
  }

  private evalExpr(expr: Expr, env: Env, modules: Record<string, Record<string, PyValue>>): PyValue {
    switch (expr.kind) {
      case 'lit':
        return expr.value;
      case 'fstr':
        return expr.raw.replace(/\{([^}]+)\}/g, (_, inner: string) => {
          const v = this.evalExpr(parseExpr(inner), env, modules);
          return this.formatPyVal(v);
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
        if (expr.op === 'not') return !this.isTruthy(v);
        return null;
      }
      case 'bin': {
        if (expr.op === 'and') {
          const l = this.evalExpr(expr.left, env, modules);
          return this.isTruthy(l) ? this.evalExpr(expr.right, env, modules) : l;
        }
        if (expr.op === 'or') {
          const l = this.evalExpr(expr.left, env, modules);
          return this.isTruthy(l) ? l : this.evalExpr(expr.right, env, modules);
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

  private isTruthy(val: PyValue): boolean {
    if (val === null || val === undefined || val === false || val === 0 || val === '') return false;
    if (Array.isArray(val)) return val.length > 0;
    return true;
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
            if (!br.cond || this.isTruthy(this.evalExpr(br.cond, env, modules))) {
              yield* this.execBlock(br.body, env, modules);
              break;
            }
          }
          break;
        }
        case 'while': {
          while (this.isTruthy(this.evalExpr(stmt.cond, env, modules))) {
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

    const modules = this.buildModules();
    this.rootEnv = {
      print: (...args: PyValue[]) => {
        this.serialLines.push(args.map((a) => this.formatPyVal(a)).join(' '));
        return null;
      },
      len: (x: PyValue) => (Array.isArray(x) || typeof x === 'string' ? x.length : 0),
      int: (x: PyValue, base?: number) =>
        typeof x === 'string' && base ? parseInt(x, Number(base)) : Math.trunc(Number(x)),
      float: (x: PyValue) => Number(x),
      str: (x: PyValue) => this.formatPyVal(x),
      bool: (x: PyValue) => this.isTruthy(x),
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
