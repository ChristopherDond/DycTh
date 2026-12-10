export const RPI_GPIO_NUMS = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
];

export type PyValue = unknown;

export interface PyFunc {
  __pyFunc: true;
  name: string;
  params: string[];
  body: Stmt[];
  closure: Env;
}

export type Env = Record<string, PyValue>;

export type TokKind = 'num' | 'str' | 'fstr' | 'id' | 'op' | 'eof';

export interface Tok {
  kind: TokKind;
  val: string;
}

export type Expr =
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

export type Stmt =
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

export interface CodeLine {
  indent: number;
  text: string;
}

export interface PinOutState {
  outputActive: boolean;
  duty: number;
  freqHz: number;
  pulseWidthUs: number;
}

export interface YieldSignal {
  sleepUs?: number;
  step?: boolean;
}

export class ReturnSignal {
  constructor(public value: PyValue) {}
}

export class BreakSignal {}
export class ContinueSignal {}
