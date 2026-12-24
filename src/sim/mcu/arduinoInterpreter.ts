import type { McuPinDrive } from '../circuitSolver';
import type { Hcsr04SensorInput, IrSensorInput, McuBoardType, McuRunner, McuStepResult } from './types';

type TokenKind = 'num' | 'str' | 'ident' | 'op' | 'punct' | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  line: number;
}

type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'ident'; name: string }
  | { kind: 'array'; elements: Expr[] }
  | { kind: 'index'; target: Expr; index: Expr }
  | { kind: 'member'; object: Expr; property: string }
  | { kind: 'unary'; op: string; arg: Expr }
  | { kind: 'update'; op: '++' | '--'; prefix: boolean; arg: Expr }
  | { kind: 'binary'; op: string; left: Expr; right: Expr }
  | { kind: 'ternary'; test: Expr; consequent: Expr; alternate: Expr }
  | { kind: 'assign'; op: string; target: Expr; value: Expr }
  | { kind: 'call'; callee: Expr; args: Expr[] };

type Stmt =
  | { kind: 'empty' }
  | { kind: 'block'; body: Stmt[] }
  | { kind: 'var'; typeName: string; name: string; init: Expr | null }
  | { kind: 'expr'; expr: Expr }
  | { kind: 'if'; test: Expr; consequent: Stmt; alternate: Stmt | null }
  | { kind: 'while'; test: Expr; body: Stmt }
  | { kind: 'doWhile'; body: Stmt; test: Expr }
  | { kind: 'for'; init: Stmt | null; test: Expr | null; update: Expr | null; body: Stmt }
  | { kind: 'return'; value: Expr | null }
  | { kind: 'break' }
  | { kind: 'continue' };

interface FuncDecl {
  name: string;
  params: string[];
  body: Stmt[];
}

interface ProgramAst {
  globals: Stmt[];
  functions: Map<string, FuncDecl>;
}

type Val = number | string | boolean | Val[] | ServoHandle | null;

interface ServoHandle {
  __servo: true;
  pinId: string | null;
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {
  constructor(public value: Val) {}
}

type YieldSignal = { wakeUs: number } | undefined;

interface Env {
  [name: string]: Val;
}

interface PinState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  outputActive: boolean;
  high: boolean;
  voltage: number;
  duty: number;
  pulseWidthUs: number;
  freqHz: number;
  toneEndUs: number | null;
}

const TYPE_KEYWORDS = new Set([
  'void', 'int', 'long', 'short', 'float', 'double', 'bool', 'boolean', 'byte', 'char', 'String',
  'unsigned', 'signed', 'const', 'static', 'auto', 'size_t',
  'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'Servo',
]);

const MULTI_OPS = ['++', '--', '+=', '-=', '*=', '/=', '%=', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>'];
const SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '=', '!', '<', '>', '&', '|', '^', '~', '?']);
const PUNCTS = new Set(['(', ')', '{', '}', '[', ']', ',', ';', ':', '.']);

function preprocessDefines(source: string): string {
  const defines = new Map<string, string>();
  const lines = source.split(/\r?\n/);
  const out: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#include')) {
      out.push('');
      continue;
    }
    const defMatch = /^#define\s+([A-Za-z_]\w*)(?:\s+(.+))?$/.exec(trimmed);
    if (defMatch) {
      defines.set(defMatch[1], (defMatch[2] ?? '1').trim());
      out.push('');
      continue;
    }
    if (trimmed.startsWith('#')) {
      out.push('');
      continue;
    }
    out.push(line);
  }

  let text = out.join('\n');
  for (const [k, v] of defines.entries()) {
    const re = new RegExp(`\\b${k}\\b`, 'g');
    text = text.replace(re, v);
  }
  return text;
}

