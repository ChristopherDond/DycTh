export interface McuPinDrive {
  outputActive: boolean;
  high: boolean;
  voltage: number; // average voltage (duty * vLogic)
  duty: number; // 0..1
  pulseWidthUs: number; // latest measured high pulse width in us
  freqHz: number; // approximate toggle frequency
}

export interface CircuitFault {
  id: string;
  severity: 'error' | 'warning';
  kind:
    | 'short_circuit'
    | 'overvoltage'
    | 'led_overcurrent'
    | 'pin_overcurrent'
    | 'reverse_polarity'
    | 'power_overload'
    | 'overheating'
    | 'brownout';
  componentId?: string;
  message: string;
  explanation?: string;
  suggestedAction?: string;
  targets?: string[];
}

export interface PowerBudget {
  totalLoadMa: number;
  maxSupplyMa: number;
  overloaded: boolean;
  effectiveSupplyV?: number;
  brownout?: boolean;
}

export interface LedVisualState {
  brightness: number; // 0..1
  currentMa: number;
  burnedOut: boolean;
}

export interface SolvedCircuit {
  faults: CircuitFault[];
  halted: boolean;
  netVoltages: Map<string, number>;
  ledStates: Record<string, LedVisualState>;
  servoAngles: Record<string, number>; // 0..180 degrees
  buzzerFreqs: Record<string, number>; // Hz (0 = silent)
  /** Maps MCU componentId -> pinId -> input voltage / digital high */
  mcuInputs: Record<string, Record<string, { voltage: number; high: boolean }>>;
  /** Dynamic binding for robot chassis if present */
  robotBindings: {
    chassisId?: string;
    mcuId?: string;
    supplyVoltage?: number;
    pins?: {
      in1?: string;
      in2?: string;
      ena?: string;
      in3?: string;
      in4?: string;
      enb?: string;
      encLA?: string;
      encLB?: string;
      encRA?: string;
      encRB?: string;
      contactL?: string;
      contactR?: string;
    };
  };
  /** Dynamic bindings for HC-SR04 sensors */
  hcsr04Bindings: Array<{
    sensorId: string;
    mcuId: string;
    trigPin: string;
    echoPin: string;
    powered: boolean;
  }>;
  /** Dynamic bindings for IR sensors */
  irBindings: Array<{
    sensorId: string;
    mcuId: string;
    outPin: string;
    powered: boolean;
  }>;
  /** Dynamic bindings for Servo actuators */
  servoBindings: Array<{
    servoId: string;
    mcuId: string;
    sigPin: string;
    powered: boolean;
  }>;
  /** Dynamic bindings for I2C devices (OLED SSD1306, MPU6050, LCD 16x2/20x4, BME280) */
  i2cBindings: Array<{
    deviceId: string;
    deviceType: 'oled_ssd1306' | 'mpu6050' | 'lcd_16x2' | 'lcd_20x4' | 'bme280';
    mcuId: string;
    address: number;
    powered: boolean;
  }>;
  /** Dynamic bindings for NeoPixel WS2812 strips/rings */
  neopixelBindings: Array<{
    stripId: string;
    mcuId: string;
    dinPin: string;
    powered: boolean;
  }>;
  /** Active relay coil states (true = energized COM->NO, false = COM->NC) */
  relayStates: Record<string, boolean>;
  /** Active 2-channel relay states per moduleId */
  relay2ChStates?: Record<string, [boolean, boolean]>;
  /** Standalone L298N H-bridge bindings */
  l298nBindings: Array<{
    moduleId: string;
    mcuId?: string;
    supplyVoltage: number;
    pins: Record<string, string>;
  }>;
  /** Dynamic bindings for SPI devices (MicroSD, nRF24L01, MAX7219, ILI9341, MFRC522) */
  spiBindings: Array<{
    deviceId: string;
    deviceType: 'microsd_module' | 'nrf24_radio' | 'max7219_matrix' | 'tft_ili9341' | 'rfid_mfrc522';
    mcuId: string;
    csPin: string;
    dcPin?: string;
    powered: boolean;
  }>;
  /** Live 7-segment bitmasks per display componentId (1 or 4 digits, bit0=A..bit6=G, bit7=DP) */
  sevenSegStates?: Record<string, number[]>;
  /** Standalone workbench DC motor normalized angular speed [-1..1] */
  dcMotorSpeeds?: Record<string, number>;
  /** Inter-board UART TX -> RX links between distinct MCUs */
  uartLinks: Array<{
    fromMcuId: string;
    fromTxPin: string;
    toMcuId: string;
    toRxPin: string;
  }>;
  /** Dynamic bindings for A4988 + NEMA 17 stepper motors */
  stepperBindings: Array<{
    driverId: string;
    motorId?: string;
    mcuId?: string;
    stepPin?: string;
    dirPin?: string;
    enPin?: string;
    powered: boolean;
  }>;
  /** Dynamic bindings for DHT22 ambient sensors */
  dht22Bindings: Array<{
    sensorId: string;
    mcuId: string;
    dataPin: string;
    temperatureC: number;
    humidityPct: number;
    powered: boolean;
  }>;
  /** Dynamic bindings & live joint angles for 3-DOF articulated robot arms */
  armAngles: Record<
    string,
    {
      baseDeg: number;
      shoulderDeg: number;
      elbowDeg: number;
      gripDeg: number;
      powered: boolean;
      touchMcuId?: string;
      touchPin?: string;
    }
  >;
  /** Estimated total load vs available supply current in mA */
  powerBudget: PowerBudget;
  /** Estimated instantaneous power dissipation (W) per componentId */
  componentPowerW: Record<string, number>;
}

export interface NodeMeasurement {
  nodeA: string;
  nodeB: string;
  voltageA: number | null;
  voltageB: number | null;
  voltageDiff: number | null;
  continuity: boolean;
  resistanceOhm: number | null;
}

export interface NetDriver {
  kind: '5v' | '3v3' | 'vbat' | 'gnd' | 'gpio' | 'pot_wiper';
  voltage: number;
  componentId: string;
  pinId: string;
  high?: boolean;
  maxCurrentMa?: number;
}

export interface StaticDriverGroup {
  kind: 'static';
  entries: Array<{ net: string; driver: NetDriver }>;
}

export interface McuDriverGroup {
  kind: 'mcu';
  compId: string;
  maxPinCurrentMa: number;
  entries: Array<
    | { isGpio: false; net: string; driver: NetDriver }
    | { isGpio: true; pinId: string; net: string }
  >;
}

export type DriverGroup = StaticDriverGroup | McuDriverGroup;

export interface McuCachedMeta {
  compIndex: number;
  compId: string;
  logicVoltage: number;
  overvoltagePins: Array<{ pinId: string; maxVoltage: number; net: string }>;
  inputPins: Array<{ pinId: string; net: string }>;
}
