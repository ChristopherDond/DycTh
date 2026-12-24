import {
  type NeoPixelLayout,
  PHASE_B_COMPONENTS,
  type PhaseBComponentType,
} from './phaseBComponents';

export type { NeoPixelLayout, PhaseBComponentType };

export type ComponentType =
  | 'arduino_uno'
  | 'arduino_nano'
  | 'arduino_mega'
  | 'rpi_pico'
  | 'rpi_pico_w'
  | 'esp32_devkit'
  | 'esp32_s3'
  | 'rpi_sbc'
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
  | 'battery_lipo'
  | 'regulator_7805'
  | 'oled_ssd1306'
  | 'mpu6050'
  | 'ldr'
  | 'neopixel'
  | 'relay_5v'
  | 'l298n_module'
  | 'microsd_module'
  | 'nrf24_radio'
  | 'stepper_nema17'
  | 'a4988'
  | 'dht22'
  | 'lcd_16x2'
  | 'keypad_4x4'
  | 'robot_arm_3dof'
  | PhaseBComponentType;

export type PinRole = 'power_5v' | 'power_3v3' | 'power_vbat' | 'gnd' | 'gpio' | 'pwm' | 'adc' | 'passive';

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
  /** Pin footprint in 2.54mm columns/rows for direct breadboard snapping */
  breadboardFootprint?: Array<{ pinId: string; colOffset: number; rowOffset: number }>;
}

export type RobotMountSlot = 'front' | 'rear' | 'left' | 'right';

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
    chassisMassKg?: number; // base robot chassis mass (kg, default 0.6)
    wheelRadiusMm?: number; // robot chassis wheel radius (mm, default 45)
    motorGearRatio?: number; // DC motor gear reduction N:1 (default 48)
    jointLimitsDeg?: [number, number]; // optional joint angle limits [minDeg, maxDeg]
    chassisDrive?: '2wd' | '4wd' | 'tracked'; // robot chassis drivetrain mode
    mountPointId?: string; // guided chassis mounting point preset ID
    mountSlot?: RobotMountSlot; // chassis mount face for sonar, IR, or bumper switch
    mountYawDeg?: number; // -180..180 deg fine aim offset relative to mount face
    mountOffsetMm?: number; // -90..90 mm offset along mount face
    mountOnChassis?: boolean; // bolts robot_arm_3dof onto top of robot_chassis
    batteryVoltage?: 7.4 | 11.1; // LiPo battery pack voltage (2S / 3S)
    temperatureC?: number; // DHT22/DHT11/DS18B20/BME280 temperature (-55..125 C)
    humidityPct?: number; // DHT22/DHT11/BME280/soil moisture humidity (0..100%)
    pressureHpa?: number; // BME280 barometric pressure (300..1100 hPa)
    motionDetected?: boolean; // PIR HC-SR501 presence detection
    gasPpm?: number; // MQ-2 gas/smoke concentration (0..1000 ppm)
    soilMoisturePct?: number; // Soil moisture sensor (0..100%)
    soilSensorMode?: 'capacitive' | 'resistive'; // Soil moisture mode
    rfidTagPresent?: boolean; // RFID MFRC522 virtual tag near reader
    rfidTagUid?: string; // RFID MFRC522 4-byte hex UID (e.g. "DE AD BE EF")
    weightGrams?: number; // HX711 + load cell weight (0..5000 g)
    neopixelLayout?: NeoPixelLayout; // WS2812B layout variant (single, ring_8/12/16, strip_8, matrix_4x4)
    joyX?: number; // Joystick X axis (-1..1)
    joyY?: number; // Joystick Y axis (-1..1)
    encoderSteps?: number; // KY-040 detent position (integer)
    dipBits?: number; // 8-bit bitmask for DIP switch 8 (0..255)
    capacitanceUf?: number; // Capacitor value in uF (0.001..10000)
    capacitorKind?: 'ceramic' | 'electrolytic'; // Polarized electrolytic vs non-polarized ceramic
    pressedKey?: string | null; // Keypad 4x4 currently held key
    /** Optional thermal cooling modifiers */
    heatsink?: boolean;
    fan?: boolean;
    firmwarePresetId?: string;
    code?: string;
    /** Optional extra project files (.h/.cpp/.py) for multi-file boards */
    files?: Record<string, string>;
    hexOrBin?: string; // hex string, base64 uf2/bin/wasm, or python source
    binaryFormat?: 'hex' | 'uf2' | 'bin' | 'wasm' | 'py' | 'interpreted';
    binaryHash?: string; // SHA-256 of hexOrBin; key of the persisted binary cache
    sourceHash?: string; // SHA-256 of code + files the binary was built from
  };
}

