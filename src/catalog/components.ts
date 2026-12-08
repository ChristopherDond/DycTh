export type ComponentType =
  | 'arduino_uno'
  | 'rpi_pico'
  | 'esp32_devkit'
  | 'breadboard'
  | 'led'
  | 'resistor'
  | 'button'
  | 'potentiometer'
  | 'buzzer'
  | 'servo'
  | 'hcsr04'
  | 'ir_sensor'
  | 'robot_chassis'
  | 'battery_5v'
  | 'oled_ssd1306'
  | 'mpu6050'
  | 'ldr'
  | 'neopixel'
  | 'relay_5v'
  | 'l298n_module';

export type PinRole = 'power_5v' | 'power_3v3' | 'gnd' | 'gpio' | 'pwm' | 'adc' | 'passive';

export interface PinDefinition {
  id: string;
  label: string;
  localPos: [number, number, number];
  role: PinRole;
  maxVoltage?: number;
}

export interface ComponentDefinition {
  type: ComponentType;
  name: string;
  category: 'mcu' | 'prototyping' | 'output' | 'input' | 'sensor' | 'robotics' | 'power';
  description: string;
  size: [number, number, number]; // meters on workbench
  pins: PinDefinition[];
  isMcu?: boolean;
  logicVoltage?: number;
  maxPinCurrentMa?: number;
  /** Optional external Draco-compressed .glb URL (e.g. '/models/arduino_uno.glb') */
  modelUrl?: string;
  modelScale?: number;
  modelOffset?: [number, number, number];
  /** Pin footprint in 2.54mm columns/rows for direct breadboard snapping (Etapa E2) */
  breadboardFootprint?: Array<{ pinId: string; colOffset: number; rowOffset: number }>;
}

export interface PlacedComponent {
  id: string;
  type: ComponentType;
  label: string;
  position: [number, number, number]; // [x, y, z]
  rotationY: number; // radians
  props?: {
    color?: string;
    resistanceOhm?: number;
    pressed?: boolean;
    potValue?: number; // 0..1
    lightLevel?: number; // 0..1 (LDR ambient light)
    tiltX?: number; // -90..90 deg (MPU6050 bench tilt)
    tiltZ?: number; // -90..90 deg (MPU6050 bench tilt)
    payloadMassKg?: number; // extra robot chassis load (kg)
    firmwarePresetId?: string;
    code?: string;
    hexOrBin?: string; // hex string, base64 uf2/bin/wasm
    binaryFormat?: 'hex' | 'uf2' | 'bin' | 'wasm';
  };
}

export interface WireConnection {
  id: string;
  fromComponentId: string;
  fromPinId: string;
  toComponentId: string;
  toPinId: string;
  color: string;
}

function generateBreadboardPins(): PinDefinition[] {
  const pins: PinDefinition[] = [];
  const cols = 30;
  const pitch = 0.005; // 5mm visual pitch on 3D workbench for crisp clicking
  const startX = -((cols - 1) * pitch) / 2;

  const rowLabelsTop = ['a', 'b', 'c', 'd', 'e'];
  const rowLabelsBot = ['f', 'g', 'h', 'i', 'j'];

  for (let c = 1; c <= cols; c++) {
    const x = startX + (c - 1) * pitch;
    // Top power rails (+ and -)
    pins.push({ id: `tp_${c}`, label: `+T${c}`, localPos: [x, 0.006, -0.028], role: 'passive' });
    pins.push({ id: `tn_${c}`, label: `-T${c}`, localPos: [x, 0.006, -0.023], role: 'passive' });

    // Top 5-hole strip (a-e)
    rowLabelsTop.forEach((r, ri) => {
      pins.push({
        id: `${c}${r}`,
        label: `${c}${r}`,
        localPos: [x, 0.006, -0.015 + ri * 0.0032],
        role: 'passive',
      });
    });

    // Bottom 5-hole strip (f-j)
    rowLabelsBot.forEach((r, ri) => {
      pins.push({
        id: `${c}${r}`,
        label: `${c}${r}`,
        localPos: [x, 0.006, 0.003 + ri * 0.0032],
        role: 'passive',
      });
    });

    // Bottom power rails (+ and -)
    pins.push({ id: `bp_${c}`, label: `+B${c}`, localPos: [x, 0.006, 0.023], role: 'passive' });
    pins.push({ id: `bn_${c}`, label: `-B${c}`, localPos: [x, 0.006, 0.028], role: 'passive' });
  }
  return pins;
}