function tokenize(rawSource: string): Token[] {
  const src = preprocessDefines(rawSource);
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;

  while (i < src.length) {
    const ch = src[i];
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let val = '';
      while (i < src.length && src[i] !== quote) {
        if (src[i] === '\\' && i + 1 < src.length) {
          const esc = src[i + 1];
          val += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc === 'r' ? '\r' : esc;
          i += 2;
        } else {
          if (src[i] === '\n') line += 1;
          val += src[i++];
        }
      }
      i += 1;
      tokens.push({ kind: 'str', value: val, line });
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(src[i + 1] ?? ''))) {
      let start = i;
      if (ch === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        i += 2;
        while (i < src.length && /[0-9a-fA-F]/.test(src[i])) i += 1;
      } else {
        while (i < src.length && /[\d.]/.test(src[i])) i += 1;
      }
      while (i < src.length && /[uUlLfF]/.test(src[i])) i += 1;
      tokens.push({ kind: 'num', value: src.slice(start, i), line });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i += 1;
      tokens.push({ kind: 'ident', value: src.slice(start, i), line });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (MULTI_OPS.includes(two)) {
      tokens.push({ kind: 'op', value: two, line });
      i += 2;
      continue;
    }
    if (SINGLE_OPS.has(ch)) {
      tokens.push({ kind: 'op', value: ch, line });
      i += 1;
      continue;
    }
    if (PUNCTS.has(ch)) {
      tokens.push({ kind: 'punct', value: ch, line });
      i += 1;
      continue;
    }
    throw new Error(`Caractere inesperado '${ch}' na linha ${line}.`);
  }

  tokens.push({ kind: 'eof', value: '', line });
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    return this.tokens[this.pos++] ?? this.tokens[this.tokens.length - 1];
  }

  private match(kind: TokenKind, value?: string): boolean {
    const t = this.peek();
    if (t.kind === kind && (value === undefined || t.value === value)) {
      this.pos += 1;
      return true;
    }
    return false;
  }

  private expect(kind: TokenKind, value?: string): Token {
    const t = this.peek();
    if (t.kind === kind && (value === undefined || t.value === value)) {
      return this.next();
    }
    throw new Error(
      `Esperado ${value ? `'${value}'` : kind}, encontrado '${t.value || t.kind}' na linha ${t.line}.`,
    );
  }

  private looksLikeType(): boolean {
    const t = this.peek();
    return t.kind === 'ident' && TYPE_KEYWORDS.has(t.value);
  }

  private consumeType(): string {
    const parts: string[] = [];
    while (this.looksLikeType()) {
      parts.push(this.next().value);
    }
    while (this.match('op', '*')) {
      parts.push('*');
    }
    return parts.join(' ');
  }

  parseProgram(): ProgramAst {
    const globals: Stmt[] = [];
    const functions = new Map<string, FuncDecl>();

    while (this.peek().kind !== 'eof') {
      if (this.match('punct', ';')) continue;
      if (this.looksLikeType()) {
        const typeName = this.consumeType();
        const name = this.expect('ident').value;
        if (this.match('punct', '(')) {
          const params: string[] = [];
          if (!this.match('punct', ')')) {
            do {
              if (this.looksLikeType()) this.consumeType();
              const paramName = this.expect('ident').value;
              if (this.match('punct', '[')) {
                if (!this.match('punct', ']')) {
                  this.parseExpr();
                  this.expect('punct', ']');
                }
              }
              params.push(paramName);
            } while (this.match('punct', ','));
            this.expect('punct', ')');
          }
          if (this.match('punct', ';')) continue; // forward declaration
          const body = this.parseBlockBody();
          functions.set(name, { name, params, body });
          continue;
        }
        // Global variable declaration
        globals.push(this.finishVarDecl(typeName, name));
        continue;
      }
      globals.push(this.parseStmt());
    }

    return { globals, functions };
  }

  private finishVarDecl(typeName: string, name: string): Stmt {
    if (this.match('punct', '[')) {
      if (!this.match('punct', ']')) {
        this.parseExpr();
        this.expect('punct', ']');
      }
    }
    let init: Expr | null = null;
    if (this.match('op', '=')) {
      init = this.peek().kind === 'punct' && this.peek().value === '{' ? this.parseArrayLiteral() : this.parseExpr();
    }
    this.match('punct', ';');
    return { kind: 'var', typeName, name, init };
  }

  private parseArrayLiteral(): Expr {
    this.expect('punct', '{');
    const elements: Expr[] = [];
    if (!this.match('punct', '}')) {
      do {
        if (this.peek().kind === 'punct' && this.peek().value === '}') break;
        elements.push(this.parseExpr());
      } while (this.match('punct', ','));
      this.expect('punct', '}');
    }
    return { kind: 'array', elements };
  }

  private parseBlockBody(): Stmt[] {
    this.expect('punct', '{');
    const body: Stmt[] = [];
    while (this.peek().kind !== 'eof' && !(this.peek().kind === 'punct' && this.peek().value === '}')) {
      body.push(this.parseStmt());
    }
    this.expect('punct', '}');
    return body;
  }

  private parseStmt(): Stmt {
    if (this.match('punct', ';')) return { kind: 'empty' };
    if (this.peek().kind === 'punct' && this.peek().value === '{') {
      return { kind: 'block', body: this.parseBlockBody() };
    }
    if (this.match('ident', 'if')) {
      this.expect('punct', '(');
      const test = this.parseExpr();
      this.expect('punct', ')');
      const consequent = this.parseStmt();
      const alternate = this.match('ident', 'else') ? this.parseStmt() : null;
      return { kind: 'if', test, consequent, alternate };
    }
    if (this.match('ident', 'while')) {
      this.expect('punct', '(');
      const test = this.parseExpr();
      this.expect('punct', ')');
      const body = this.parseStmt();
      return { kind: 'while', test, body };
    }
    if (this.match('ident', 'do')) {
      const body = this.parseStmt();
      this.expect('ident', 'while');
      this.expect('punct', '(');
      const test = this.parseExpr();
      this.expect('punct', ')');
      this.expect('punct', ';');
      return { kind: 'doWhile', body, test };
    }
    if (this.match('ident', 'for')) {
      this.expect('punct', '(');
      let init: Stmt | null = null;
      if (this.match('punct', ';')) {
        init = null;
      } else if (this.looksLikeType()) {
        const typeName = this.consumeType();
        const name = this.expect('ident').value;
        init = this.finishVarDecl(typeName, name);
      } else {
        const e = this.parseExpr();
        this.expect('punct', ';');
        init = { kind: 'expr', expr: e };
      }
      const test = this.match('punct', ';') ? null : (() => { const e = this.parseExpr(); this.expect('punct', ';'); return e; })();
      const update = this.peek().kind === 'punct' && this.peek().value === ')' ? null : this.parseExpr();
      this.expect('punct', ')');
      const body = this.parseStmt();
      return { kind: 'for', init, test, update, body };
    }
    if (this.match('ident', 'return')) {
      if (this.match('punct', ';')) return { kind: 'return', value: null };
      const value = this.parseExpr();
      this.expect('punct', ';');
      return { kind: 'return', value };
    }
    if (this.match('ident', 'break')) {
      this.expect('punct', ';');
      return { kind: 'break' };
    }
    if (this.match('ident', 'continue')) {
      this.expect('punct', ';');
      return { kind: 'continue' };
    }
    if (this.looksLikeType()) {
      const typeName = this.consumeType();
      const name = this.expect('ident').value;
      return this.finishVarDecl(typeName, name);
    }
    const expr = this.parseExpr();
    this.expect('punct', ';');
    return { kind: 'expr', expr };
  }

  private parseExpr(): Expr {
    return this.parseAssign();
  }

  private parseAssign(): Expr {
    const left = this.parseTernary();
    const t = this.peek();
    if (t.kind === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(t.value)) {
      const op = this.next().value;
      const value = this.parseAssign();
      return { kind: 'assign', op, target: left, value };
    }
    return left;
  }

  private parseTernary(): Expr {
    const test = this.parseBinary(0);
    if (this.match('op', '?')) {
      const consequent = this.parseAssign();
      this.expect('punct', ':');
      const alternate = this.parseAssign();
      return { kind: 'ternary', test, consequent, alternate };
    }
    return test;
  }

  private precedence(op: string): number {
    switch (op) {
      case '||': return 1;
      case '&&': return 2;
      case '|': return 3;
      case '^': return 4;
      case '&': return 5;
      case '==':
      case '!=': return 6;
      case '<':
      case '<=':
      case '>':
      case '>=': return 7;
      case '<<':
      case '>>': return 8;
      case '+':
      case '-': return 9;
      case '*':
      case '/':
      case '%': return 10;
      default: return -1;
    }
  }

  private parseBinary(minPrec: number): Expr {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (t.kind !== 'op') break;
      const prec = this.precedence(t.value);
      if (prec < minPrec) break;
      const op = this.next().value;
      const right = this.parseBinary(prec + 1);
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (t.kind === 'op' && (t.value === '++' || t.value === '--')) {
      return { kind: 'update', op: this.next().value as '++' | '--', prefix: true, arg: this.parseUnary() };
    }
    if (t.kind === 'op' && ['!', '-', '+', '~'].includes(t.value)) {
      return { kind: 'unary', op: this.next().value, arg: this.parseUnary() };
    }
    // Simple C-style cast like (float)x or (int)y
    if (t.kind === 'punct' && t.value === '(' && this.peek(1).kind === 'ident' && TYPE_KEYWORDS.has(this.peek(1).value)) {
      let k = 2;
      while (this.peek(k).kind === 'ident' && TYPE_KEYWORDS.has(this.peek(k).value)) k += 1;
      if (this.peek(k).kind === 'punct' && this.peek(k).value === ')') {
        this.pos += k + 1;
        return this.parseUnary();
      }
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('punct', '(')) {
        const args: Expr[] = [];
        if (!this.match('punct', ')')) {
          do {
            args.push(this.parseExpr());
          } while (this.match('punct', ','));
          this.expect('punct', ')');
        }
        expr = { kind: 'call', callee: expr, args };
      } else if (this.match('punct', '[')) {
        const index = this.parseExpr();
        this.expect('punct', ']');
        expr = { kind: 'index', target: expr, index };
      } else if (this.match('punct', '.')) {
        const prop = this.expect('ident').value;
        expr = { kind: 'member', object: expr, property: prop };
      } else if (this.peek().kind === 'op' && (this.peek().value === '++' || this.peek().value === '--')) {
        expr = { kind: 'update', op: this.next().value as '++' | '--', prefix: false, arg: expr };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.peek();
    if (t.kind === 'num') {
      this.next();
      const cleaned = t.value.replace(/[uUlLfF]+$/, '');
      return { kind: 'num', value: cleaned.startsWith('0x') || cleaned.startsWith('0X') ? parseInt(cleaned, 16) : Number(cleaned) };
    }
    if (t.kind === 'str') {
      this.next();
      return { kind: 'str', value: t.value };
    }
    if (t.kind === 'ident') {
      this.next();
      if (t.value === 'true') return { kind: 'bool', value: true };
      if (t.value === 'false') return { kind: 'bool', value: false };
      return { kind: 'ident', name: t.value };
    }
    if (this.match('punct', '(')) {
      const inner = this.parseExpr();
      this.expect('punct', ')');
      return inner;
    }
    throw new Error(`Expressão inesperada '${t.value || t.kind}' na linha ${t.line}.`);
  }
}

