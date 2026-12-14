import type { McuBoardType } from '../mcu/types';

export type CompareOp = '==' | '!=' | '>' | '<' | '>=' | '<=';

export type BlockNode =
  | { id: string; type: 'pin_mode'; pin: string; mode: 'OUTPUT' | 'INPUT' | 'INPUT_PULLUP' }
  | { id: string; type: 'digital_write'; pin: string; level: 'HIGH' | 'LOW' }
  | { id: string; type: 'digital_read'; varName: string; pin: string }
  | { id: string; type: 'analog_read'; varName: string; pin: string }
  | { id: string; type: 'analog_write'; pin: string; value: string }
  | { id: string; type: 'delay'; ms: number }
  | { id: string; type: 'serial_begin'; baud: number }
  | { id: string; type: 'serial_println'; expr: string; isString: boolean }
  | {
      id: string;
      type: 'if_else';
      left: string;
      op: CompareOp;
      right: string;
      thenBlocks: BlockNode[];
      elseBlocks: BlockNode[];
    }
  | { id: string; type: 'repeat'; count: number; body: BlockNode[] };

export interface BlockProgram {
  setup: BlockNode[];
  loop: BlockNode[];
}

export type BlockTemplateId = 'blink' | 'button_led' | 'sensor_serial';

const CPP_KEYWORDS = new Set([
  'alignas', 'alignof', 'and', 'asm', 'auto', 'bool', 'break', 'byte', 'case', 'catch',
  'char', 'class', 'const', 'constexpr', 'continue', 'default', 'delete', 'do', 'double',
  'else', 'enum', 'explicit', 'export', 'extern', 'false', 'float', 'for', 'friend', 'goto',
  'if', 'inline', 'int', 'long', 'loop', 'mutable', 'namespace', 'new', 'noexcept', 'not',
  'nullptr', 'operator', 'or', 'private', 'protected', 'public', 'register', 'return',
  'setup', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'template', 'this',
  'throw', 'true', 'try', 'typedef', 'typeid', 'typename', 'union', 'unsigned', 'using',
  'virtual', 'void', 'volatile', 'while', 'word',
  'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'Serial', 'delay',
]);

const ALLOWED_OPERAND_CONSTANTS = new Set(['HIGH', 'LOW', 'true', 'false', 'LED_BUILTIN']);
const ALLOWED_COMPARE_OPS = new Set<CompareOp>(['==', '!=', '>', '<', '>=', '<=']);
const LOOP_VARS = ['i', 'j', 'k', 'm', 'n'];

function isEsp32Board(board: McuBoardType): boolean {
  return board === 'esp32_devkit' || board === 'esp32_s3';
}

function isPicoBoard(board: McuBoardType): boolean {
  return board === 'rpi_pico' || board === 'rpi_pico_w';
}

function defaultPinNumber(board: McuBoardType): string {
  if (isEsp32Board(board)) return '2';
  if (isPicoBoard(board)) return '25';
  return '13';
}

export function normalizePinForIno(pin: string, board: McuBoardType): string {
  const fallback = defaultPinNumber(board);
  const firstToken = pin.trim().split(/[\s;,()]+/)[0] ?? '';
  const cleaned = firstToken.replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned) return fallback;

  if (isEsp32Board(board)) {
    const m = cleaned.match(/^(?:GPIO|GP|G|D)(\d+)$/i);
    if (m) return m[1];
  } else if (isPicoBoard(board)) {
    const m = cleaned.match(/^(?:GP|GPIO|D)(\d+)$/i);
    if (m) return m[1];
    const a = cleaned.match(/^[aA](\d+)$/);
    if (a) return `A${a[1]}`;
  } else {
    const d = cleaned.match(/^[dD](\d+)$/);
    if (d) return d[1];
    const a = cleaned.match(/^[aA](\d+)$/);
    if (a) return `A${a[1]}`;
  }

  if (/^\d+$/.test(cleaned)) return cleaned;
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(cleaned)) return cleaned;
  return fallback;
}

