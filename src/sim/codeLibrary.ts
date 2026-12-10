import { ESP32_PRESETS } from './mcu/esp32Presets';
import { RP2040_PRESETS } from './mcu/rp2040Presets';
import { RPI_PYTHON_PRESETS } from './mcu/rpiPresets';
import type { McuBoardType } from './mcu/types';
import { type BinarySource, FIRMWARE_PRESETS } from './presets';

export interface CodeLibraryExample {
  id: string;
  boardGroup: 'avr' | 'rp2040' | 'esp32' | 'rpi_sbc';
  title: string;
  description: string;
  code: string;
  hexOrBin: string;
  binaryFormat: 'hex' | 'uf2' | 'bin' | 'wasm' | 'py';
  binarySource: BinarySource;
  presetId?: string;
}

export const CODE_LIBRARY: readonly CodeLibraryExample[] = [
  {
    id: 'lib-avr-blink',
    boardGroup: 'avr',
    title: 'Blink Didático (D13)',
    description: 'Pisca o LED no pino 13 com comentários linha a linha.',
    code: [
      '// Blink didático para Arduino Uno / Nano / Mega',
      'void setup() {',
      '  pinMode(13, OUTPUT);   // Configura pino 13 como saída digital',
      '  Serial.begin(9600);    // Inicia monitor serial a 9600 bps',
      '}',
      '',
      'void loop() {',
      '  digitalWrite(13, HIGH); // Liga o LED (5V)',
      '  Serial.println("ON");   // Registra estado no monitor serial',
      '  delay(500);             // Aguarda 500 ms',
      '  digitalWrite(13, LOW);  // Desliga o LED (0V)',
      '  Serial.println("OFF");',
      '  delay(500);',
      '}',
    ].join('\n'),
    hexOrBin: FIRMWARE_PRESETS[0].hex,
    binaryFormat: 'hex',
    binarySource: FIRMWARE_PRESETS[0].binarySource,
    presetId: FIRMWARE_PRESETS[0].id,
  },
  {
    id: 'lib-rp2040-blink',
    boardGroup: 'rp2040',
    title: 'Pico Blink & UART0 (GP15/GP25)',
    description: 'Alterna GP15 e LED onboard GP25 no RP2040.',
    code: [
      '// Exemplo didático Raspberry Pi Pico (RP2040)',
      'void setup() {',
      '  pinMode(15, OUTPUT);   // LED externo no GP15',
      '  pinMode(25, OUTPUT);   // LED onboard no GP25',
      '  Serial1.begin(115200); // UART0 padrão',
      '}',
      '',
      'void loop() {',
      '  digitalWrite(15, HIGH); // Acende LED externo',
      '  digitalWrite(25, HIGH); // Acende LED interno',
      '  delay(400);             // Pausa de 400 ms',
      '  digitalWrite(15, LOW);',
      '  digitalWrite(25, LOW);',
      '  delay(400);',
      '}',
    ].join('\n'),
    hexOrBin: RP2040_PRESETS.blink.binBase64,
    binaryFormat: 'bin',
    binarySource: RP2040_PRESETS.blink.binarySource,
    presetId: RP2040_PRESETS.blink.id,
  },
  {
    id: 'lib-esp32-blink',
    boardGroup: 'esp32',
    title: 'ESP32 Blink Didático (GPIO 2)',
    description: 'Alterna GPIO 2 no ESP32 / ESP32-S3.',
    code: [
      '// Exemplo didático ESP32',
      'void setup() {',
      '  pinMode(2, OUTPUT);    // GPIO 2 como saída',
      '  Serial.begin(115200);  // Inicia Serial a 115200 bps',
      '}',
      '',
      'void loop() {',
      '  digitalWrite(2, HIGH); // Nível lógico alto (3.3V)',
      '  delay(500);',
      '  digitalWrite(2, LOW);  // Nível lógico baixo (0V)',
      '  delay(500);',
      '}',
    ].join('\n'),
    hexOrBin: ESP32_PRESETS.blink.wasmBase64,
    binaryFormat: 'wasm',
    binarySource: ESP32_PRESETS.blink.binarySource,
    presetId: ESP32_PRESETS.blink.id,
  },
  {
    id: 'lib-rpi-python',
    boardGroup: 'rpi_sbc',
    title: 'RPi Python gpiozero (LED + Botão)',
    description: 'Lê botão no GPIO17 e aciona LED no GPIO18 offline.',
    code: [
      '# Script didático Raspberry Pi SBC (VM Python offline)',
      'from gpiozero import LED, Button',
      'import time',
      '',
      'led = LED(18)      # LED conectado ao GPIO18',
      'btn = Button(17)   # Botão conectado ao GPIO17',
      '',
      'while True:',
      '    if btn.is_pressed:',
      '        led.on()   # Liga o LED ao pressionar',
      '        print("BTN: PRESSED")',
      '    else:',
      '        led.off()  # Desliga ao soltar',
      '    time.sleep(0.05) # Evita uso excessivo de CPU',
    ].join('\n'),
    hexOrBin: RPI_PYTHON_PRESETS.blinkButton.code,
    binaryFormat: 'py',
    binarySource: 'compiled',
    presetId: RPI_PYTHON_PRESETS.blinkButton.id,
  },
];

export function getCodeLibraryForBoard(board: McuBoardType): CodeLibraryExample[] {
  const group: CodeLibraryExample['boardGroup'] =
    board === 'arduino_uno' || board === 'arduino_nano' || board === 'arduino_mega'
      ? 'avr'
      : board === 'rpi_pico' || board === 'rpi_pico_w'
        ? 'rp2040'
        : board === 'esp32_devkit' || board === 'esp32_s3'
          ? 'esp32'
          : 'rpi_sbc';
  return CODE_LIBRARY.filter((ex) => ex.boardGroup === group);
}