function isServoHandle(v: Val): v is ServoHandle {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v) && '__servo' in v);
}

function toNum(v: Val): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function toBool(v: Val): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  if (typeof v === 'string') return v.length > 0;
  return v !== null;
}

function toText(v: Val): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(4)));
  return '';
}

function defaultLedPinForBoard(boardType: McuBoardType): string {
  if (boardType === 'rpi_pico' || boardType === 'rpi_pico_w') return 'GP25';
  if (boardType === 'esp32_devkit' || boardType === 'esp32_s3') return 'G2';
  return 'D13';
}

function resolvePinId(boardType: McuBoardType, raw: Val): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toUpperCase();
    if (/^[ADG]P?\d+$/.test(trimmed)) return trimmed;
    const n = Number(trimmed);
    if (Number.isFinite(n)) return resolvePinId(boardType, n);
    return trimmed;
  }
  const n = Math.trunc(toNum(raw));
  if (boardType === 'rpi_pico' || boardType === 'rpi_pico_w') return `GP${n}`;
  if (boardType === 'esp32_devkit' || boardType === 'esp32_s3') return `G${n}`;
  if (n >= 14 && n <= 29 && boardType !== 'arduino_mega') return `A${n - 14}`;
  return `D${n}`;
}

/**
 * Cooperative offline Arduino (.ino) interpreter for Uno, Nano, Mega, Pico, and ESP32.
 * Runs entirely inside the Web Worker with zero compile server dependency.
 */