const UNO_PINS: PinDefinition[] = [
  // Top digital header (D13..D0)
  ...[13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((d, idx) => ({
    id: `D${d}`,
    label: `D${d}`,
    localPos: [-0.032 + idx * 0.0048, 0.012, -0.024] as [number, number, number],
    role: ([3, 5, 6, 9, 10, 11].includes(d) ? 'pwm' : 'gpio') as PinRole,
    maxVoltage: 5.5,
  })),
  { id: 'GND_TOP', label: 'GND', localPos: [-0.037, 0.012, -0.024], role: 'gnd' },
  // Bottom power + analog header
  { id: '5V', label: '5V', localPos: [-0.018, 0.012, 0.024], role: 'power_5v' },
  { id: '3V3', label: '3V3', localPos: [-0.023, 0.012, 0.024], role: 'power_3v3' },
  { id: 'GND', label: 'GND', localPos: [-0.013, 0.012, 0.024], role: 'gnd' },
  ...[0, 1, 2, 3, 4, 5].map((a, idx) => ({
    id: `A${a}`,
    label: `A${a}`,
    localPos: [0.004 + idx * 0.0052, 0.012, 0.024] as [number, number, number],
    role: 'adc' as PinRole,
    maxVoltage: 5.5,
  })),
];

const PICO_PINS: PinDefinition[] = [
  // Left side GP0..GP15 + GND
  ...Array.from({ length: 16 }, (_, gp) => ({
    id: `GP${gp}`,
    label: `GP${gp}`,
    localPos: [-0.028 + gp * 0.0038, 0.009, -0.011] as [number, number, number],
    role: 'gpio' as PinRole,
    maxVoltage: 3.6,
  })),
  { id: 'GND', label: 'GND', localPos: [0.033, 0.009, -0.011], role: 'gnd' },
  // Right side GP16..GP28 + 3V3 + VBUS + GP25 LED
  ...Array.from({ length: 13 }, (_, i) => {
    const gp = 16 + i;
    return {
      id: `GP${gp}`,
      label: `GP${gp}`,
      localPos: [-0.028 + i * 0.0038, 0.009, 0.011] as [number, number, number],
      role: (gp >= 26 ? 'adc' : 'gpio') as PinRole,
      maxVoltage: 3.6,
    };
  }),
  { id: '3V3', label: '3V3', localPos: [0.024, 0.009, 0.011], role: 'power_3v3' },
  { id: '5V', label: 'VBUS(5V)', localPos: [0.030, 0.009, 0.011], role: 'power_5v' },
  { id: 'GND_R', label: 'GND', localPos: [0.035, 0.009, 0.011], role: 'gnd' },
];

const ESP32_LEFT_GPIOS = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21];
const ESP32_RIGHT_GPIOS = [22, 23, 25, 26, 27, 32, 33, 34, 35];

const ESP32_PINS: PinDefinition[] = [
  ...ESP32_LEFT_GPIOS.map((g, i) => ({
    id: `G${g}`,
    label: `G${g}`,
    localPos: [-0.028 + i * 0.0046, 0.010, -0.013] as [number, number, number],
    role: 'gpio' as PinRole,
    maxVoltage: 3.6,
  })),
  { id: '3V3', label: '3V3', localPos: [0.028, 0.010, -0.013], role: 'power_3v3' },
  { id: 'GND', label: 'GND', localPos: [0.033, 0.010, -0.013], role: 'gnd' },
  ...ESP32_RIGHT_GPIOS.map((g, i) => ({
    id: `G${g}`,
    label: `G${g}`,
    localPos: [-0.028 + i * 0.0048, 0.010, 0.013] as [number, number, number],
    role: (g >= 32 ? 'adc' : 'gpio') as PinRole,
    maxVoltage: 3.6,
  })),
  { id: '5V', label: 'VIN(5V)', localPos: [0.022, 0.010, 0.013], role: 'power_5v' },
  { id: 'GND_R', label: 'GND', localPos: [0.028, 0.010, 0.013], role: 'gnd' },
];