export function sanitizeIdentifier(raw: string, fallback = 'valor'): string {
  const safeFallback =
    /^[A-Za-z_][A-Za-z0-9_]*$/.test(fallback) && !CPP_KEYWORDS.has(fallback) ? fallback : 'valor';
  let cleaned = raw
    .trim()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned || /^_+$/.test(cleaned)) return safeFallback;
  if (/^\d/.test(cleaned)) cleaned = `_${cleaned}`;
  if (CPP_KEYWORDS.has(cleaned)) cleaned = `${cleaned}_var`;
  return cleaned;
}

export function escapeCppString(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

export function getBoardPinOptions(board: McuBoardType): {
  digital: string[];
  analog: string[];
  pwm: string[];
} {
  if (board === 'esp32_devkit') {
    return {
      digital: [
        'G2', 'G4', 'G5', 'G12', 'G13', 'G14', 'G15', 'G16', 'G17', 'G18',
        'G19', 'G21', 'G22', 'G23', 'G25', 'G26', 'G27', 'G32', 'G33', 'G34', 'G35',
      ],
      analog: ['G32', 'G33', 'G34', 'G35'],
      pwm: [
        'G2', 'G4', 'G5', 'G12', 'G13', 'G14', 'G15', 'G16', 'G17', 'G18',
        'G19', 'G21', 'G22', 'G23', 'G25', 'G26', 'G27', 'G32', 'G33',
      ],
    };
  }

  if (board === 'esp32_s3') {
    return {
      digital: [
        'G1', 'G2', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G11', 'G12',
        'G13', 'G14', 'G15', 'G16', 'G17', 'G18', 'G21', 'G35', 'G36', 'G37', 'G38', 'G39', 'G48',
      ],
      analog: ['G1', 'G2', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10'],
      pwm: [
        'G1', 'G2', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G11', 'G12',
        'G13', 'G14', 'G15', 'G16', 'G17', 'G18', 'G21', 'G48',
      ],
    };
  }

  if (isPicoBoard(board)) {
    const gp = Array.from({ length: 29 }, (_, i) => `GP${i}`);
    return {
      digital: gp,
      analog: ['A0', 'A1', 'A2', 'GP26', 'GP27', 'GP28'],
      pwm: gp,
    };
  }

  if (board === 'arduino_mega') {
    return {
      digital: Array.from({ length: 54 }, (_, i) => `D${i}`),
      analog: Array.from({ length: 16 }, (_, i) => `A${i}`),
      pwm: [
        'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13',
        'D44', 'D45', 'D46',
      ],
    };
  }

  if (board === 'arduino_nano') {
    return {
      digital: Array.from({ length: 14 }, (_, i) => `D${i}`),
      analog: Array.from({ length: 8 }, (_, i) => `A${i}`),
      pwm: ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'],
    };
  }

  // arduino_uno (and fallback)
  return {
    digital: Array.from({ length: 14 }, (_, i) => `D${i}`),
    analog: Array.from({ length: 6 }, (_, i) => `A${i}`),
    pwm: ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'],
  };
}

function getBoardStarterPins(board: McuBoardType): { led: string; button: string; analog: string } {
  if (board === 'esp32_devkit') return { led: 'G2', button: 'G4', analog: 'G34' };
  if (board === 'esp32_s3') return { led: 'G2', button: 'G4', analog: 'G1' };
  if (isPicoBoard(board)) return { led: 'GP25', button: 'GP15', analog: 'A0' };
  return { led: 'D13', button: 'D2', analog: 'A0' };
}

export function createBlockTemplate(template: BlockTemplateId, board: McuBoardType): BlockProgram {
  const pins = getBoardStarterPins(board);

  if (template === 'button_led') {
    return {
      setup: [
        { id: 's1', type: 'pin_mode', pin: pins.led, mode: 'OUTPUT' },
        { id: 's2', type: 'pin_mode', pin: pins.button, mode: 'INPUT_PULLUP' },
      ],
      loop: [
        { id: 'l1', type: 'digital_read', varName: 'botao', pin: pins.button },
        {
          id: 'l2',
          type: 'if_else',
          left: 'botao',
          op: '==',
          right: 'LOW',
          thenBlocks: [{ id: 't1', type: 'digital_write', pin: pins.led, level: 'HIGH' }],
          elseBlocks: [{ id: 'e1', type: 'digital_write', pin: pins.led, level: 'LOW' }],
        },
        { id: 'l3', type: 'delay', ms: 50 },
      ],
    };
  }

  if (template === 'sensor_serial') {
    return {
      setup: [
        { id: 's1', type: 'serial_begin', baud: 9600 },
        { id: 's2', type: 'pin_mode', pin: pins.led, mode: 'OUTPUT' },
      ],
      loop: [
        { id: 'l1', type: 'analog_read', varName: 'leitura', pin: pins.analog },
        { id: 'l2', type: 'serial_println', expr: 'leitura', isString: false },
        {
          id: 'l3',
          type: 'if_else',
          left: 'leitura',
          op: '>',
          right: '512',
          thenBlocks: [{ id: 't1', type: 'digital_write', pin: pins.led, level: 'HIGH' }],
          elseBlocks: [{ id: 'e1', type: 'digital_write', pin: pins.led, level: 'LOW' }],
        },
        { id: 'l4', type: 'delay', ms: 200 },
      ],
    };
  }

  return {
    setup: [
      { id: 's1', type: 'serial_begin', baud: 9600 },
      { id: 's2', type: 'pin_mode', pin: pins.led, mode: 'OUTPUT' },
    ],
    loop: [
      { id: 'l1', type: 'digital_write', pin: pins.led, level: 'HIGH' },
      { id: 'l2', type: 'serial_println', expr: 'LED ON', isString: true },
      { id: 'l3', type: 'delay', ms: 500 },
      { id: 'l4', type: 'digital_write', pin: pins.led, level: 'LOW' },
      { id: 'l5', type: 'delay', ms: 500 },
    ],
  };
}

export function createDefaultBlockProgram(board: McuBoardType): BlockProgram {
  return createBlockTemplate('blink', board);
}

function hasBlockType(blocks: BlockNode[], target: BlockNode['type']): boolean {
  for (const b of blocks) {
    if (b.type === target) return true;
    if (b.type === 'if_else') {
      if (hasBlockType(b.thenBlocks, target) || hasBlockType(b.elseBlocks, target)) return true;
    } else if (b.type === 'repeat') {
      if (hasBlockType(b.body, target)) return true;
    }
  }
  return false;
}

function sanitizeOperand(raw: string, fallback = '0'): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return trimmed;
  if (ALLOWED_OPERAND_CONSTANTS.has(trimmed)) return trimmed;
  const firstToken = trimmed.split(/[\s;(),{}]+/)[0] ?? '';
  if (!firstToken) return fallback;
  if (/^-?\d+(?:\.\d+)?$/.test(firstToken)) return firstToken;
  if (ALLOWED_OPERAND_CONSTANTS.has(firstToken)) return firstToken;
  const cleaned = firstToken.replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned || /^_+$/.test(cleaned)) return fallback;
  return sanitizeIdentifier(cleaned, fallback);
}

function sanitizeAnalogValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '0';
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    const clamped = Math.max(0, Math.min(255, Math.round(Number(trimmed))));
    return String(clamped);
  }
  const firstToken = trimmed.split(/[\s;(),{}]+/)[0] ?? '';
  const cleaned = firstToken.replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned || /^_+$/.test(cleaned)) return '0';
  return sanitizeIdentifier(cleaned, 'valor');
}

function clampInt(raw: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

function emitBlocks(
  blocks: BlockNode[],
  board: McuBoardType,
  indentLevel: number,
  repeatDepth: number,
): string[] {
  const pad = '  '.repeat(indentLevel);
  const lines: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'pin_mode': {
        const pin = normalizePinForIno(block.pin, board);
        const mode =
          block.mode === 'INPUT' || block.mode === 'INPUT_PULLUP' ? block.mode : 'OUTPUT';
        lines.push(`${pad}pinMode(${pin}, ${mode});`);
        break;
      }
      case 'digital_write': {
        const pin = normalizePinForIno(block.pin, board);
        const level = block.level === 'LOW' ? 'LOW' : 'HIGH';
        lines.push(`${pad}digitalWrite(${pin}, ${level});`);
        break;
      }
      case 'digital_read': {
        const pin = normalizePinForIno(block.pin, board);
        const varName = sanitizeIdentifier(block.varName, 'valor');
        lines.push(`${pad}int ${varName} = digitalRead(${pin});`);
        break;
      }
      case 'analog_read': {
        const pin = normalizePinForIno(block.pin, board);
        const varName = sanitizeIdentifier(block.varName, 'leitura');
        lines.push(`${pad}int ${varName} = analogRead(${pin});`);
        break;
      }
      case 'analog_write': {
        const pin = normalizePinForIno(block.pin, board);
        const val = sanitizeAnalogValue(block.value);
        lines.push(`${pad}analogWrite(${pin}, ${val});`);
        break;
      }
      case 'delay': {
        const ms = clampInt(block.ms, 0, 600000, 0);
        lines.push(`${pad}delay(${ms});`);
        break;
      }
      case 'serial_begin': {
        const baud = clampInt(block.baud, 300, 2000000, 9600);
        lines.push(`${pad}Serial.begin(${baud});`);
        break;
      }
      case 'serial_println': {
        if (block.isString) {
          lines.push(`${pad}Serial.println("${escapeCppString(block.expr)}");`);
        } else {
          lines.push(`${pad}Serial.println(${sanitizeOperand(block.expr, '0')});`);
        }
        break;
      }
      case 'if_else': {
        const left = sanitizeOperand(block.left, 'valor');
        const op: CompareOp = ALLOWED_COMPARE_OPS.has(block.op) ? block.op : '==';
        const right = sanitizeOperand(block.right, '0');
        lines.push(`${pad}if (${left} ${op} ${right}) {`);
        lines.push(...emitBlocks(block.thenBlocks, board, indentLevel + 1, repeatDepth));
        if (block.elseBlocks.length > 0) {
          lines.push(`${pad}} else {`);
          lines.push(...emitBlocks(block.elseBlocks, board, indentLevel + 1, repeatDepth));
        }
        lines.push(`${pad}}`);
        break;
      }
      case 'repeat': {
        const count = clampInt(block.count, 0, 10000, 0);
        const loopVar = LOOP_VARS[repeatDepth] ?? `i_${repeatDepth}`;
        lines.push(`${pad}for (int ${loopVar} = 0; ${loopVar} < ${count}; ${loopVar}++) {`);
        lines.push(...emitBlocks(block.body, board, indentLevel + 1, repeatDepth + 1));
        lines.push(`${pad}}`);
        break;
      }
    }
  }

  return lines;
}

export function generateInoFromBlocks(program: BlockProgram, board: McuBoardType): string {
  const needsSerial =
    hasBlockType(program.setup, 'serial_println') || hasBlockType(program.loop, 'serial_println');
  const hasSerialBegin = hasBlockType(program.setup, 'serial_begin');

  const setupLines = emitBlocks(program.setup, board, 1, 0);
  if (needsSerial && !hasSerialBegin) {
    setupLines.unshift('  Serial.begin(9600);');
  }
  const loopLines = emitBlocks(program.loop, board, 1, 0);

  return [
    '// Gerado pelo Modo Blocos (DycTh)',
    'void setup() {',
    ...setupLines,
    '}',
    '',
    'void loop() {',
    ...loopLines,
    '}',
    '',
  ].join('\n');
}