export class ArduinoInterpreterRunner implements McuRunner {
  readonly boardType: McuBoardType;
  readonly logicVoltage: number;
  readonly adcMax: number;

  private source: string;
  private pinStates = new Map<string, PinState>();
  private externalInputs: Record<string, { voltage: number; high: boolean }> = {};
  private hcsr04Sensors: Hcsr04SensorInput[] = [];
  private irSensors: IrSensorInput[] = [];
  private uartRxQueue: number[] = [];
  private uartTxCallback: ((txPin: string, byte: number) => void) | null = null;
  private serialBuffer = '';
  private serialLines: string[] = [];
  private diagnostics: string[] = [];
  private nowUs = 0;
  private wakeUs = 0;
  private ast: ProgramAst | null = null;
  private gen: Generator<YieldSignal, void, void> | null = null;
  private rootEnv: Env = {};

  constructor(source: string, boardType: McuBoardType = 'arduino_uno') {
    this.source = source;
    this.boardType = boardType;
    const is3v3 =
      boardType === 'rpi_pico' ||
      boardType === 'rpi_pico_w' ||
      boardType === 'esp32_devkit' ||
      boardType === 'esp32_s3';
    this.logicVoltage = is3v3 ? 3.3 : 5.0;
    this.adcMax = is3v3 ? 4095 : 1023;
    this.reset();
  }

  attachUartTxCallback(cb: (txPin: string, byte: number) => void): void {
    this.uartTxCallback = cb;
  }

  receiveUartByte(_rxPin: string, byte: number): void {
    if (this.uartRxQueue.length < 1024) this.uartRxQueue.push(byte & 0xff);
  }