export const COMPONENT_CATALOG: Record<ComponentType, ComponentDefinition> = {
  arduino_uno: {
    type: 'arduino_uno',
    name: 'Arduino Uno (ATmega328P)',
    category: 'mcu',
    description: 'Microcontrolador AVR 8-bit 16 MHz (lógica 5V). Executa .hex reais via avr8js.',
    size: [0.085, 0.014, 0.056],
    pins: UNO_PINS,
    isMcu: true,
    logicVoltage: 5.0,
    maxPinCurrentMa: 40,
  },
  rpi_pico: {
    type: 'rpi_pico',
    name: 'Raspberry Pi Pico (RP2040)',
    category: 'mcu',
    description: 'ARM Cortex-M0+ dual-core (lógica 3.3V). Executa binários/UF2 ARM reais via rp2040js.',
    size: [0.078, 0.010, 0.028],
    pins: PICO_PINS,
    isMcu: true,
    logicVoltage: 3.3,
    maxPinCurrentMa: 12,
  },
  esp32_devkit: {
    type: 'esp32_devkit',
    name: 'ESP32 DevKit v1',
    category: 'mcu',
    description: 'MCU IoT 3.3V rodando sketches compilados para WASM via @hdevlop/esp32-wasm.',
    size: [0.078, 0.012, 0.032],
    pins: ESP32_PINS,
    isMcu: true,
    logicVoltage: 3.3,
    maxPinCurrentMa: 12,
  },
  breadboard: {
    type: 'breadboard',
    name: 'Protoboard 300 pts',
    category: 'prototyping',
    description: 'Matriz 30 colunas com barramento interno a-e, f-j e trilhas + / - conectadas.',
    size: [0.16, 0.010, 0.064],
    pins: generateBreadboardPins(),
  },
  led: {
    type: 'led',
    name: 'LED 5mm',
    category: 'output',
    description: 'Brilho proporcional à corrente real. Queima (>35mA) sem resistor limitador!',
    size: [0.014, 0.020, 0.014],
    pins: [
      { id: 'A', label: 'Anodo (+)', localPos: [-0.004, 0.004, 0], role: 'passive' },
      { id: 'K', label: 'Catodo (-)', localPos: [0.004, 0.004, 0], role: 'passive' },
    ],
    breadboardFootprint: [
      { pinId: 'A', colOffset: 0, rowOffset: 0 },
      { pinId: 'K', colOffset: 1, rowOffset: 0 },
    ],
  },
  resistor: {
    type: 'resistor',
    name: 'Resistor',
    category: 'prototyping',
    description: 'Limita corrente elétrica no circuito (padrão 220Ω).',
    size: [0.022, 0.008, 0.008],
    pins: [
      { id: 'P1', label: 'Term 1', localPos: [-0.010, 0.004, 0], role: 'passive' },
      { id: 'P2', label: 'Term 2', localPos: [0.010, 0.004, 0], role: 'passive' },
    ],
    breadboardFootprint: [
      { pinId: 'P1', colOffset: 0, rowOffset: 0 },
      { pinId: 'P2', colOffset: 4, rowOffset: 0 },
    ],
  },
  button: {
    type: 'button',
    name: 'Push Button',
    category: 'input',
    description: 'Chave táctil clicável em 3D. Fecha contato elétrico A ↔ B enquanto pressionada.',
    size: [0.018, 0.012, 0.018],
    pins: [
      { id: 'A', label: 'Pin A', localPos: [-0.008, 0.004, 0], role: 'passive' },
      { id: 'B', label: 'Pin B', localPos: [0.008, 0.004, 0], role: 'passive' },
    ],
    breadboardFootprint: [
      { pinId: 'A', colOffset: 0, rowOffset: 0 },
      { pinId: 'B', colOffset: 3, rowOffset: 0 },
    ],
  },
  potentiometer: {
    type: 'potentiometer',
    name: 'Potenciômetro 10kΩ',
    category: 'input',
    description: 'Divisor de tensão ajustável (0..VCC) para leitura analógica ADC.',
    size: [0.024, 0.022, 0.024],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.007, 0.005, 0.012], role: 'passive' },
      { id: 'WIPER', label: 'SIG', localPos: [0, 0.005, 0.012], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0.007, 0.005, 0.012], role: 'passive' },
    ],
  },
  buzzer: {
    type: 'buzzer',
    name: 'Buzzer Piezo',
    category: 'output',
    description: 'Emite som real via Web Audio na frequência dos pulsos digitais/PWM.',
    size: [0.022, 0.014, 0.022],
    pins: [
      { id: 'POS', label: '+', localPos: [-0.006, 0.005, 0.011], role: 'passive' },
      { id: 'NEG', label: '-', localPos: [0.006, 0.005, 0.011], role: 'passive' },
    ],
  },
  servo: {
    type: 'servo',
    name: 'Micro Servo SG90',
    category: 'output',
    description: 'Atuador rotacional (0°–180°) controlado por largura de pulso PWM (500–2500µs).',
    size: [0.032, 0.028, 0.018],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.006, 0.006, 0.011], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0, 0.006, 0.011], role: 'passive' },
      { id: 'SIG', label: 'SIG', localPos: [0.006, 0.006, 0.011], role: 'passive' },
    ],
  },
  hcsr04: {
    type: 'hcsr04',
    name: 'Ultrassônico HC-SR04',
    category: 'sensor',
    description: 'Mede distância 3D por raycast e devolve pulso ECHO proporcional.',
    size: [0.045, 0.022, 0.016],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.012, 0.005, 0.009], role: 'passive' },
      { id: 'TRIG', label: 'TRIG', localPos: [-0.004, 0.005, 0.009], role: 'passive' },
      { id: 'ECHO', label: 'ECHO', localPos: [0.004, 0.005, 0.009], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0.012, 0.005, 0.009], role: 'passive' },
    ],
  },
  ir_sensor: {
    type: 'ir_sensor',
    name: 'Sensor IR TCRT5000',
    category: 'sensor',
    description: 'Detecta contraste de pista preta/branca na arena Seguidor de Linha.',
    size: [0.022, 0.012, 0.028],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.006, 0.005, -0.014], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0, 0.005, -0.014], role: 'passive' },
      { id: 'OUT', label: 'OUT', localPos: [0.006, 0.005, -0.014], role: 'passive' },
    ],
  },
  robot_chassis: {
    type: 'robot_chassis',
    name: 'Chassi Robô + Ponte H',
    category: 'robotics',
    description: 'Base diferencial 2WD (L298N integrada) conectada aos pinos da Arena 3D.',
    size: [0.095, 0.020, 0.115],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.032, 0.012, -0.040], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [-0.024, 0.012, -0.040], role: 'passive' },
      { id: 'IN1', label: 'IN1', localPos: [-0.016, 0.012, -0.040], role: 'passive' },
      { id: 'IN2', label: 'IN2', localPos: [-0.008, 0.012, -0.040], role: 'passive' },
      { id: 'ENA', label: 'ENA', localPos: [0.000, 0.012, -0.040], role: 'passive' },
      { id: 'IN3', label: 'IN3', localPos: [0.008, 0.012, -0.040], role: 'passive' },
      { id: 'IN4', label: 'IN4', localPos: [0.016, 0.012, -0.040], role: 'passive' },
      { id: 'ENB', label: 'ENB', localPos: [0.024, 0.012, -0.040], role: 'passive' },
    ],
  },
  battery_5v: {
    type: 'battery_5v',
    name: 'Fonte / Bateria 5V',
    category: 'power',
    description: 'Alimentação regulada 5V DC com proteção contra curto-circuito.',
    size: [0.048, 0.018, 0.028],
    pins: [
      { id: 'VCC', label: '+5V', localPos: [-0.010, 0.010, 0.014], role: 'power_5v' },
      { id: 'GND', label: 'GND', localPos: [0.010, 0.010, 0.014], role: 'gnd' },
    ],
  },
  oled_ssd1306: {
    type: 'oled_ssd1306',
    name: 'Display OLED SSD1306',
    category: 'output',
    description: 'Display I2C 128×64 (endereço 0x3C) atualizado ao vivo em 3D.',
    size: [0.032, 0.010, 0.032],
    pins: [
      { id: 'GND', label: 'GND', localPos: [-0.0075, 0.005, -0.014], role: 'passive' },
      { id: 'VCC', label: 'VCC', localPos: [-0.0025, 0.005, -0.014], role: 'passive' },
      { id: 'SCL', label: 'SCL', localPos: [0.0025, 0.005, -0.014], role: 'passive' },
      { id: 'SDA', label: 'SDA', localPos: [0.0075, 0.005, -0.014], role: 'passive' },
    ],
  },
  mpu6050: {
    type: 'mpu6050',
    name: 'IMU MPU6050 (I2C)',
    category: 'sensor',
    description: 'Acelerômetro e giroscópio 6 eixos (endereço 0x68) acoplado à física 3D.',
    size: [0.024, 0.008, 0.018],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.0075, 0.005, 0.007], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [-0.0025, 0.005, 0.007], role: 'passive' },
      { id: 'SCL', label: 'SCL', localPos: [0.0025, 0.005, 0.007], role: 'passive' },
      { id: 'SDA', label: 'SDA', localPos: [0.0075, 0.005, 0.007], role: 'passive' },
    ],
  },
  ldr: {
    type: 'ldr',
    name: 'Sensor de Luz LDR',
    category: 'sensor',
    description: 'Fotoresistor analógico (0..VCC) controlado pelo nível de luz ambiente.',
    size: [0.022, 0.010, 0.026],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.006, 0.005, -0.011], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0, 0.005, -0.011], role: 'passive' },
      { id: 'AO', label: 'AO', localPos: [0.006, 0.005, -0.011], role: 'passive' },
    ],
  },
  neopixel: {
    type: 'neopixel',
    name: 'Anel NeoPixel 8× WS2812',
    category: 'output',
    description: '8 LEDs RGB endereçáveis via pino único DIN (800 kHz / pixelsShow).',
    size: [0.036, 0.008, 0.036],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.006, 0.005, 0.016], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0, 0.005, 0.016], role: 'passive' },
      { id: 'DIN', label: 'DIN', localPos: [0.006, 0.005, 0.016], role: 'passive' },
    ],
  },
  relay_5v: {
    type: 'relay_5v',
    name: 'Módulo Relé 5V',
    category: 'output',
    description: 'Chave eletromecânica SPDT: comuta contato COM entre NC e NO quando acionada.',
    size: [0.038, 0.020, 0.028],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.017, 0.005, -0.006], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [-0.017, 0.005, 0], role: 'passive' },
      { id: 'IN', label: 'IN', localPos: [-0.017, 0.005, 0.006], role: 'passive' },
      { id: 'NO', label: 'NO', localPos: [0.017, 0.008, -0.006], role: 'passive' },
      { id: 'COM', label: 'COM', localPos: [0.017, 0.008, 0], role: 'passive' },
      { id: 'NC', label: 'NC', localPos: [0.017, 0.008, 0.006], role: 'passive' },
    ],
  },
  l298n_module: {
    type: 'l298n_module',
    name: 'Módulo Ponte H L298N',
    category: 'robotics',
    description: 'Driver dual de motores DC avulso para bancada (IN1..IN4 + ENA/ENB).',
    size: [0.048, 0.024, 0.048],
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.021, 0.008, -0.021], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [-0.015, 0.008, -0.021], role: 'passive' },
      { id: 'IN1', label: 'IN1', localPos: [-0.009, 0.008, -0.021], role: 'passive' },
      { id: 'IN2', label: 'IN2', localPos: [-0.003, 0.008, -0.021], role: 'passive' },
      { id: 'ENA', label: 'ENA', localPos: [0.003, 0.008, -0.021], role: 'passive' },
      { id: 'IN3', label: 'IN3', localPos: [0.009, 0.008, -0.021], role: 'passive' },
      { id: 'IN4', label: 'IN4', localPos: [0.015, 0.008, -0.021], role: 'passive' },
      { id: 'ENB', label: 'ENB', localPos: [0.021, 0.008, -0.021], role: 'passive' },
    ],
  },
};

export function getPinLocalPos(type: ComponentType, pinId: string): [number, number, number] {
  const def = COMPONENT_CATALOG[type];
  const found = def.pins.find((p) => p.id === pinId);
  return found ? found.localPos : [0, def.size[1], 0];
}

export function getPinWorldPos(comp: PlacedComponent, pinId: string): [number, number, number] {
  const [lx, ly, lz] = getPinLocalPos(comp.type, pinId);
  const c = Math.cos(comp.rotationY);
  const s = Math.sin(comp.rotationY);
  return [
    comp.position[0] + lx * c + lz * s,
    comp.position[1] + ly,
    comp.position[2] - lx * s + lz * c,
  ];
}
