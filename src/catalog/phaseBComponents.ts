import type { ComponentDefinition, PinDefinition } from './components';

export type PhaseBComponentType =
  // B1 — Displays & addressable LEDs
  | 'max7219_matrix'
  | 'seven_seg_1'
  | 'seven_seg_4'
  | 'tm1637_display'
  | 'lcd_20x4'
  | 'tft_ili9341'
  // B2 — Classic kit & IoT sensors
  | 'dht11'
  | 'ds18b20'
  | 'bme280'
  | 'pir_sensor'
  | 'mq2_gas'
  | 'soil_moisture'
  | 'rfid_mfrc522'
  | 'hx711_loadcell'
  // B3 — Workbench inputs & actuators
  | 'joystick'
  | 'rotary_encoder'
  | 'dip_switch_8'
  | 'relay_2ch'
  | 'tb6612fng'
  | 'dc_motor'
  // B4a — Digital logic & 3.3V regulator
  | 'ic_74hc595'
  | 'ic_74hc165'
  | 'ic_74hc00'
  | 'ic_74hc04'
  | 'ic_74hc08'
  | 'ic_74hc32'
  | 'ic_74hc86'
  | 'regulator_ams1117'
  // B4b — Transient analog & discrete semiconductors
  | 'capacitor'
  | 'transistor_npn'
  | 'transistor_pnp'
  | 'mosfet_n'
  | 'ic_555'
  | 'opamp_lm358';

export type NeoPixelLayout = 'single' | 'ring_8' | 'ring_12' | 'ring_16' | 'strip_8' | 'matrix_4x4';

function rowPins(
  names: string[],
  z: number,
  y: number,
  pitch = 0.00254,
  roles?: Record<string, PinDefinition['role']>,
): PinDefinition[] {
  const half = ((names.length - 1) * pitch) / 2;
  return names.map((id, idx) => ({
    id,
    label: id,
    localPos: [Number((-half + idx * pitch).toFixed(5)), y, z],
    role: roles?.[id] ?? 'passive',
  }));
}

function dipPins(topNames: string[], botNames: string[], pitch = 0.00254): PinDefinition[] {
  const halfX = ((Math.max(topNames.length, botNames.length) - 1) * pitch) / 2;
  const out: PinDefinition[] = [];
  botNames.forEach((id, idx) => {
    out.push({
      id,
      label: id,
      localPos: [Number((-halfX + idx * pitch).toFixed(5)), 0.003, 0.0038],
      role: 'passive',
    });
  });
  topNames.forEach((id, idx) => {
    out.push({
      id,
      label: id,
      localPos: [Number((halfX - idx * pitch).toFixed(5)), 0.003, -0.0038],
      role: 'passive',
    });
  });
  return out;
}