  reset(): void {
    this.pinStates.clear();
    this.uartRxQueue = [];
    this.serialBuffer = '';
    this.serialLines = [];
    this.diagnostics = [];
    this.nowUs = 0;
    this.wakeUs = 0;
    this.rootEnv = {
      HIGH: 1,
      LOW: 0,
      INPUT: 0,
      OUTPUT: 1,
      INPUT_PULLUP: 2,
      LED_BUILTIN: defaultLedPinForBoard(this.boardType),
      PI: Math.PI,
      TWO_PI: Math.PI * 2,
    };
    for (let i = 0; i <= 15; i += 1) {
      this.rootEnv[`A${i}`] = `A${i}`;
    }

    try {
      const tokens = tokenize(this.source);
      this.ast = new Parser(tokens).parseProgram();
      this.gen = this.createMainGenerator(this.ast);
    } catch (err) {
      this.ast = null;
      this.gen = null;
      this.diagnostics.push(`[offline] ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private getOrCreatePin(pinId: string): PinState {
    let st = this.pinStates.get(pinId);
    if (!st) {
      st = {
        mode: 'INPUT',
        outputActive: false,
        high: false,
        voltage: 0,
        duty: 0,
        pulseWidthUs: 0,
        freqHz: 0,
        toneEndUs: null,
      };
      this.pinStates.set(pinId, st);
    }
    return st;
  }

  private emitSerialText(text: string): void {
    const txPin =
      this.boardType === 'rpi_pico' || this.boardType === 'rpi_pico_w'
        ? 'GP0'
        : this.boardType === 'esp32_devkit'
          ? 'G1'
          : this.boardType === 'esp32_s3'
            ? 'G43'
            : 'D1';
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      this.uartTxCallback?.(txPin, ch.charCodeAt(0) & 0xff);
      if (ch === '\n') {
        this.serialLines.push(this.serialBuffer);
        this.serialBuffer = '';
      } else if (ch !== '\r') {
        this.serialBuffer += ch;
      }
    }
  }

  private *createMainGenerator(ast: ProgramAst): Generator<YieldSignal, void, void> {
    for (const stmt of ast.globals) {
      yield* this.execStmt(stmt, this.rootEnv);
    }
    const setupFn = ast.functions.get('setup');
    if (setupFn) {
      yield* this.callFunction(setupFn, []);
    }
    const loopFn = ast.functions.get('loop');
    while (loopFn) {
      yield* this.callFunction(loopFn, []);
      // Yield briefly every loop iteration so cooperative scheduling stays responsive
      yield { wakeUs: this.nowUs + 2000 };
    }
  }

  private *callFunction(fn: FuncDecl, args: Val[]): Generator<YieldSignal, Val, void> {
    const localEnv: Env = Object.create(this.rootEnv) as Env;
    for (let i = 0; i < fn.params.length; i += 1) {
      localEnv[fn.params[i]] = args[i] ?? 0;
    }
    try {
      for (const stmt of fn.body) {
        yield* this.execStmt(stmt, localEnv);
      }
    } catch (sig) {
      if (sig instanceof ReturnSignal) return sig.value;
      throw sig;
    }
    return null;
  }

  private *execStmt(stmt: Stmt, env: Env): Generator<YieldSignal, void, void> {
    switch (stmt.kind) {
      case 'empty':
        return;
      case 'block': {
        const inner: Env = Object.create(env) as Env;
        for (const s of stmt.body) yield* this.execStmt(s, inner);
        return;
      }
      case 'var': {
        let val: Val = 0;
        if (stmt.typeName === 'Servo') {
          val = { __servo: true, pinId: null };
        } else if (stmt.init) {
          val = yield* this.evalExpr(stmt.init, env);
        } else if (stmt.typeName === 'String') {
          val = '';
        } else if (stmt.typeName === 'bool' || stmt.typeName === 'boolean') {
          val = false;
        }
        env[stmt.name] = val;
        return;
      }
      case 'expr':
        yield* this.evalExpr(stmt.expr, env);
        return;
      case 'if': {
        const cond = yield* this.evalExpr(stmt.test, env);
        if (toBool(cond)) {
          yield* this.execStmt(stmt.consequent, env);
        } else if (stmt.alternate) {
          yield* this.execStmt(stmt.alternate, env);
        }
        return;
      }
      case 'while': {
        let guard = 0;
        while (toBool(yield* this.evalExpr(stmt.test, env))) {
          try {
            yield* this.execStmt(stmt.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
          if (++guard % 64 === 0) yield { wakeUs: this.nowUs + 500 };
        }
        return;
      }
      case 'doWhile': {
        let guard = 0;
        do {
          try {
            yield* this.execStmt(stmt.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
          if (++guard % 64 === 0) yield { wakeUs: this.nowUs + 500 };
        } while (toBool(yield* this.evalExpr(stmt.test, env)));
        return;
      }
      case 'for': {
        const loopEnv: Env = Object.create(env) as Env;
        if (stmt.init) yield* this.execStmt(stmt.init, loopEnv);
        let guard = 0;
        while (!stmt.test || toBool(yield* this.evalExpr(stmt.test, loopEnv))) {
          try {
            yield* this.execStmt(stmt.body, loopEnv);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) {
              if (stmt.update) yield* this.evalExpr(stmt.update, loopEnv);
              continue;
            }
            throw sig;
          }
          if (stmt.update) yield* this.evalExpr(stmt.update, loopEnv);
          if (++guard % 64 === 0) yield { wakeUs: this.nowUs + 500 };
        }
        return;
      }
      case 'return': {
        const val = stmt.value ? yield* this.evalExpr(stmt.value, env) : null;
        throw new ReturnSignal(val);
      }
      case 'break':
        throw new BreakSignal();
      case 'continue':
        throw new ContinueSignal();
    }
  }

  private setVariable(env: Env, name: string, value: Val): void {
    let cur: Env | null = env;
    while (cur && cur !== Object.prototype) {
      if (Object.prototype.hasOwnProperty.call(cur, name)) {
        cur[name] = value;
        return;
      }
      cur = Object.getPrototypeOf(cur) as Env | null;
    }
    env[name] = value;
  }

  private *evalExpr(expr: Expr, env: Env): Generator<YieldSignal, Val, void> {
    switch (expr.kind) {
      case 'num':
        return expr.value;
      case 'str':
        return expr.value;
      case 'bool':
        return expr.value;
      case 'ident':
        return env[expr.name] ?? 0;
      case 'array': {
        const arr: Val[] = [];
        for (const el of expr.elements) arr.push(yield* this.evalExpr(el, env));
        return arr;
      }
      case 'index': {
        const target = yield* this.evalExpr(expr.target, env);
        const idx = Math.trunc(toNum(yield* this.evalExpr(expr.index, env)));
        if (Array.isArray(target)) return target[idx] ?? 0;
        return 0;
      }
      case 'unary': {
        const arg = yield* this.evalExpr(expr.arg, env);
        switch (expr.op) {
          case '!': return !toBool(arg);
          case '-': return -toNum(arg);
          case '+': return +toNum(arg);
          case '~': return ~Math.trunc(toNum(arg));
          default: return 0;
        }
      }
      case 'update': {
        const cur = toNum(yield* this.evalExpr(expr.arg, env));
        const next = expr.op === '++' ? cur + 1 : cur - 1;
        if (expr.arg.kind === 'ident') {
          this.setVariable(env, expr.arg.name, next);
        } else if (expr.arg.kind === 'index') {
          const target = yield* this.evalExpr(expr.arg.target, env);
          const idx = Math.trunc(toNum(yield* this.evalExpr(expr.arg.index, env)));
          if (Array.isArray(target)) target[idx] = next;
        }
        return expr.prefix ? next : cur;
      }
      case 'binary': {
        if (expr.op === '&&') {
          const l = yield* this.evalExpr(expr.left, env);
          return toBool(l) ? toBool(yield* this.evalExpr(expr.right, env)) : false;
        }
        if (expr.op === '||') {
          const l = yield* this.evalExpr(expr.left, env);
          return toBool(l) ? true : toBool(yield* this.evalExpr(expr.right, env));
        }
        const l = yield* this.evalExpr(expr.left, env);
        const r = yield* this.evalExpr(expr.right, env);
        switch (expr.op) {
          case '+':
            return typeof l === 'string' || typeof r === 'string' ? toText(l) + toText(r) : toNum(l) + toNum(r);
          case '-': return toNum(l) - toNum(r);
          case '*': return toNum(l) * toNum(r);
          case '/': {
            const d = toNum(r);
            return d === 0 ? 0 : toNum(l) / d;
          }
          case '%': {
            const d = toNum(r);
            return d === 0 ? 0 : toNum(l) % d;
          }
          case '==': return l === r || (typeof l !== 'string' && typeof r !== 'string' && toNum(l) === toNum(r));
          case '!=': return !(l === r || (typeof l !== 'string' && typeof r !== 'string' && toNum(l) === toNum(r)));
          case '<': return toNum(l) < toNum(r);
          case '<=': return toNum(l) <= toNum(r);
          case '>': return toNum(l) > toNum(r);
          case '>=': return toNum(l) >= toNum(r);
          case '&': return Math.trunc(toNum(l)) & Math.trunc(toNum(r));
          case '|': return Math.trunc(toNum(l)) | Math.trunc(toNum(r));
          case '^': return Math.trunc(toNum(l)) ^ Math.trunc(toNum(r));
          case '<<': return Math.trunc(toNum(l)) << Math.trunc(toNum(r));
          case '>>': return Math.trunc(toNum(l)) >> Math.trunc(toNum(r));
          default: return 0;
        }
      }
      case 'ternary': {
        const cond = yield* this.evalExpr(expr.test, env);
        return toBool(cond) ? yield* this.evalExpr(expr.consequent, env) : yield* this.evalExpr(expr.alternate, env);
      }
      case 'assign': {
        const rhs = yield* this.evalExpr(expr.value, env);
        const compute = (cur: Val): Val => {
          if (expr.op === '=') return rhs;
          if (expr.op === '+=') return typeof cur === 'string' || typeof rhs === 'string' ? toText(cur) + toText(rhs) : toNum(cur) + toNum(rhs);
          if (expr.op === '-=') return toNum(cur) - toNum(rhs);
          if (expr.op === '*=') return toNum(cur) * toNum(rhs);
          if (expr.op === '/=') return toNum(rhs) === 0 ? 0 : toNum(cur) / toNum(rhs);
          if (expr.op === '%=') return toNum(rhs) === 0 ? 0 : toNum(cur) % toNum(rhs);
          return rhs;
        };
        if (expr.target.kind === 'ident') {
          const next = compute(env[expr.target.name] ?? 0);
          this.setVariable(env, expr.target.name, next);
          return next;
        }
        if (expr.target.kind === 'index') {
          const target = yield* this.evalExpr(expr.target.target, env);
          const idx = Math.trunc(toNum(yield* this.evalExpr(expr.target.index, env)));
          if (Array.isArray(target)) {
            const next = compute(target[idx] ?? 0);
            target[idx] = next;
            return next;
          }
        }
        return rhs;
      }
      case 'member':
        return null;
      case 'call': {
        const args: Val[] = [];
        for (const a of expr.args) args.push(yield* this.evalExpr(a, env));
        return yield* this.evalCall(expr.callee, args, env);
      }
    }
  }

  private *evalCall(callee: Expr, args: Val[], env: Env): Generator<YieldSignal, Val, void> {
    if (callee.kind === 'member') {
      if (callee.object.kind === 'ident' && callee.object.name === 'Serial') {
        switch (callee.property) {
          case 'begin':
            return null;
          case 'print':
            this.emitSerialText(toText(args[0] ?? ''));
            return null;
          case 'println':
            this.emitSerialText(`${args.length > 0 ? toText(args[0]) : ''}\n`);
            return null;
          case 'available':
            return this.uartRxQueue.length;
          case 'read':
            return this.uartRxQueue.shift() ?? -1;
          default:
            return null;
        }
      }
      const obj = yield* this.evalExpr(callee.object, env);
      if (isServoHandle(obj)) {
        if (callee.property === 'attach') {
          obj.pinId = resolvePinId(this.boardType, args[0] ?? 9);
          const st = this.getOrCreatePin(obj.pinId);
          st.mode = 'OUTPUT';
          st.outputActive = true;
          return 1;
        }
        if (callee.property === 'write' && obj.pinId) {
          const deg = Math.max(0, Math.min(180, toNum(args[0] ?? 90)));
          const st = this.getOrCreatePin(obj.pinId);
          st.outputActive = true;
          st.pulseWidthUs = 544 + (deg / 180) * (2400 - 544);
          st.freqHz = 50;
          st.duty = st.pulseWidthUs / 20_000;
          st.high = st.duty >= 0.5;
          st.voltage = st.duty * this.logicVoltage;
          return null;
        }
        if (callee.property === 'writeMicroseconds' && obj.pinId) {
          const us = Math.max(500, Math.min(2500, toNum(args[0] ?? 1500)));
          const st = this.getOrCreatePin(obj.pinId);
          st.outputActive = true;
          st.pulseWidthUs = us;
          st.freqHz = 50;
          st.duty = us / 20_000;
          st.high = st.duty >= 0.5;
          st.voltage = st.duty * this.logicVoltage;
          return null;
        }
      }
      return null;
    }

    if (callee.kind !== 'ident') return null;
    const name = callee.name;

    switch (name) {
      case 'pinMode': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const modeVal = Math.trunc(toNum(args[1] ?? 0));
        const st = this.getOrCreatePin(pinId);
        st.mode = modeVal === 1 ? 'OUTPUT' : modeVal === 2 ? 'INPUT_PULLUP' : 'INPUT';
        st.outputActive = st.mode === 'OUTPUT';
        return null;
      }
      case 'digitalWrite': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const high = toBool(args[1] ?? 0);
        const st = this.getOrCreatePin(pinId);
        st.outputActive = true;
        st.high = high;
        st.duty = high ? 1 : 0;
        st.voltage = high ? this.logicVoltage : 0;
        st.pulseWidthUs = 0;
        st.freqHz = 0;
        return null;
      }
      case 'digitalRead': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const ir = this.irSensors.find((s) => s.outPin === pinId);
        if (ir) return ir.detectedBlack ? 1 : 0;
        const ext = this.externalInputs[pinId];
        if (ext) return ext.high ? 1 : 0;
        const st = this.pinStates.get(pinId);
        if (st?.mode === 'INPUT_PULLUP') return 1;
        return st?.high ? 1 : 0;
      }
      case 'analogRead': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const ext = this.externalInputs[pinId];
        const v = ext ? ext.voltage : 0;
        return Math.round(Math.max(0, Math.min(1, v / this.logicVoltage)) * this.adcMax);
      }
      case 'analogWrite': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const duty = Math.max(0, Math.min(1, toNum(args[1] ?? 0) / 255));
        const st = this.getOrCreatePin(pinId);
        st.outputActive = true;
        st.duty = duty;
        st.high = duty >= 0.5;
        st.voltage = duty * this.logicVoltage;
        st.freqHz = duty > 0 && duty < 1 ? 490 : 0;
        st.pulseWidthUs = st.freqHz > 0 ? (duty * 1_000_000) / st.freqHz : 0;
        return null;
      }
      case 'delay': {
        const ms = Math.max(0, toNum(args[0] ?? 0));
        yield { wakeUs: this.nowUs + ms * 1000 };
        return null;
      }
      case 'delayMicroseconds': {
        const us = Math.max(0, toNum(args[0] ?? 0));
        if (us >= 50) yield { wakeUs: this.nowUs + us };
        return null;
      }
      case 'millis':
        return Math.floor(this.nowUs / 1000);
      case 'micros':
        return Math.floor(this.nowUs);
      case 'map': {
        const x = toNum(args[0]);
        const inMin = toNum(args[1]);
        const inMax = toNum(args[2]);
        const outMin = toNum(args[3]);
        const outMax = toNum(args[4]);
        if (inMax === inMin) return outMin;
        return ((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
      }
      case 'constrain':
        return Math.max(toNum(args[1]), Math.min(toNum(args[2]), toNum(args[0])));
      case 'min':
        return Math.min(toNum(args[0]), toNum(args[1]));
      case 'max':
        return Math.max(toNum(args[0]), toNum(args[1]));
      case 'abs':
        return Math.abs(toNum(args[0]));
      case 'tone': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const freq = Math.max(0, toNum(args[1] ?? 0));
        const durMs = args.length >= 3 ? Math.max(0, toNum(args[2])) : null;
        const st = this.getOrCreatePin(pinId);
        st.outputActive = true;
        st.freqHz = freq;
        st.duty = freq > 0 ? 0.5 : 0;
        st.high = freq > 0;
        st.voltage = freq > 0 ? this.logicVoltage * 0.5 : 0;
        st.toneEndUs = durMs !== null ? this.nowUs + durMs * 1000 : null;
        return null;
      }
      case 'noTone': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const st = this.getOrCreatePin(pinId);
        st.freqHz = 0;
        st.duty = 0;
        st.high = false;
        st.voltage = 0;
        st.toneEndUs = null;
        return null;
      }
      case 'pulseIn': {
        const pinId = resolvePinId(this.boardType, args[0] ?? 0);
        const sonar = this.hcsr04Sensors.find((s) => s.echoPin === pinId);
        if (sonar && sonar.distanceM !== null && Number.isFinite(sonar.distanceM)) {
          // 58.2 µs per cm round-trip speed of sound
          return Math.round(Math.max(0, sonar.distanceM * 100) * 58.2);
        }
        return 0;
      }
      case 'String':
        return toText(args[0] ?? '');
      case 'int':
        return Math.trunc(toNum(args[0] ?? 0));
      case 'float':
        return toNum(args[0] ?? 0);
      default: {
        const userFn = this.ast?.functions.get(name);
        if (userFn) {
          return yield* this.callFunction(userFn, args);
        }
        return null;
      }
    }
  }

  step(
    durationUs: number,
    externalInputs: Record<string, { voltage: number; high: boolean }>,
    hcsr04Sensors: Hcsr04SensorInput[],
    irSensors: IrSensorInput[],
  ): McuStepResult {
    this.externalInputs = externalInputs;
    this.hcsr04Sensors = hcsr04Sensors;
    this.irSensors = irSensors;

    const endUs = this.nowUs + Math.max(100, durationUs);
    let steps = 0;
    const MAX_STEPS_PER_TICK = 400;

    while (this.gen && this.nowUs <= endUs && steps < MAX_STEPS_PER_TICK) {
      if (this.wakeUs > endUs) {
        this.nowUs = endUs;
        break;
      }
      if (this.wakeUs > this.nowUs) {
        this.nowUs = this.wakeUs;
      }
      steps += 1;
      try {
        const res = this.gen.next();
        if (res.done) {
          this.gen = null;
          break;
        }
        if (res.value && typeof res.value.wakeUs === 'number') {
          this.wakeUs = Math.max(this.nowUs, res.value.wakeUs);
        }
      } catch (err) {
        this.gen = null;
        this.diagnostics.push(`[offline] ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
    }
    this.nowUs = endUs;

    const pins: Record<string, McuPinDrive> = {};
    for (const [pinId, st] of this.pinStates.entries()) {
      if (st.toneEndUs !== null && this.nowUs >= st.toneEndUs) {
        st.freqHz = 0;
        st.duty = 0;
        st.high = false;
        st.voltage = 0;
        st.toneEndUs = null;
      }
      pins[pinId] = {
        outputActive: st.outputActive,
        high: st.high,
        voltage: st.voltage,
        duty: st.duty,
        pulseWidthUs: st.pulseWidthUs,
        freqHz: st.freqHz,
      };
    }

    const serialLines = this.serialLines;
    const diagnostics = this.diagnostics;
    this.serialLines = [];
    this.diagnostics = [];

    return { pins, serialLines, diagnostics };
  }
}