export type WireRouteStyle = 'curved' | 'orthogonal';

export interface WireConnection {
  id: string;
  fromComponentId: string;
  fromPinId: string;
  toComponentId: string;
  toPinId: string;
  color: string;
  /** Optional 3D routing mode: 'curved' (default) or 'orthogonal' 90-degree */
  routeStyle?: WireRouteStyle;
  /** Optional parallel routing lane offset (-8..8) assigned by Organize Wires */
  routeLane?: number;
  /** Optional bus/signal label shown above wire (e.g. "I2C SDA", "5V") */
  label?: string;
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

const NANO_TOP_PINS: Array<{ id: string; label: string; role: PinRole; maxVoltage?: number }> = [
  { id: 'D12', label: 'D12 (MISO)', role: 'gpio', maxVoltage: 5.5 },
  { id: 'D11', label: 'D11 (MOSI)', role: 'pwm', maxVoltage: 5.5 },
  { id: 'D10', label: 'D10 (SS)', role: 'pwm', maxVoltage: 5.5 },
  { id: 'D9', label: 'D9', role: 'pwm', maxVoltage: 5.5 },
  { id: 'D8', label: 'D8', role: 'gpio', maxVoltage: 5.5 },
  { id: 'D7', label: 'D7', role: 'gpio', maxVoltage: 5.5 },
  { id: 'D6', label: 'D6', role: 'pwm', maxVoltage: 5.5 },
  { id: 'D5', label: 'D5', role: 'pwm', maxVoltage: 5.5 },
  { id: 'D4', label: 'D4', role: 'gpio', maxVoltage: 5.5 },
  { id: 'D3', label: 'D3', role: 'pwm', maxVoltage: 5.5 },
  { id: 'D2', label: 'D2', role: 'gpio', maxVoltage: 5.5 },
  { id: 'GND_TOP', label: 'GND', role: 'gnd' },
  { id: 'D0', label: 'D0 (RX)', role: 'gpio', maxVoltage: 5.5 },
  { id: 'D1', label: 'D1 (TX)', role: 'gpio', maxVoltage: 5.5 },
];

const NANO_BOT_PINS: Array<{ id: string; label: string; role: PinRole; maxVoltage?: number }> = [
  { id: 'D13', label: 'D13 (SCK)', role: 'gpio', maxVoltage: 5.5 },
  { id: '3V3', label: '3V3', role: 'power_3v3' },
  { id: 'A0', label: 'A0', role: 'adc', maxVoltage: 5.5 },
  { id: 'A1', label: 'A1', role: 'adc', maxVoltage: 5.5 },
  { id: 'A2', label: 'A2', role: 'adc', maxVoltage: 5.5 },
  { id: 'A3', label: 'A3', role: 'adc', maxVoltage: 5.5 },
  { id: 'A4', label: 'A4 (SDA)', role: 'adc', maxVoltage: 5.5 },
  { id: 'A5', label: 'A5 (SCL)', role: 'adc', maxVoltage: 5.5 },
  { id: 'A6', label: 'A6 (ADC)', role: 'adc', maxVoltage: 5.5 },
  { id: 'A7', label: 'A7 (ADC)', role: 'adc', maxVoltage: 5.5 },
  { id: '5V', label: '5V', role: 'power_5v' },
  { id: 'GND', label: 'GND', role: 'gnd' },
];

// 5mm pitch matching breadboard columns; z = -0.0086 (row c) and +0.0094 (row h) straddling DIP channel
const NANO_PINS: PinDefinition[] = [
  ...NANO_TOP_PINS.map((p, idx) => ({
    ...p,
    localPos: [-0.0325 + idx * 0.005, 0.008, -0.0086] as [number, number, number],
  })),
  ...NANO_BOT_PINS.map((p, idx) => ({
    ...p,
    localPos: [-0.0325 + idx * 0.005, 0.008, 0.0094] as [number, number, number],
  })),
];

const MEGA_PINS: PinDefinition[] = [
  // Top digital header: D13..D0 + TX1/RX1..TX3/RX3 + SDA/SCL (D20/D21)
  ...[13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 14, 15, 16, 17, 18, 19, 20, 21].map((d, idx) => ({
    id: `D${d}`,
    label:
      d === 0
        ? 'D0 (RX0)'
        : d === 1
          ? 'D1 (TX0)'
          : d === 14
            ? 'D14 (TX3)'
            : d === 15
              ? 'D15 (RX3)'
              : d === 16
                ? 'D16 (TX2)'
                : d === 17
                  ? 'D17 (RX2)'
                  : d === 18
                    ? 'D18 (TX1)'
                    : d === 19
                      ? 'D19 (RX1)'
                      : d === 20
                        ? 'D20 (SDA)'
                        : d === 21
                          ? 'D21 (SCL)'
                          : `D${d}`,
    localPos: [-0.044 + idx * 0.0041, 0.012, -0.024] as [number, number, number],
    role: ([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].includes(d) ? 'pwm' : 'gpio') as PinRole,
    maxVoltage: 5.5,
  })),
  { id: 'GND_TOP', label: 'GND', localPos: [-0.048, 0.012, -0.024], role: 'gnd' },
  // Bottom power + A0..A15
  { id: '3V3', label: '3V3', localPos: [-0.044, 0.012, 0.024], role: 'power_3v3' },
  { id: '5V', label: '5V', localPos: [-0.039, 0.012, 0.024], role: 'power_5v' },
  { id: 'GND', label: 'GND', localPos: [-0.034, 0.012, 0.024], role: 'gnd' },
  ...Array.from({ length: 16 }, (_, a) => ({
    id: `A${a}`,
    label: `A${a}`,
    localPos: [-0.024 + a * 0.0042, 0.012, 0.024] as [number, number, number],
    role: 'adc' as PinRole,
    maxVoltage: 5.5,
  })),
  // Right dual-row extended digital header: D22..D53 (16 pairs along X=0.044 / 0.049)
  ...Array.from({ length: 32 }, (_, idx) => {
    const d = 22 + idx;
    const row = Math.floor(idx / 2);
    const col = idx % 2;
    const spiTag = d === 50 ? ' (MISO)' : d === 51 ? ' (MOSI)' : d === 52 ? ' (SCK)' : d === 53 ? ' (SS)' : '';
    return {
      id: `D${d}`,
      label: `D${d}${spiTag}`,
      localPos: [0.044 + col * 0.0045, 0.012, -0.019 + row * 0.0025] as [number, number, number],
      role: ([44, 45, 46].includes(d) ? 'pwm' : 'gpio') as PinRole,
      maxVoltage: 5.5,
    };
  }),
];

const ESP32_S3_LEFT_GPIOS = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const ESP32_S3_RIGHT_GPIOS = [15, 16, 17, 18, 21, 35, 36, 37, 38, 39, 43, 44, 48];

const ESP32_S3_PINS: PinDefinition[] = [
  ...ESP32_S3_LEFT_GPIOS.map((g, i) => ({
    id: `G${g}`,
    label:
      g === 8 ? 'G8 (SDA)' : g === 9 ? 'G9 (SCL)' : g === 10 ? 'G10 (CS)' : g === 11 ? 'G11 (MOSI)' : g === 12 ? 'G12 (SCK)' : g === 13 ? 'G13 (MISO)' : `G${g}`,
    localPos: [-0.032 + i * 0.0045, 0.010, -0.013] as [number, number, number],
    role: (g <= 10 ? 'adc' : 'gpio') as PinRole,
    maxVoltage: 3.6,
  })),
  { id: '3V3', label: '3V3', localPos: [0.028, 0.010, -0.013], role: 'power_3v3' },
  { id: 'GND', label: 'GND', localPos: [0.033, 0.010, -0.013], role: 'gnd' },
  ...ESP32_S3_RIGHT_GPIOS.map((g, i) => ({
    id: `G${g}`,
    label: g === 43 ? 'G43 (TX)' : g === 44 ? 'G44 (RX)' : g === 48 ? 'G48 (RGB)' : `G${g}`,
    localPos: [-0.032 + i * 0.0045, 0.010, 0.013] as [number, number, number],
    role: 'gpio' as PinRole,
    maxVoltage: 3.6,
  })),
  { id: '5V', label: '5V', localPos: [0.028, 0.010, 0.013], role: 'power_5v' },
  { id: 'GND_R', label: 'GND', localPos: [0.033, 0.010, 0.013], role: 'gnd' },
];

// Standard Raspberry Pi 40-pin header subset (all GPIO2..GPIO27 + power rails) arranged in 2×20 rows
const RPI_HEADER_TOP: Array<{ id: string; label: string; role: PinRole; maxVoltage?: number }> = [
  { id: '5V', label: '5V (Pin 2)', role: 'power_5v' },
  { id: 'GND', label: 'GND (Pin 6)', role: 'gnd' },
  { id: 'GPIO14', label: 'GPIO14 (TXD)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO15', label: 'GPIO15 (RXD)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO18', label: 'GPIO18 (PWM)', role: 'pwm', maxVoltage: 3.6 },
  { id: 'GPIO23', label: 'GPIO23', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO24', label: 'GPIO24', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO25', label: 'GPIO25', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO8', label: 'GPIO8 (CE0)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO7', label: 'GPIO7 (CE1)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO12', label: 'GPIO12 (PWM)', role: 'pwm', maxVoltage: 3.6 },
  { id: 'GPIO16', label: 'GPIO16', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO20', label: 'GPIO20', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO21', label: 'GPIO21', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GND_R', label: 'GND (Pin 39)', role: 'gnd' },
];

const RPI_HEADER_BOT: Array<{ id: string; label: string; role: PinRole; maxVoltage?: number }> = [
  { id: '3V3', label: '3V3 (Pin 1)', role: 'power_3v3' },
  { id: 'GPIO2', label: 'GPIO2 (SDA1)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO3', label: 'GPIO3 (SCL1)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO4', label: 'GPIO4', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO17', label: 'GPIO17', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO27', label: 'GPIO27', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO22', label: 'GPIO22', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO10', label: 'GPIO10 (MOSI)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO9', label: 'GPIO9 (MISO)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO11', label: 'GPIO11 (SCLK)', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO5', label: 'GPIO5', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO6', label: 'GPIO6', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO13', label: 'GPIO13 (PWM)', role: 'pwm', maxVoltage: 3.6 },
  { id: 'GPIO19', label: 'GPIO19', role: 'gpio', maxVoltage: 3.6 },
  { id: 'GPIO26', label: 'GPIO26', role: 'gpio', maxVoltage: 3.6 },
];

const RPI_SBC_PINS: PinDefinition[] = [
  ...RPI_HEADER_TOP.map((p, i) => ({
    ...p,
    localPos: [-0.036 + i * 0.0044, 0.013, -0.025] as [number, number, number],
  })),
  ...RPI_HEADER_BOT.map((p, i) => ({
    ...p,
    localPos: [-0.036 + i * 0.0044, 0.013, -0.0205] as [number, number, number],
  })),
];

export const COMPONENT_CATALOG: Record<ComponentType, ComponentDefinition> = {
  arduino_uno: {
    type: 'arduino_uno',
    name: 'Arduino Uno (ATmega328P)',
    category: 'mcu',
    description: 'Microcontrolador AVR 8-bit 16 MHz (lógica 5V). Executa .hex reais via avr8js.',
    size: [0.085, 0.014, 0.056],
    modelUrl: '/models/arduino_uno.glb',
    pins: UNO_PINS,
    isMcu: true,
    logicVoltage: 5.0,
    maxPinCurrentMa: 40,
  },
  arduino_nano: {
    type: 'arduino_nano',
    name: 'Arduino Nano (ATmega328P)',
    category: 'mcu',
    description: 'Placa compacta encaixável na protoboard (D0–D13, A0–A7, SPI/I2C/UART via avr8js).',
    size: [0.075, 0.011, 0.022],
    modelUrl: '/models/arduino_nano.glb',
    pins: NANO_PINS,
    isMcu: true,
    logicVoltage: 5.0,
    maxPinCurrentMa: 40,
    breadboardFootprint: [
      { pinId: 'D12', colOffset: 0, rowOffset: 0 },
      { pinId: 'D1', colOffset: 13, rowOffset: 0 },
    ],
  },
  arduino_mega: {
    type: 'arduino_mega',
    name: 'Arduino Mega 2560',
    category: 'mcu',
    description: 'ATmega2560 com D0–D53, A0–A15, 4 UARTs (TX0..TX3), SPI e I2C via avr8js.',
    size: [0.108, 0.014, 0.056],
    modelUrl: '/models/arduino_mega.glb',
    pins: MEGA_PINS,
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
    modelUrl: '/models/rpi_pico.glb',
    pins: PICO_PINS,
    isMcu: true,
    logicVoltage: 3.3,
    maxPinCurrentMa: 12,
  },
  rpi_pico_w: {
    type: 'rpi_pico_w',
    name: 'Raspberry Pi Pico W (Wi-Fi)',
    category: 'mcu',
    description: 'RP2040 + rádio CYW43 virtual ligado ao VirtualMqttBroker (3.3V, SPI/I2C/UART).',
    size: [0.078, 0.010, 0.028],
    modelUrl: '/models/rpi_pico_w.glb',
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
    modelUrl: '/models/esp32_devkit.glb',
    pins: ESP32_PINS,
    isMcu: true,
    logicVoltage: 3.3,
    maxPinCurrentMa: 12,
  },
  esp32_s3: {
    type: 'esp32_s3',
    name: 'ESP32-S3 DevKitC',
    category: 'mcu',
    description: 'ESP32-S3 3.3V com pinagem S3 (I2C G8/G9, SPI G10–G13, RGB G48) + IoT MQTT/HTTP.',
    size: [0.082, 0.012, 0.032],
    modelUrl: '/models/esp32_s3.glb',
    pins: ESP32_S3_PINS,
    isMcu: true,
    logicVoltage: 3.3,
    maxPinCurrentMa: 12,
  },
  rpi_sbc: {
    type: 'rpi_sbc',
    name: 'Raspberry Pi SBC (Python)',
    category: 'mcu',
    description: 'Header 40 pinos programável em Python (gpiozero, RPi.GPIO, smbus2, spidev, serial, paho.mqtt).',
    size: [0.095, 0.018, 0.062],
    modelUrl: '/models/rpi_sbc.glb',
    pins: RPI_SBC_PINS,
    isMcu: true,
    logicVoltage: 3.3,
    maxPinCurrentMa: 16,
  },
  breadboard: {
    type: 'breadboard',
    name: 'Protoboard 300 pts',
    category: 'prototyping',
    description: 'Matriz 30 colunas com barramento interno a-e, f-j e trilhas + / - conectadas.',
    size: [0.16, 0.0062, 0.064],
    modelUrl: '/models/breadboard.glb',
    pins: generateBreadboardPins(),
  },
  led: {
    type: 'led',
    name: 'LED 5mm',
    category: 'output',
    description: 'Brilho proporcional à corrente real. Queima (>35mA) sem resistor limitador!',
    size: [0.014, 0.020, 0.014],
    modelUrl: '/models/led.glb',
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
    modelUrl: '/models/resistor.glb',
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
    modelUrl: '/models/button.glb',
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
    modelUrl: '/models/potentiometer.glb',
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
    modelUrl: '/models/buzzer.glb',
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
    size: [0.032, 0.028, 0.021],
    modelUrl: '/models/servo.glb',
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
    modelUrl: '/models/hcsr04.glb',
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
    modelUrl: '/models/ir_sensor.glb',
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
    description: 'Base diferencial 2WD/4WD/Esteira (L298N + encoders A/B) conectada à Arena 3D.',
    size: [0.095, 0.020, 0.115],
    modelUrl: '/models/robot_chassis.glb',
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.032, 0.012, -0.040], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [-0.024, 0.012, -0.040], role: 'passive' },
      { id: 'IN1', label: 'IN1', localPos: [-0.016, 0.012, -0.040], role: 'passive' },
      { id: 'IN2', label: 'IN2', localPos: [-0.008, 0.012, -0.040], role: 'passive' },
      { id: 'ENA', label: 'ENA', localPos: [0.000, 0.012, -0.040], role: 'passive' },
      { id: 'IN3', label: 'IN3', localPos: [0.008, 0.012, -0.040], role: 'passive' },
      { id: 'IN4', label: 'IN4', localPos: [0.016, 0.012, -0.040], role: 'passive' },
      { id: 'ENB', label: 'ENB', localPos: [0.024, 0.012, -0.040], role: 'passive' },
      { id: 'ENC_LA', label: 'ENC_LA', localPos: [-0.018, 0.012, 0.042], role: 'passive' },
      { id: 'ENC_LB', label: 'ENC_LB', localPos: [-0.006, 0.012, 0.042], role: 'passive' },
      { id: 'ENC_RA', label: 'ENC_RA', localPos: [0.006, 0.012, 0.042], role: 'passive' },
      { id: 'ENC_RB', label: 'ENC_RB', localPos: [0.018, 0.012, 0.042], role: 'passive' },
      { id: 'CONTACT_L', label: 'CONTACT_L', localPos: [-0.024, 0.011, 0.042], role: 'passive' },
      { id: 'CONTACT_R', label: 'CONTACT_R', localPos: [0.024, 0.011, 0.042], role: 'passive' },
    ],
  },
  battery_5v: {
    type: 'battery_5v',
    name: 'Fonte / Bateria 5V',
    category: 'power',
    description: 'Alimentação regulada 5V DC (até 1000 mA) com proteção contra curto-circuito.',
    size: [0.048, 0.018, 0.028],
    modelUrl: '/models/battery_5v.glb',
    pins: [
      { id: 'VCC', label: '+5V', localPos: [-0.010, 0.010, 0.014], role: 'power_5v' },
      { id: 'GND', label: 'GND', localPos: [0.010, 0.010, 0.014], role: 'gnd' },
    ],
  },
  battery_lipo: {
    type: 'battery_lipo',
    name: 'Bateria LiPo 2S/3S',
    category: 'power',
    description: 'Pack LiPo 7.4V (2S) ou 11.1V (3S), até 2000 mA. Use regulador 7805 para alimentar MCUs 5V!',
    size: [0.062, 0.016, 0.034],
    modelUrl: '/models/battery_lipo.glb',
    pins: [
      { id: 'VCC', label: '+VBAT', localPos: [-0.012, 0.010, 0.016], role: 'power_vbat' },
      { id: 'GND', label: 'GND', localPos: [0.012, 0.010, 0.016], role: 'gnd' },
    ],
  },
  regulator_7805: {
    type: 'regulator_7805',
    name: 'Regulador 7805 (5V)',
    category: 'power',
    description: 'Regulador linear TO-220: converte 6.5V–24V (IN) em 5.0V regulados (OUT, máx 1000 mA).',
    size: [0.022, 0.022, 0.012],
    modelUrl: '/models/regulator_7805.glb',
    pins: [
      { id: 'IN', label: 'IN (7-24V)', localPos: [-0.006, 0.005, 0.006], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0, 0.005, 0.006], role: 'passive' },
      { id: 'OUT', label: 'OUT (+5V)', localPos: [0.006, 0.005, 0.006], role: 'passive' },
    ],
  },
  microsd_module: {
    type: 'microsd_module',
    name: 'Módulo MicroSD (SPI)',
    category: 'prototyping',
    description: 'Leitor MicroSD em barramento SPI com sistema de arquivos e blocos em memória.',
    size: [0.030, 0.008, 0.024],
    modelUrl: '/models/microsd_module.glb',
    pins: [
      { id: 'GND', label: 'GND', localPos: [-0.010, 0.005, 0.011], role: 'passive' },
      { id: 'VCC', label: 'VCC', localPos: [-0.006, 0.005, 0.011], role: 'passive' },
      { id: 'MISO', label: 'MISO', localPos: [-0.002, 0.005, 0.011], role: 'passive' },
      { id: 'MOSI', label: 'MOSI', localPos: [0.002, 0.005, 0.011], role: 'passive' },
      { id: 'SCK', label: 'SCK', localPos: [0.006, 0.005, 0.011], role: 'passive' },
      { id: 'CS', label: 'CS', localPos: [0.010, 0.005, 0.011], role: 'passive' },
    ],
  },
  nrf24_radio: {
    type: 'nrf24_radio',
    name: 'Rádio nRF24L01 (SPI)',
    category: 'sensor',
    description: 'Transceptor RF 2.4 GHz via SPI: troca pacotes entre placas no mesmo canal RF.',
    size: [0.034, 0.010, 0.020],
    modelUrl: '/models/nrf24_radio.glb',
    pins: [
      { id: 'GND', label: 'GND', localPos: [-0.012, 0.005, 0.009], role: 'passive' },
      { id: 'VCC', label: 'VCC (3.3V)', localPos: [-0.008, 0.005, 0.009], role: 'passive' },
      { id: 'CE', label: 'CE', localPos: [-0.004, 0.005, 0.009], role: 'passive' },
      { id: 'CSN', label: 'CSN', localPos: [0, 0.005, 0.009], role: 'passive' },
      { id: 'SCK', label: 'SCK', localPos: [0.004, 0.005, 0.009], role: 'passive' },
      { id: 'MOSI', label: 'MOSI', localPos: [0.008, 0.005, 0.009], role: 'passive' },
      { id: 'MISO', label: 'MISO', localPos: [0.012, 0.005, 0.009], role: 'passive' },
    ],
  },
  oled_ssd1306: {
    type: 'oled_ssd1306',
    name: 'Display OLED SSD1306',
    category: 'output',
    description: 'Display I2C 128×64 (endereço 0x3C) atualizado ao vivo em 3D.',
    size: [0.032, 0.010, 0.032],
    modelUrl: '/models/oled_ssd1306.glb',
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
    modelUrl: '/models/mpu6050.glb',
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
    modelUrl: '/models/ldr.glb',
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
    modelUrl: '/models/neopixel.glb',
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
    modelUrl: '/models/relay_5v.glb',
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
    modelUrl: '/models/l298n_module.glb',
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
  stepper_nema17: {
    type: 'stepper_nema17',
    name: 'Motor de Passo NEMA 17',
    category: 'output',
    description: 'Motor bipolar 200 passos/volta (1.8°/passo) controlado pelo driver A4988.',
    size: [0.042, 0.042, 0.042],
    modelUrl: '/models/stepper_nema17.glb',
    pins: [
      { id: 'A+', label: 'A+', localPos: [-0.009, 0.006, 0.022], role: 'passive' },
      { id: 'A-', label: 'A-', localPos: [-0.003, 0.006, 0.022], role: 'passive' },
      { id: 'B+', label: 'B+', localPos: [0.003, 0.006, 0.022], role: 'passive' },
      { id: 'B-', label: 'B-', localPos: [0.009, 0.006, 0.022], role: 'passive' },
    ],
  },
  a4988: {
    type: 'a4988',
    name: 'Driver Stepper A4988',
    category: 'robotics',
    description: 'Driver microstepping para NEMA 17 via pinos STEP, DIR e EN (ativo LOW).',
    size: [0.022, 0.012, 0.020],
    modelUrl: '/models/a4988.glb',
    pins: [
      { id: 'VDD', label: 'VDD', localPos: [-0.009, 0.006, -0.008], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [-0.009, 0.006, -0.003], role: 'passive' },
      { id: 'STEP', label: 'STEP', localPos: [-0.009, 0.006, 0.002], role: 'passive' },
      { id: 'DIR', label: 'DIR', localPos: [-0.009, 0.006, 0.007], role: 'passive' },
      { id: 'EN', label: 'EN', localPos: [-0.003, 0.006, 0.008], role: 'passive' },
      { id: 'VMOT', label: 'VMOT', localPos: [0.009, 0.006, -0.008], role: 'passive' },
      { id: '1A', label: '1A', localPos: [0.009, 0.006, -0.003], role: 'passive' },
      { id: '1B', label: '1B', localPos: [0.009, 0.006, 0.002], role: 'passive' },
      { id: '2A', label: '2A', localPos: [0.009, 0.006, 0.007], role: 'passive' },
      { id: '2B', label: '2B', localPos: [0.003, 0.006, 0.008], role: 'passive' },
    ],
  },
  dht22: {
    type: 'dht22',
    name: 'Sensor DHT22 (Temp/Umid)',
    category: 'sensor',
    description: 'Sensor ambiental de temperatura (-40..80°C) e umidade (0..100%) ajustáveis no inspetor.',
    size: [0.020, 0.026, 0.012],
    modelUrl: '/models/dht22.glb',
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.005, 0.005, 0.007], role: 'passive' },
      { id: 'DATA', label: 'DATA', localPos: [0, 0.005, 0.007], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [0.005, 0.005, 0.007], role: 'passive' },
    ],
  },
  lcd_16x2: {
    type: 'lcd_16x2',
    name: 'Display LCD 16×2 (I2C)',
    category: 'output',
    description: 'LCD alfanumérico 16×2 com mochila PCF8574 I2C (endereço 0x27) renderizado em 3D.',
    size: [0.080, 0.014, 0.036],
    modelUrl: '/models/lcd_16x2.glb',
    pins: [
      { id: 'GND', label: 'GND', localPos: [-0.038, 0.006, -0.009], role: 'passive' },
      { id: 'VCC', label: 'VCC', localPos: [-0.038, 0.006, -0.003], role: 'passive' },
      { id: 'SDA', label: 'SDA', localPos: [-0.038, 0.006, 0.003], role: 'passive' },
      { id: 'SCL', label: 'SCL', localPos: [-0.038, 0.006, 0.009], role: 'passive' },
    ],
  },
  keypad_4x4: {
    type: 'keypad_4x4',
    name: 'Teclado Matricial 4×4',
    category: 'input',
    description: 'Teclado matricial clicável em 3D (R1–R4 × C1–C4). Fecha contato elétrico na tecla pressionada.',
    size: [0.068, 0.008, 0.072],
    modelUrl: '/models/keypad_4x4.glb',
    pins: [
      { id: 'R1', label: 'R1', localPos: [-0.0175, 0.005, 0.036], role: 'passive' },
      { id: 'R2', label: 'R2', localPos: [-0.0125, 0.005, 0.036], role: 'passive' },
      { id: 'R3', label: 'R3', localPos: [-0.0075, 0.005, 0.036], role: 'passive' },
      { id: 'R4', label: 'R4', localPos: [-0.0025, 0.005, 0.036], role: 'passive' },
      { id: 'C1', label: 'C1', localPos: [0.0025, 0.005, 0.036], role: 'passive' },
      { id: 'C2', label: 'C2', localPos: [0.0075, 0.005, 0.036], role: 'passive' },
      { id: 'C3', label: 'C3', localPos: [0.0125, 0.005, 0.036], role: 'passive' },
      { id: 'C4', label: 'C4', localPos: [0.0175, 0.005, 0.036], role: 'passive' },
    ],
  },
  robot_arm_3dof: {
    type: 'robot_arm_3dof',
    name: 'Braço Robótico 3-DOF + Garra',
    category: 'robotics',
    description: 'Braço articulado Rapier3D (Base, Ombro, Cotovelo e Garra) controlado por sinais PWM de servo.',
    size: [0.072, 0.085, 0.072],
    modelUrl: '/models/robot_arm_3dof.glb',
    pins: [
      { id: 'VCC', label: 'VCC', localPos: [-0.015, 0.006, 0.034], role: 'passive' },
      { id: 'GND', label: 'GND', localPos: [-0.010, 0.006, 0.034], role: 'passive' },
      { id: 'BASE', label: 'BASE', localPos: [-0.005, 0.006, 0.034], role: 'passive' },
      { id: 'SHOULDER', label: 'OMBRO', localPos: [0.000, 0.006, 0.034], role: 'passive' },
      { id: 'ELBOW', label: 'COTOV.', localPos: [0.005, 0.006, 0.034], role: 'passive' },
      { id: 'GRIP', label: 'GARRA', localPos: [0.010, 0.006, 0.034], role: 'passive' },
      { id: 'TOUCH', label: 'TOQUE', localPos: [0.015, 0.006, 0.034], role: 'passive' },
    ],
  },
  ...PHASE_B_COMPONENTS,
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