export const PHASE_B_COMPONENTS: Record<PhaseBComponentType, ComponentDefinition> = {
  // ---- B1: Displays & Addressable LEDs ----
  max7219_matrix: {
    type: 'max7219_matrix',
    name: 'Matriz LED 8×8 MAX7219 (SPI)',
    category: 'output',
    description: 'Matriz 8×8 LEDs controlada por SPI (MAX7219, encadeável via DOUT) com brilho ajustável.',
    size: [0.036, 0.012, 0.036],
    modelUrl: '/models/max7219_matrix.glb',
    pins: [
      ...rowPins(['VCC', 'GND', 'DIN', 'CS', 'CLK'], 0.016, 0.004),
      ...rowPins(['DOUT'], -0.016, 0.004),
    ],
  },
  seven_seg_1: {
    type: 'seven_seg_1',
    name: 'Display 7 Segmentos (1 Dígito)',
    category: 'output',
    description: 'Display LED de 7 segmentos cátodo comum (A–G, DP, COM) acionável por GPIO ou 74HC595.',
    size: [0.016, 0.010, 0.022],
    modelUrl: '/models/seven_seg_1.glb',
    pins: [
      ...rowPins(['E', 'D', 'COM', 'C', 'DP'], 0.009, 0.004),
      ...rowPins(['G', 'F', 'A', 'B'], -0.009, 0.004),
    ],
  },
  seven_seg_4: {
    type: 'seven_seg_4',
    name: 'Display 7 Segmentos (4 Dígitos)',
    category: 'output',
    description: 'Display 4 dígitos multiplexado (A–G, DP + seletores D1–D4 ativos em LOW).',
    size: [0.052, 0.010, 0.022],
    modelUrl: '/models/seven_seg_4.glb',
    pins: [
      ...rowPins(['E', 'D', 'DP', 'C', 'G', 'D4'], 0.009, 0.004, 0.005),
      ...rowPins(['D1', 'A', 'F', 'D2', 'D3', 'B'], -0.009, 0.004, 0.005),
    ],
  },
  tm1637_display: {
    type: 'tm1637_display',
    name: 'Display 4 Dígitos TM1637 (4 Fios)',
    category: 'output',
    description: 'Módulo 7 segmentos 4 dígitos com controlador serial 2 fios TM1637 (CLK, DIO, VCC, GND).',
    size: [0.046, 0.011, 0.024],
    modelUrl: '/models/tm1637_display.glb',
    pins: rowPins(['CLK', 'DIO', 'VCC', 'GND'], 0.010, 0.004),
  },
  lcd_20x4: {
    type: 'lcd_20x4',
    name: 'Display LCD 20×4 (I2C)',
    category: 'output',
    description: 'LCD alfanumérico 20 colunas × 4 linhas com mochila I2C PCF8574 (0x27) em 3D.',
    size: [0.098, 0.015, 0.060],
    modelUrl: '/models/lcd_20x4.glb',
    pins: [
      { id: 'GND', label: 'GND', localPos: [-0.046, 0.006, -0.009], role: 'passive' },
      { id: 'VCC', label: 'VCC', localPos: [-0.046, 0.006, -0.003], role: 'passive' },
      { id: 'SDA', label: 'SDA', localPos: [-0.046, 0.006, 0.003], role: 'passive' },
      { id: 'SCL', label: 'SCL', localPos: [-0.046, 0.006, 0.009], role: 'passive' },
    ],
  },
  tft_ili9341: {
    type: 'tft_ili9341',
    name: 'Display TFT Colorido SPI (ILI9341)',
    category: 'output',
    description: 'Tela colorida SPI 2.4" ILI9341 para ESP32/Pico/RPi com framebuffer RGB ao vivo.',
    size: [0.068, 0.011, 0.048],
    modelUrl: '/models/tft_ili9341.glb',
    pins: rowPins(['VCC', 'GND', 'CS', 'RST', 'DC', 'MOSI', 'SCK', 'MISO'], 0.022, 0.004),
  },

  // ---- B2: Classic Kit & IoT Sensors ----
  dht11: {
    type: 'dht11',
    name: 'Sensor DHT11 (Temp/Umid)',
    category: 'sensor',
    description: 'Variante econômica de precisão inteira (0..50°C, 20..90%) do sensor 1-wire DHT.',
    size: [0.016, 0.012, 0.020],
    modelUrl: '/models/dht11.glb',
    pins: rowPins(['VCC', 'DATA', 'GND'], 0.009, 0.004),
  },
  ds18b20: {
    type: 'ds18b20',
    name: 'Sensor Temperatura DS18B20 (One-Wire)',
    category: 'sensor',
    description: 'Termômetro digital One-Wire (-55..125°C) em encapsulamento TO-92.',
    size: [0.010, 0.014, 0.008],
    modelUrl: '/models/ds18b20.glb',
    pins: rowPins(['GND', 'DQ', 'VCC'], 0.002, 0.003, 0.00254),
  },
  bme280: {
    type: 'bme280',
    name: 'Sensor BME280 / BMP280 (I2C)',
    category: 'sensor',
    description: 'Sensor I2C (0x76) de pressão atmosférica (300..1100 hPa), temperatura e umidade.',
    size: [0.016, 0.006, 0.018],
    modelUrl: '/models/bme280.glb',
    pins: rowPins(['VCC', 'GND', 'SCL', 'SDA'], 0.007, 0.003),
  },
  pir_sensor: {
    type: 'pir_sensor',
    name: 'Sensor de Movimento PIR (HC-SR501)',
    category: 'sensor',
    description: 'Detector infravermelho passivo de movimento. Aciona OUT em HIGH (3.3V) ao detectar presença.',
    size: [0.032, 0.018, 0.026],
    modelUrl: '/models/pir_sensor.glb',
    pins: rowPins(['VCC', 'OUT', 'GND'], 0.011, 0.004),
  },
  mq2_gas: {
    type: 'mq2_gas',
    name: 'Sensor de Gás / Fumaça MQ-2',
    category: 'sensor',
    description: 'Módulo detector de GLP/fumaça com saída analógica AO e alerta digital DO.',
    size: [0.032, 0.018, 0.022],
    modelUrl: '/models/mq2_gas.glb',
    pins: rowPins(['VCC', 'GND', 'DO', 'AO'], 0.009, 0.004),
  },
  soil_moisture: {
    type: 'soil_moisture',
    name: 'Sensor de Umidade de Solo',
    category: 'sensor',
    description: 'Sonda capacitiva/resistiva de umidade de solo com saída analógica AO e digital DO.',
    size: [0.024, 0.007, 0.052],
    modelUrl: '/models/soil_moisture.glb',
    pins: rowPins(['VCC', 'GND', 'DO', 'AO'], -0.023, 0.004),
  },
  rfid_mfrc522: {
    type: 'rfid_mfrc522',
    name: 'Leitor RFID MFRC522 (SPI)',
    category: 'sensor',
    description: 'Leitor RFID 13.56 MHz SPI com cartão/tag virtual clicável para aproximação em 3D.',
    size: [0.042, 0.007, 0.056],
    modelUrl: '/models/rfid_mfrc522.glb',
    pins: rowPins(['3V3', 'RST', 'GND', 'MISO', 'MOSI', 'SCK', 'CS'], 0.025, 0.004),
  },
  hx711_loadcell: {
    type: 'hx711_loadcell',
    name: 'HX711 + Célula de Carga (Peso)',
    category: 'sensor',
    description: 'Amplificador ADC 24-bit HX711 + célula de carga com controle de peso em gramas (0..5000g).',
    size: [0.046, 0.012, 0.026],
    modelUrl: '/models/hx711_loadcell.glb',
    pins: rowPins(['VCC', 'GND', 'DT', 'SCK'], 0.011, 0.004),
  },

  // ---- B3: Workbench Inputs & Actuators ----
  joystick: {
    type: 'joystick',
    name: 'Joystick Analógico (2 Eixos + SW)',
    category: 'input',
    description: 'Joystick XY com saídas analógicas VRX/VRY e botão central clicável (SW).',
    size: [0.032, 0.026, 0.038],
    modelUrl: '/models/joystick.glb',
    pins: rowPins(['GND', 'VCC', 'VRX', 'VRY', 'SW'], 0.017, 0.004),
  },
  rotary_encoder: {
    type: 'rotary_encoder',
    name: 'Encoder Rotativo (KY-040)',
    category: 'input',
    description: 'Encoder incremental em quadratura (CLK/DT) com detent e botão integrado (SW).',
    size: [0.024, 0.022, 0.030],
    modelUrl: '/models/rotary_encoder.glb',
    pins: rowPins(['GND', 'VCC', 'SW', 'DT', 'CLK'], 0.013, 0.004),
  },
  dip_switch_8: {
    type: 'dip_switch_8',
    name: 'DIP Switch (8 Chaves)',
    category: 'input',
    description: 'Banco com 8 microchaves independentes (A1–A8 ↔ B1–B8) para entradas digitais.',
    size: [0.026, 0.009, 0.012],
    modelUrl: '/models/dip_switch_8.glb',
    pins: [
      ...rowPins(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'], -0.0045, 0.004, 0.00254),
      ...rowPins(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'], 0.0045, 0.004, 0.00254),
    ],
  },
  relay_2ch: {
    type: 'relay_2ch',
    name: 'Módulo Relé 2 Canais (5V)',
    category: 'output',
    description: 'Dois relés SPDT independentes (IN1/IN2) com comutação real COM↔NO/NC e animação de armadura.',
    size: [0.052, 0.019, 0.042],
    modelUrl: '/models/relay_2ch.glb',
    pins: [
      ...rowPins(['VCC', 'IN1', 'IN2', 'GND'], 0.019, 0.004),
      ...rowPins(['NO1', 'COM1', 'NC1', 'NO2', 'COM2', 'NC2'], -0.019, 0.006, 0.005),
    ],
  },
  tb6612fng: {
    type: 'tb6612fng',
    name: 'Ponte H TB6612FNG (MOSFET)',
    category: 'robotics',
    description: 'Driver duplo MOSFET de alta eficiência (PWMA/B, AIN/BIN, STBY) com baixa queda de tensão.',
    size: [0.024, 0.007, 0.026],
    modelUrl: '/models/tb6612fng.glb',
    pins: [
      ...rowPins(['VM', 'VCC', 'GND', 'AO1', 'AO2', 'BO2', 'BO1'], -0.010, 0.004, 0.00254),
      ...rowPins(['PWMA', 'AIN2', 'AIN1', 'STBY', 'BIN1', 'BIN2', 'PWMB'], 0.010, 0.004, 0.00254),
    ],
  },
  dc_motor: {
    type: 'dc_motor',
    name: 'Motor DC com Caixa de Redução',
    category: 'robotics',
    description: 'Motor DC avulso para bancada com eixo giratório proporcional à tensão nos terminais M+/M-.',
    size: [0.056, 0.022, 0.024],
    modelUrl: '/models/dc_motor.glb',
    pins: [
      { id: 'M+', label: 'M+', localPos: [-0.025, 0.010, -0.004], role: 'passive' },
      { id: 'M-', label: 'M-', localPos: [-0.025, 0.010, 0.004], role: 'passive' },
    ],
  },

  // ---- B4a: Digital Logic & 3.3V Regulator ----
  ic_74hc595: {
    type: 'ic_74hc595',
    name: '74HC595 (Shift Register Saída)',
    category: 'prototyping',
    description: 'Registrador de deslocamento 8-bit serial→paralelo (DS, SHCP, STCP, OE, MR → Q0–Q7, Q7S).',
    size: [0.024, 0.007, 0.010],
    modelUrl: '/models/ic_74hc595.glb',
    pins: dipPins(
      ['VCC', 'Q0', 'DS', 'OE', 'STCP', 'SHCP', 'MR', 'Q7S'],
      ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'GND'],
    ),
  },
  ic_74hc165: {
    type: 'ic_74hc165',
    name: '74HC165 (Shift Register Entrada)',
    category: 'prototyping',
    description: 'Registrador de deslocamento 8-bit paralelo→serial (PL, CP, CE, D0–D7 → Q7).',
    size: [0.024, 0.007, 0.010],
    modelUrl: '/models/ic_74hc165.glb',
    pins: dipPins(
      ['VCC', 'CE', 'D3', 'D2', 'D1', 'D0', 'Q7', 'DS'],
      ['PL', 'CP', 'D4', 'D5', 'D6', 'D7', 'QH_', 'GND'],
    ),
  },
  ic_74hc00: {
    type: 'ic_74hc00',
    name: '74HC00 (Portas NAND)',
    category: 'prototyping',
    description: 'CI lógico CMOS com portas NAND de 2 entradas (1A/1B→1Y, 2A/2B→2Y).',
    size: [0.020, 0.007, 0.010],
    modelUrl: '/models/ic_74hc00.glb',
    pins: dipPins(['VCC', '2B', '2A', '2Y'], ['1A', '1B', '1Y', 'GND']),
  },
  ic_74hc04: {
    type: 'ic_74hc04',
    name: '74HC04 (Inversor NOT)',
    category: 'prototyping',
    description: 'CI lógico CMOS com inversores NOT (1A→1Y, 2A→2Y, 3A→3Y).',
    size: [0.020, 0.007, 0.010],
    modelUrl: '/models/ic_74hc04.glb',
    pins: dipPins(['VCC', '3A', '3Y', '2Y'], ['1A', '1Y', '2A', 'GND']),
  },
  ic_74hc08: {
    type: 'ic_74hc08',
    name: '74HC08 (Portas AND)',
    category: 'prototyping',
    description: 'CI lógico CMOS com portas AND de 2 entradas (1A/1B→1Y, 2A/2B→2Y).',
    size: [0.020, 0.007, 0.010],
    modelUrl: '/models/ic_74hc08.glb',
    pins: dipPins(['VCC', '2B', '2A', '2Y'], ['1A', '1B', '1Y', 'GND']),
  },
  ic_74hc32: {
    type: 'ic_74hc32',
    name: '74HC32 (Portas OR)',
    category: 'prototyping',
    description: 'CI lógico CMOS com portas OR de 2 entradas (1A/1B→1Y, 2A/2B→2Y).',
    size: [0.020, 0.007, 0.010],
    modelUrl: '/models/ic_74hc32.glb',
    pins: dipPins(['VCC', '2B', '2A', '2Y'], ['1A', '1B', '1Y', 'GND']),
  },
  ic_74hc86: {
    type: 'ic_74hc86',
    name: '74HC86 (Portas XOR)',
    category: 'prototyping',
    description: 'CI lógico CMOS com portas XOR de 2 entradas (1A/1B→1Y, 2A/2B→2Y).',
    size: [0.020, 0.007, 0.010],
    modelUrl: '/models/ic_74hc86.glb',
    pins: dipPins(['VCC', '2B', '2A', '2Y'], ['1A', '1B', '1Y', 'GND']),
  },
  regulator_ams1117: {
    type: 'regulator_ams1117',
    name: 'Regulador AMS1117 (3.3V)',
    category: 'power',
    description: 'Regulador linear LDO 3.3V (até 800 mA) integrado ao orçamento de energia e modelo térmico RC.',
    size: [0.014, 0.006, 0.012],
    modelUrl: '/models/regulator_ams1117.glb',
    pins: rowPins(['GND', 'VOUT', 'VIN'], 0.004, 0.003, 0.00254),
  },

  // ---- B4b: Transient Analog & Discrete Semiconductors ----
  capacitor: {
    type: 'capacitor',
    name: 'Capacitor (Eletrolítico / Cerâmico)',
    category: 'prototyping',
    description: 'Capacitor com integração transiente RC no tempo e alerta de polaridade invertida no modo eletrolítico.',
    size: [0.010, 0.016, 0.010],
    modelUrl: '/models/capacitor.glb',
    pins: [
      { id: 'P1', label: '+', localPos: [-0.0025, 0.004, 0], role: 'passive' },
      { id: 'P2', label: '-', localPos: [0.0025, 0.004, 0], role: 'passive' },
    ],
  },
  transistor_npn: {
    type: 'transistor_npn',
    name: 'Transistor NPN (2N2222)',
    category: 'prototyping',
    description: 'Transistor bipolar NPN (B, C, E) para chaveamento e amplificação de carga.',
    size: [0.009, 0.012, 0.007],
    modelUrl: '/models/transistor_npn.glb',
    pins: rowPins(['E', 'B', 'C'], 0.001, 0.003, 0.00254),
  },
  transistor_pnp: {
    type: 'transistor_pnp',
    name: 'Transistor PNP (2N2907)',
    category: 'prototyping',
    description: 'Transistor bipolar PNP (B, C, E) para chaveamento high-side.',
    size: [0.009, 0.012, 0.007],
    modelUrl: '/models/transistor_pnp.glb',
    pins: rowPins(['E', 'B', 'C'], 0.001, 0.003, 0.00254),
  },
  mosfet_n: {
    type: 'mosfet_n',
    name: 'MOSFET Canal N (IRLZ44N)',
    category: 'prototyping',
    description: 'MOSFET de potência canal N (G, D, S) com baixa resistência Rds(on) e acionamento lógico.',
    size: [0.011, 0.018, 0.006],
    modelUrl: '/models/mosfet_n.glb',
    pins: rowPins(['G', 'D', 'S'], 0.001, 0.004, 0.00254),
  },
  ic_555: {
    type: 'ic_555',
    name: 'Temporizador CI 555 (NE555)',
    category: 'prototyping',
    description: 'Temporizador clássico 8 pinos (astável/monoestável) integrado ao solver transiente RC.',
    size: [0.014, 0.007, 0.010],
    modelUrl: '/models/ic_555.glb',
    pins: dipPins(['VCC', 'DISCH', 'THRES', 'CTRL'], ['GND', 'TRIG', 'OUT', 'RESET']),
  },
  opamp_lm358: {
    type: 'opamp_lm358',
    name: 'Op-Amp LM358',
    category: 'prototyping',
    description: 'Amplificador operacional / comparador LM358 (IN+, IN-, OUT, VCC, GND).',
    size: [0.014, 0.007, 0.010],
    modelUrl: '/models/opamp_lm358.glb',
    pins: dipPins(['VCC', 'NC1', 'NC2', 'NC3'], ['OUT', 'IN-', 'IN+', 'GND']),
  },
};
