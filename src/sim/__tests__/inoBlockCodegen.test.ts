import { describe, expect, it } from 'vitest';
import {
  type BlockProgram,
  createBlockTemplate,
  createDefaultBlockProgram,
  escapeCppString,
  generateInoFromBlocks,
  getBoardPinOptions,
  normalizePinForIno,
  sanitizeIdentifier,
} from '../blocks/inoBlockCodegen';

describe('inoBlockCodegen', () => {
  describe('normalizePinForIno', () => {
    it('normalizes Arduino Uno/Nano/Mega digital, analog, and numeric pins', () => {
      expect(normalizePinForIno('D13', 'arduino_uno')).toBe('13');
      expect(normalizePinForIno('d2', 'arduino_nano')).toBe('2');
      expect(normalizePinForIno('A0', 'arduino_uno')).toBe('A0');
      expect(normalizePinForIno('a5', 'arduino_mega')).toBe('A5');
      expect(normalizePinForIno('13', 'arduino_uno')).toBe('13');
    });

    it('normalizes ESP32 pins and falls back to 2 on invalid input', () => {
      expect(normalizePinForIno('G2', 'esp32_devkit')).toBe('2');
      expect(normalizePinForIno('GPIO2', 'esp32_devkit')).toBe('2');
      expect(normalizePinForIno('D2', 'esp32_devkit')).toBe('2');
      expect(normalizePinForIno('G34', 'esp32_devkit')).toBe('34');
      expect(normalizePinForIno('g48', 'esp32_s3')).toBe('48');
      expect(normalizePinForIno('', 'esp32_devkit')).toBe('2');
      expect(normalizePinForIno('!!!', 'esp32_s3')).toBe('2');
    });

    it('normalizes RP2040 Pico pins', () => {
      expect(normalizePinForIno('GP25', 'rpi_pico')).toBe('25');
      expect(normalizePinForIno('gp15', 'rpi_pico_w')).toBe('15');
      expect(normalizePinForIno('A0', 'rpi_pico')).toBe('A0');
      expect(normalizePinForIno('', 'rpi_pico')).toBe('25');
    });

    it('strips unsafe characters so only valid C++ pin tokens are emitted', () => {
      const unoPin = normalizePinForIno('D13; digitalWrite(1,1)', 'arduino_uno');
      expect(unoPin).toMatch(/^[A-Za-z0-9_]+$/);
      expect(unoPin).not.toContain(';');

      const espPin = normalizePinForIno('  G2!@#  ', 'esp32_devkit');
      expect(espPin).toBe('2');

      const brokenNumeric = normalizePinForIno('13evil!', 'arduino_uno');
      expect(brokenNumeric).toBe('13');
    });
  });

  describe('sanitizeIdentifier', () => {
    it('preserves valid C++ identifiers and fixes invalid ones', () => {
      expect(sanitizeIdentifier('leitura')).toBe('leitura');
      expect(sanitizeIdentifier('sensor_1')).toBe('sensor_1');
      expect(sanitizeIdentifier('meu sensor')).toBe('meu_sensor');
      expect(sanitizeIdentifier('123abc')).toBe('_123abc');
      expect(sanitizeIdentifier('   ', 'valor')).toBe('valor');
      expect(sanitizeIdentifier('!!!', 'dado')).toBe('dado');
    });

    it('avoids C++ reserved keywords', () => {
      for (const kw of ['int', 'for', 'if', 'void', 'return', 'else', 'while', 'class']) {
        const sanitized = sanitizeIdentifier(kw);
        expect(sanitized).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
        expect(sanitized).not.toBe(kw);
      }
    });
  });

  describe('escapeCppString', () => {
    it('escapes backslashes, quotes, newlines, carriage returns, and tabs', () => {
      expect(escapeCppString('a\\b"c\nd\re\tf')).toBe('a\\\\b\\"c\\nd\\re\\tf');
    });
  });

  describe('getBoardPinOptions', () => {
    it('returns non-empty digital, analog, and pwm options for each board', () => {
      for (const board of [
        'arduino_uno',
        'arduino_nano',
        'arduino_mega',
        'esp32_devkit',
        'esp32_s3',
        'rpi_pico',
        'rpi_pico_w',
      ] as const) {
        const opts = getBoardPinOptions(board);
        expect(opts.digital.length).toBeGreaterThan(0);
        expect(opts.analog.length).toBeGreaterThan(0);
        expect(opts.pwm.length).toBeGreaterThan(0);
      }
      expect(getBoardPinOptions('arduino_uno').digital).toContain('D13');
      expect(getBoardPinOptions('esp32_devkit').digital).toContain('G2');
      expect(getBoardPinOptions('rpi_pico').digital).toContain('GP25');
    });
  });

  describe('createDefaultBlockProgram & templates', () => {
    it('creates board-appropriate Blink + Serial starter programs', () => {
      const unoIno = generateInoFromBlocks(createDefaultBlockProgram('arduino_uno'), 'arduino_uno');
      expect(unoIno).toContain('void setup() {');
      expect(unoIno).toContain('pinMode(13, OUTPUT);');
      expect(unoIno).toContain('Serial.begin(9600);');
      expect(unoIno).toContain('void loop() {');
      expect(unoIno).toContain('digitalWrite(13, HIGH);');
      expect(unoIno).toContain('digitalWrite(13, LOW);');
      expect(unoIno).toContain('delay(500);');

      const espIno = generateInoFromBlocks(createDefaultBlockProgram('esp32_devkit'), 'esp32_devkit');
      expect(espIno).toContain('pinMode(2, OUTPUT);');
      expect(espIno).toContain('digitalWrite(2, HIGH);');

      const picoIno = generateInoFromBlocks(createDefaultBlockProgram('rpi_pico'), 'rpi_pico');
      expect(picoIno).toContain('pinMode(25, OUTPUT);');
      expect(picoIno).toContain('digitalWrite(25, HIGH);');
    });

    it('builds valid button_led and sensor_serial starter templates', () => {
      const btnIno = generateInoFromBlocks(createBlockTemplate('button_led', 'arduino_uno'), 'arduino_uno');
      expect(btnIno).toContain('INPUT_PULLUP');
      expect(btnIno).toContain('digitalRead(');
      expect(btnIno).toContain('if (');
      expect(btnIno).toContain('} else {');

      const sensorIno = generateInoFromBlocks(createBlockTemplate('sensor_serial', 'esp32_devkit'), 'esp32_devkit');
      expect(sensorIno).toContain('analogRead(');
      expect(sensorIno).toContain('Serial.println(');
      expect(sensorIno).toContain('Serial.begin(9600);');
    });
  });

  describe('generateInoFromBlocks', () => {
    it('generates digitalRead, analogRead, and analogWrite with clamping and identifier sanitization', () => {
      const program: BlockProgram = {
        setup: [{ id: 's1', type: 'pin_mode', pin: 'D9', mode: 'OUTPUT' }],
        loop: [
          { id: 'l1', type: 'digital_read', varName: 'int', pin: 'D2' },
          { id: 'l2', type: 'analog_read', varName: 'sensor luz', pin: 'A0' },
          { id: 'l3', type: 'analog_write', pin: 'D9', value: '500' },
          { id: 'l4', type: 'analog_write', pin: 'D9', value: '-20' },
          { id: 'l5', type: 'analog_write', pin: 'D9', value: 'brilho' },
          { id: 'l6', type: 'delay', ms: -100 },
          { id: 'l7', type: 'delay', ms: 999999 },
        ],
      };

      const ino = generateInoFromBlocks(program, 'arduino_uno');
      expect(ino).toContain('int int_var = digitalRead(2);');
      expect(ino).toContain('int sensor_luz = analogRead(A0);');
      expect(ino).toContain('analogWrite(9, 255);');
      expect(ino).toContain('analogWrite(9, 0);');
      expect(ino).toContain('analogWrite(9, brilho);');
      expect(ino).toContain('delay(0);');
      expect(ino).toContain('delay(600000);');
    });

    it('escapes Serial.println strings and auto-injects Serial.begin(9600) when missing (including nested)', () => {
      const program: BlockProgram = {
        setup: [],
        loop: [
          {
            id: 'r1',
            type: 'repeat',
            count: 2,
            body: [
              { id: 'p1', type: 'serial_println', expr: 'Ola "DycTh"\nLinha 2', isString: true },
              { id: 'p2', type: 'serial_println', expr: 'leitura; hack()', isString: false },
            ],
          },
        ],
      };

      const ino = generateInoFromBlocks(program, 'arduino_uno');
      expect(ino).toContain('void setup() {\n  Serial.begin(9600);\n}');
      expect(ino).toContain('Serial.println("Ola \\"DycTh\\"\\nLinha 2");');
      expect(ino).not.toContain('hack()');
      expect(ino).toContain('Serial.println(');
    });

    it('does not duplicate Serial.begin when setup already contains serial_begin', () => {
      const program: BlockProgram = {
        setup: [{ id: 'sb1', type: 'serial_begin', baud: 115200 }],
        loop: [{ id: 'sp1', type: 'serial_println', expr: 'ok', isString: true }],
      };

      const ino = generateInoFromBlocks(program, 'esp32_devkit');
      expect(ino).toContain('Serial.begin(115200);');
      expect(ino).not.toContain('Serial.begin(9600);');
      expect(ino.match(/Serial\.begin/g)?.length).toBe(1);
    });

    it('emits if/else cleanly with and without elseBlocks and sanitizes condition operands', () => {
      const program: BlockProgram = {
        setup: [],
        loop: [
          {
            id: 'if1',
            type: 'if_else',
            left: 'valor',
            op: '>',
            right: '512',
            thenBlocks: [{ id: 't1', type: 'digital_write', pin: 'D13', level: 'HIGH' }],
            elseBlocks: [],
          },
          {
            id: 'if2',
            type: 'if_else',
            left: 'estado; evil()',
            op: '==',
            right: 'LOW',
            thenBlocks: [{ id: 't2', type: 'digital_write', pin: 'D13', level: 'HIGH' }],
            elseBlocks: [{ id: 'e2', type: 'digital_write', pin: 'D13', level: 'LOW' }],
          },
        ],
      };

      const ino = generateInoFromBlocks(program, 'arduino_uno');
      expect(ino).toContain('  if (valor > 512) {\n    digitalWrite(13, HIGH);\n  }\n');
      expect(ino).not.toContain('  if (valor > 512) {\n    digitalWrite(13, HIGH);\n  } else {');
      expect(ino).toContain('== LOW) {');
      expect(ino).toContain('  } else {\n    digitalWrite(13, LOW);\n  }');
      expect(ino).not.toContain('evil()');
    });

    it('uses non-shadowing loop variables (i, j, k) for nested repeat blocks', () => {
      const program: BlockProgram = {
        setup: [],
        loop: [
          {
            id: 'r1',
            type: 'repeat',
            count: 3,
            body: [
              {
                id: 'if1',
                type: 'if_else',
                left: 'ativo',
                op: '==',
                right: '1',
                thenBlocks: [
                  {
                    id: 'r2',
                    type: 'repeat',
                    count: 4,
                    body: [
                      {
                        id: 'r3',
                        type: 'repeat',
                        count: 2,
                        body: [{ id: 'd1', type: 'delay', ms: 100 }],
                      },
                    ],
                  },
                ],
                elseBlocks: [],
              },
            ],
          },
        ],
      };

      const ino = generateInoFromBlocks(program, 'arduino_uno');
      expect(ino).toContain('for (int i = 0; i < 3; i++) {');
      expect(ino).toContain('for (int j = 0; j < 4; j++) {');
      expect(ino).toContain('for (int k = 0; k < 2; k++) {');
    });
  });
});
