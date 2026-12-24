import { COMPONENT_CATALOG, type ComponentType } from '../catalog/components';
import type { SimProject } from '../projects/projectStore';
import type { CodeLibraryExample } from '../sim/codeLibrary';
import type { CircuitFault } from '../sim/solver/types';
import type { TutorialDefinition } from '../tutorials/types';
import { getLocale, type Locale } from './index';

const COMPONENT_EN: Record<ComponentType, { name: string; description: string }> = {
  arduino_uno: {
    name: 'Arduino Uno (ATmega328P)',
    description: '8-bit 16 MHz AVR microcontroller (5V logic). Runs real .hex firmware via avr8js.',
  },
  arduino_nano: {
    name: 'Arduino Nano (ATmega328P)',
    description: 'Compact breadboard-mountable board (D0–D13, A0–A7, SPI/I2C/UART via avr8js).',
  },
  arduino_mega: {
    name: 'Arduino Mega 2560',
    description: 'ATmega2560 with D0–D53, A0–A15, 4 UARTs (TX0..TX3), SPI, and I2C via avr8js.',
  },
  rpi_pico: {
    name: 'Raspberry Pi Pico (RP2040)',
    description: 'Dual-core ARM Cortex-M0+ (3.3V logic). Runs real ARM binaries/UF2 via rp2040js.',
  },
  rpi_pico_w: {
    name: 'Raspberry Pi Pico W (Wi-Fi)',
    description: 'RP2040 + virtual CYW43 radio bridged to VirtualMqttBroker (3.3V, SPI/I2C/UART).',
  },
  esp32_devkit: {
    name: 'ESP32 DevKit v1',
    description: '3.3V IoT MCU running sketches compiled to WASM via @hdevlop/esp32-wasm.',
  },
  esp32_s3: {
    name: 'ESP32-S3 DevKitC',
    description: '3.3V ESP32-S3 with S3 pinout (I2C G8/G9, SPI G10–G13, RGB G48) + IoT MQTT/HTTP.',
  },
  rpi_sbc: {
    name: 'Raspberry Pi SBC (Python)',
    description: '40-pin header programmable in Python (gpiozero, RPi.GPIO, smbus2, spidev, serial, paho.mqtt).',
  },
  breadboard: {
    name: 'Breadboard 300 pts',
    description: '30-column matrix with internal a–e, f–j rows and + / − power rails.',
  },
  led: {
    name: 'LED 5mm',
    description: 'Brightness proportional to real current. Burns out (>35mA) without a limiting resistor!',
  },
  resistor: {
    name: 'Resistor',
    description: 'Limits electrical current in the circuit (default 220Ω).',
  },
  button: {
    name: 'Push Button',
    description: '3D clickable tactile switch. Closes electrical contact A ↔ B while pressed.',
  },
  potentiometer: {
    name: 'Potentiometer 10kΩ',
    description: 'Adjustable voltage divider (0..VCC) for analog ADC reading.',
  },
  buzzer: {
    name: 'Piezo Buzzer',
    description: 'Plays real audio via Web Audio at the frequency of digital/PWM pulses.',
  },
  servo: {
    name: 'Micro Servo SG90',
    description: 'Rotational actuator (0°–180°) controlled by PWM pulse width (500–2500µs).',
  },
  hcsr04: {
    name: 'Ultrasonic HC-SR04',
    description: 'Measures 3D distance via raycast and outputs a proportional ECHO pulse.',
  },
  ir_sensor: {
    name: 'IR Sensor TCRT5000',
    description: 'Detects black/white track contrast in the Line Follower arena.',
  },
  robot_chassis: {
    name: 'Robot Chassis + H-Bridge',
    description: '2WD/4WD/Tracked differential base (L298N + A/B encoders) connected to the 3D Arena.',
  },
  battery_5v: {
    name: '5V Power / Battery',
    description: 'Regulated 5V DC supply (up to 1000 mA) with short-circuit protection.',
  },
  battery_lipo: {
    name: 'LiPo Battery 2S/3S',
    description: '7.4V (2S) or 11.1V (3S) LiPo pack, up to 2000 mA. Use a 7805 regulator to power 5V MCUs!',
  },
  regulator_7805: {
    name: '7805 Voltage Regulator (5V)',
    description: 'TO-220 linear regulator: converts 6.5V–24V (IN) to regulated 5.0V (OUT, max 1000 mA).',
  },
  microsd_module: {
    name: 'MicroSD Module (SPI)',
    description: 'SPI MicroSD card reader with in-memory filesystem and block storage.',
  },
  nrf24_radio: {
    name: 'nRF24L01 Radio (SPI)',
    description: '2.4 GHz RF transceiver over SPI: exchanges packets between boards on the same RF channel.',
  },
  oled_ssd1306: {
    name: 'OLED Display SSD1306',
    description: '128×64 I2C display (address 0x3C) updated live in 3D.',
  },
  mpu6050: {
    name: 'MPU6050 IMU (I2C)',
    description: '6-axis accelerometer & gyroscope (address 0x68) coupled to 3D physics.',
  },
  ldr: {
    name: 'LDR Light Sensor',
    description: 'Analog photoresistor (0..VCC) controlled by ambient light level.',
  },
  neopixel: {
    name: 'NeoPixel 8× WS2812 Ring',
    description: '8 addressable RGB LEDs via single DIN pin (800 kHz / pixelsShow).',
  },
  relay_5v: {
    name: '5V Relay Module',
    description: 'SPDT electromechanical switch: toggles COM contact between NC and NO when energized.',
  },
  l298n_module: {
    name: 'L298N H-Bridge Module',
    description: 'Standalone dual DC motor driver for the workbench (IN1..IN4 + ENA/ENB).',
  },
  stepper_nema17: {
    name: 'NEMA 17 Stepper Motor',
    description: 'Bipolar 200 steps/rev motor (1.8°/step) driven by the A4988 stepper driver.',
  },
  a4988: {
    name: 'A4988 Stepper Driver',
    description: 'Microstepping driver for NEMA 17 via STEP, DIR, and EN (active LOW) pins.',
  },
  dht22: {
    name: 'DHT22 Sensor (Temp/Hum)',
    description: 'Environmental temperature (-40..80°C) and humidity (0..100%) sensor adjustable in the inspector.',
  },
  lcd_16x2: {
    name: 'LCD 16×2 Display (I2C)',
    description: '16×2 alphanumeric LCD with PCF8574 I2C backpack (address 0x27) rendered in 3D.',
  },
  keypad_4x4: {
    name: '4×4 Matrix Keypad',
    description: '3D clickable matrix keypad (R1–R4 × C1–C4). Closes electrical contact on the pressed key.',
  },
  robot_arm_3dof: {
    name: '3-DOF Robotic Arm + Gripper',
    description: 'Rapier3D articulated arm (Base, Shoulder, Elbow, Gripper) controlled by servo PWM signals.',
  },
  max7219_matrix: {
    name: 'MAX7219 8×8 LED Matrix (SPI)',
    description: 'Daisy-chainable SPI 8×8 LED matrix (MAX7219 DIN/CS/CLK/DOUT) with intensity control.',
  },
  seven_seg_1: {
    name: '7-Segment Display (1 Digit)',
    description: 'Common-cathode 1-digit 7-segment LED display (A–G, DP, COM) driven by GPIO or 74HC595.',
  },
  seven_seg_4: {
    name: '7-Segment Display (4 Digits)',
    description: 'Multiplexed 4-digit 7-segment display (A–G, DP + active-LOW digit selectors D1–D4).',
  },
  tm1637_display: {
    name: 'TM1637 4-Digit Display (4-Wire)',
    description: '4-digit 7-segment module with 2-wire TM1637 serial controller (CLK, DIO, VCC, GND).',
  },
  lcd_20x4: {
    name: 'LCD 20×4 Display (I2C)',
    description: '20-column × 4-row alphanumeric LCD with PCF8574 I2C backpack (0x27) rendered in 3D.',
  },
  tft_ili9341: {
    name: 'Color SPI TFT Display (ILI9341)',
    description: '2.4" SPI color TFT screen (ILI9341) for ESP32/Pico/RPi with live RGB framebuffer.',
  },
  dht11: {
    name: 'DHT11 Sensor (Temp/Hum)',
    description: 'Integer-precision variant (0..50°C, 20..90%) of the 1-wire DHT environmental sensor.',
  },
  ds18b20: {
    name: 'DS18B20 Temperature Sensor (One-Wire)',
    description: 'Digital One-Wire thermometer (-55..125°C) in a TO-92 package.',
  },
  bme280: {
    name: 'BME280 / BMP280 Sensor (I2C)',
    description: 'I2C (0x76) barometric pressure (300..1100 hPa), temperature, and humidity sensor.',
  },
  pir_sensor: {
    name: 'PIR Motion Sensor (HC-SR501)',
    description: 'Passive infrared motion detector. Drives OUT HIGH (3.3V) when presence is detected.',
  },
  mq2_gas: {
    name: 'MQ-2 Gas / Smoke Sensor',
    description: 'Combustible gas and smoke detector with analog AO output and digital DO threshold.',
  },
  soil_moisture: {
    name: 'Soil Moisture Sensor',
    description: 'Capacitive/resistive soil moisture probe with analog AO and digital DO outputs.',
  },
  rfid_mfrc522: {
    name: 'RFID Reader MFRC522 (SPI)',
    description: '13.56 MHz SPI RFID reader with clickable virtual card/tag proximity in 3D.',
  },
  hx711_loadcell: {
    name: 'HX711 + Load Cell (Weight)',
    description: '24-bit HX711 bridge ADC + load cell with adjustable weight in grams (0..5000g).',
  },
  joystick: {
    name: 'Analog Joystick (2-Axis + SW)',
    description: '2-axis analog XY joystick (VRX/VRY) with clickable center push button (SW).',
  },
  rotary_encoder: {
    name: 'Rotary Encoder (KY-040)',
    description: 'Quadrature incremental rotary encoder (CLK/DT) with detent steps and push switch (SW).',
  },
  dip_switch_8: {
    name: '8-Way DIP Switch',
    description: '8 independent micro-switches (A1–A8 ↔ B1–B8) for digital configuration inputs.',
  },
  relay_2ch: {
    name: '2-Channel Relay Module (5V)',
    description: 'Dual independent SPDT relays (IN1/IN2) with real COM↔NO/NC switching and armature animation.',
  },
  tb6612fng: {
    name: 'TB6612FNG H-Bridge (MOSFET)',
    description: 'High-efficiency dual MOSFET motor driver (PWMA/B, AIN/BIN, STBY) with low voltage drop.',
  },
  dc_motor: {
    name: 'Geared DC Motor',
    description: 'Standalone workbench DC gearmotor with shaft rotation proportional to M+/M- voltage.',
  },
  ic_74hc595: {
    name: '74HC595 (Output Shift Register)',
    description: '8-bit serial-in parallel-out shift register (DS, SHCP, STCP, OE, MR → Q0–Q7, Q7S).',
  },
  ic_74hc165: {
    name: '74HC165 (Input Shift Register)',
    description: '8-bit parallel-in serial-out shift register (PL, CP, CE, D0–D7 → Q7).',
  },
  ic_74hc00: {
    name: '74HC00 (NAND Gates)',
    description: 'CMOS logic IC with 2-input NAND gates (1A/1B→1Y, 2A/2B→2Y).',
  },
  ic_74hc04: {
    name: '74HC04 (NOT Inverters)',
    description: 'CMOS logic IC with NOT inverters (1A→1Y, 2A→2Y, 3A→3Y).',
  },
  ic_74hc08: {
    name: '74HC08 (AND Gates)',
    description: 'CMOS logic IC with 2-input AND gates (1A/1B→1Y, 2A/2B→2Y).',
  },
  ic_74hc32: {
    name: '74HC32 (OR Gates)',
    description: 'CMOS logic IC with 2-input OR gates (1A/1B→1Y, 2A/2B→2Y).',
  },
  ic_74hc86: {
    name: '74HC86 (XOR Gates)',
    description: 'CMOS logic IC with 2-input XOR gates (1A/1B→1Y, 2A/2B→2Y).',
  },
  regulator_ams1117: {
    name: 'AMS1117 Regulator (3.3V)',
    description: '3.3V linear LDO regulator (up to 800 mA) integrated into the power budget and RC thermal model.',
  },
  capacitor: {
    name: 'Capacitor (Electrolytic / Ceramic)',
    description: 'Time-domain RC transient capacitor with reverse-polarity fault alert in electrolytic mode.',
  },
  transistor_npn: {
    name: 'NPN Transistor (2N2222)',
    description: 'NPN bipolar junction transistor (B, C, E) for load switching and amplification.',
  },
  transistor_pnp: {
    name: 'PNP Transistor (2N2907)',
    description: 'PNP bipolar junction transistor (B, C, E) for high-side switching.',
  },
  mosfet_n: {
    name: 'N-Channel MOSFET (IRLZ44N)',
    description: 'Logic-level N-channel power MOSFET (G, D, S) with low Rds(on).',
  },
  ic_555: {
    name: '555 Timer IC (NE555)',
    description: 'Classic 8-pin astable/monostable timer IC coupled to the RC transient solver.',
  },
  opamp_lm358: {
    name: 'LM358 Op-Amp',
    description: 'Operational amplifier / comparator IC (IN+, IN-, OUT, VCC, GND).',
  },
};

export function getComponentName(type: ComponentType, locale: Locale = getLocale()): string {
  return locale === 'en' ? COMPONENT_EN[type].name : COMPONENT_CATALOG[type].name;
}

export function getComponentDescription(type: ComponentType, locale: Locale = getLocale()): string {
  return locale === 'en' ? COMPONENT_EN[type].description : COMPONENT_CATALOG[type].description;
}

const BUILTIN_PROJECT_EN: Record<string, { name: string; description: string }> = {
  'blank-workbench': {
    name: 'Empty Workbench — New Project',
    description: 'Clean 3D workbench to build circuits and robots from scratch.',
  },
  'uno-breadboard-led': {
    name: 'Arduino Uno: LED + Resistor on Breadboard',
    description: 'Classic circuit on the 3D breadboard. Try removing the resistor to see overcurrent protection!',
  },
  'uno-interactive-lab': {
    name: 'Arduino Uno: Button + Potentiometer + Servo + Buzzer',
    description: 'Click the 3D Button to sound the Buzzer/LED; turn the Potentiometer to move the Servo arm.',
  },
  'uno-obstacle-robot': {
    name: '3D Robot: Obstacle Avoidance (HC-SR04)',
    description: 'Arduino Uno wired to the L298N Chassis and HC-SR04 ultrasonic sensor running in the Rapier3D Arena.',
  },
  'uno-line-robot': {
    name: '3D Robot: Line Follower (2× IR)',
    description: 'Arduino Uno wired to the L298N Chassis and 2 IR sensors (A0/A1) following the black track.',
  },
  'uno-docking-robot': {
    name: '3D Robot: Docking Station (Smooth Track + 2× Contact)',
    description: 'Line follower (2× IR) approaching a docking station with 2 contact sensors (Left/Right) over a low-friction smooth surface (μ=0.06).',
  },
  'uno-mobile-manipulator': {
    name: '3D Robot: Mobile Manipulator (Rover + 3-DOF Arm + Bumper)',
    description: '4WD chassis with roof-mounted 3-DOF arm (TOUCH pin on D12), front sonar, and physical front bumper switch (A2).',
  },
  'uno-servo-elevator': {
    name: '3D Robot: Modular Linear Elevator (Servo + Prismatic Joint)',
    description: 'Modular robot assembly with a fixed tower and prismatic lift carriage driven by the D9 servo via the A0 potentiometer.',
  },
  'uno-interactive-arena': {
    name: '3D Robot: Interactive Arena (Pressure Plate, Hinged Gate & Conveyor)',
    description: '4WD rover in an arena with a floor pressure plate linked to a hinged gate, conveyor belt, and weighted crates.',
  },
  'pico-gpio-lab': {
    name: 'Raspberry Pi Pico: Button GP14 → LED GP15 (RP2040)',
    description: 'Real ARM Cortex-M0+ via rp2040js! Press the 3D button on GP14 to light up the LED on GP15.',
  },
  'esp32-wasm-lab': {
    name: 'ESP32 DevKit: Potentiometer G34 → PWM G4 + Buzzer G25',
    description: 'Real ESP32 via @hdevlop/esp32-wasm! Turn the Potentiometer > 50% to trigger the Buzzer and LED.',
  },
  'multi-iot-gateway': {
    name: 'Multi-Board IoT Gateway (RPi Python + ESP32 + Nano)',
    description: 'Raspberry Pi SBC (multi-file Python) exchanging UART data with ESP32 + I2C 16×2 LCD and an Arduino Nano node.',
  },
  'multi-robotic-cell': {
    name: '3-DOF Robotic Cell (Mega 2560 + Arm + NEMA 17 + LiPo)',
    description: 'Arduino Mega 2560 driving a 3-DOF Arm and NEMA 17/A4988 powered by 7.4V LiPo + 7805 Regulator, I2C OLED, and 4×4 Keypad.',
  },
  'multi-rf-datalogger': {
    name: '2.4GHz RF Network + MicroSD (RPi Python + Pico W + 2× nRF24)',
    description: 'Raspberry Pi SBC transmitting packets via nRF24L01 (SPI) and logging to MicroSD while Raspberry Pi Pico W receives on the same RF channel.',
  },
};

export function getLocalizedProjectMeta(
  project: Pick<SimProject, 'id' | 'name' | 'description'>,
  locale: Locale = getLocale(),
): { name: string; description: string } {
  if (locale === 'en' && BUILTIN_PROJECT_EN[project.id]) {
    return BUILTIN_PROJECT_EN[project.id];
  }
  return { name: project.name, description: project.description };
}

const PRESET_NAME_EN: Record<string, string> = {
  'uno-blink': 'Uno Blink (LED D13)',
  'uno-interactive': 'Uno Interactive (Pot A0→Servo D9, Button D2→Buzzer D8)',
  'obstacle-avoider': 'Obstacle Avoider (HC-SR04)',
  'line-follower': 'Line Follower (2× IR A0/A1)',
  'motor-test': 'Motor Test (Forward & Turn)',
  'uno-oled-i2c': 'Uno OLED SSD1306 (I2C A4/A5)',
  'pico-blink': 'Pico Blink GP15 & GP25',
  'pico-button-led': 'Pico Button GP14 → LED GP15',
  'esp32-blink': 'ESP32 Blink G2 & G4',
  'esp32-pot-buzzer': 'ESP32 Potentiometer G34 → PWM G4 + Buzzer G25',
  'rpi-py-blink-btn': 'Python: gpiozero LED (GPIO17) + Button (GPIO27)',
  'rpi-py-i2c': 'Python: I2C smbus2 (OLED 0x3C + MPU6050 0x68)',
  'rpi-py-spi': 'Python: spidev (nRF24L01 / MicroSD SPI)',
  'rpi-py-mqtt-uart': 'Python: MQTT Gateway + UART Serial (GPIO14/15)',
};

export function getPresetDisplayName(
  presetId: string,
  fallbackName: string,
  locale: Locale = getLocale(),
): string {
  if (locale === 'en' && PRESET_NAME_EN[presetId]) {
    return PRESET_NAME_EN[presetId];
  }
  return fallbackName;
}

interface TutorialTranslation {
  title: string;
  description: string;
  steps: Record<string, { title: string; instruction: string; hint: string }>;
}

const TUTORIALS_EN: Record<string, TutorialTranslation> = {
  'led-resistor': {
    title: '1. LED + Resistor on Breadboard',
    description: 'Build a basic circuit with Arduino Uno, breadboard, 220 Ω resistor, and LED without burning out the component.',
    steps: {
      'led-add-board': {
        title: 'Add Arduino and Breadboard',
        instruction: 'Add an Arduino Uno and a Breadboard to the workbench.',
        hint: 'Use the left palette under "Boards (MCU & SBC)" and "Breadboard & Power".',
      },
      'led-add-parts': {
        title: 'Add Resistor and LED',
        instruction: 'Add a Resistor (220 Ω) and an LED to the workbench.',
        hint: 'Click or drag Resistor and LED; you can snap them onto the breadboard.',
      },
      'led-verify-lit': {
        title: 'Run and Light LED Without Faults',
        instruction: 'Wire the circuit (D13 → Resistor → LED → GND) and click Play to see the LED light up without overcurrent.',
        hint: 'Without a series resistor, current exceeds 35 mA and the LED burns out.',
      },
    },
  },
  'button-input': {
    title: '2. Button Reading Digital Input',
    description: 'Connect a push button to digital pin D2 on the Arduino Uno and read presses in the simulation.',
    steps: {
      'btn-add': {
        title: 'Place Arduino and Button',
        instruction: 'Have an Arduino Uno and a Push Button on the workbench.',
        hint: 'Add "Push Button" from the "Inputs & Sensors" category.',
      },
      'btn-wire': {
        title: 'Connect Button to Pin D2',
        instruction: 'Wire pin A of the Push Button to pin D2 on the Arduino Uno.',
        hint: 'Click pin A on the Button and then pin D2 on the Arduino Uno.',
      },
      'btn-run': {
        title: 'Run Without Faults and Read Serial',
        instruction: 'Run the simulation and press the 3D button to observe the Serial output.',
        hint: 'Click "Base" if you want to load the starter circuit and firmware.',
      },
    },
  },
  'pot-servo': {
    title: '3. Potentiometer + SG90 Servo',
    description: 'Read an analog value on pin A0 with a potentiometer and control the angle of an SG90 Servo.',
    steps: {
      'pot-add': {
        title: 'Add Potentiometer and Servo',
        instruction: 'Add a Potentiometer and an SG90 Servo alongside the Arduino Uno.',
        hint: 'Potentiometer is under "Inputs & Sensors"; Servo is under "Outputs & Displays".',
      },
      'pot-wire': {
        title: 'Wire WIPER → A0 and SIG → D9',
        instruction: 'Connect WIPER of the Potentiometer to A0 and SIG of the Servo to D9.',
        hint: "Don't forget to power VCC (5V) and GND on both components.",
      },
      'pot-run': {
        title: 'Move the Servo Without Faults',
        instruction: 'Start the simulation and turn the potentiometer to move the servo arm.',
        hint: 'Check that the servo 5V and GND pins are properly wired.',
      },
    },
  },
  'hcsr04-buzzer': {
    title: '4. HC-SR04 Ultrasonic + Buzzer',
    description: 'Measure distance with the HC-SR04 ultrasonic sensor and trigger an audible alarm with a Buzzer.',
    steps: {
      'hc-add': {
        title: 'Add HC-SR04 and Buzzer',
        instruction: 'Place an Arduino Uno, an HC-SR04, and a Buzzer on the workbench.',
        hint: 'HC-SR04 is under "Inputs & Sensors"; Buzzer is under "Outputs & Displays".',
      },
      'hc-wire': {
        title: 'Connect TRIG and ECHO',
        instruction: 'Wire HC-SR04 TRIG to pin D9 and ECHO to pin D10 on the Arduino Uno.',
        hint: 'Also wire VCC to 5V and GND to GND.',
      },
      'hc-run': {
        title: 'Simulate Ultrasonic Reading',
        instruction: 'Wire the Buzzer (POS → D8, NEG → GND) and run the simulation without electrical faults.',
        hint: 'Use Serial.println("DIST") to watch readings in the Serial tab.',
      },
    },
  },
  'line-follower': {
    title: '5. First Line-Following Robot',
    description: 'Build a differential robot with 2 TCRT5000 infrared sensors and test it on the Line Follower track.',
    steps: {
      'lf-add': {
        title: 'Add Robot Chassis and 2× IR Sensors',
        instruction: 'Add an Arduino Uno, a Robot Chassis, and 2 TCRT5000 IR sensors.',
        hint: 'The Robot Chassis already includes a built-in L298N H-Bridge.',
      },
      'lf-wire': {
        title: 'Wire Chassis Motors',
        instruction: 'Connect Robot Chassis IN1 (D5) and IN2 (D6) to the Arduino Uno.',
        hint: 'Power the Chassis with VCC (5V or battery) and GND.',
      },
      'lf-run': {
        title: 'Run Simulation Without Faults',
        instruction: 'Switch to "Line Follower" mode and start the simulation with no circuit faults.',
        hint: 'The robot follows the black track automatically when both IR sensors are wired.',
      },
    },
  },
  'resistor-heating': {
    title: '6. Overheating Resistor (Thermodynamics)',
    description: 'Watch an undersized resistor heat up thermally and cool it down by enabling a heatsink.',
    steps: {
      'therm-add': {
        title: 'Add 5V Battery and Resistor',
        instruction: 'Add a 5V Power / Battery and a Resistor to the workbench.',
        hint: 'Both 5V Power / Battery and Resistor are under "Breadboard & Power".',
      },
      'therm-overheat': {
        title: 'Heat Resistor Above 125 °C',
        instruction:
          'Wire Battery VCC and GND to Resistor P1 and P2, select 47 Ω (or 22 Ω) on the Resistor card, and click Play until the overheating alert triggers.',
        hint: 'At 47 Ω with 5V, power is ~0.53 W (above 0.25 W), heating the resistor to ~142 °C.',
      },
      'therm-cool': {
        title: 'Cool Down With a Heatsink',
        instruction:
          'Select the Resistor, check the "Heatsink" option in the panel, and wait for the temperature to drop below 125 °C with no faults.',
        hint: 'The heatsink reduces R_th to 45%, lowering steady-state temperature from ~142 °C to ~78 °C.',
      },
    },
  },
};

export function localizeTutorial(
  tut: TutorialDefinition,
  locale: Locale = getLocale(),
): TutorialDefinition {
  if (locale !== 'en') return tut;
  const trTut = TUTORIALS_EN[tut.id];
  if (!trTut) return tut;
  return {
    ...tut,
    title: trTut.title,
    description: trTut.description,
    steps: tut.steps.map((step) => {
      const trStep = trTut.steps[step.id];
      return trStep ? { ...step, ...trStep } : step;
    }),
  };
}

const CODE_LIBRARY_EN: Record<string, { title: string; description: string; code: string }> = {
  'lib-avr-blink': {
    title: 'Annotated Blink (D13)',
    description: 'Blinks the LED on pin 13 with line-by-line comments.',
    code: [
      '// Annotated Blink for Arduino Uno / Nano / Mega',
      'void setup() {',
      '  pinMode(13, OUTPUT);   // Configure pin 13 as digital output',
      '  Serial.begin(9600);    // Start serial monitor at 9600 bps',
      '}',
      '',
      'void loop() {',
      '  digitalWrite(13, HIGH); // Turn LED ON (5V)',
      '  Serial.println("ON");   // Log state to serial monitor',
      '  delay(500);             // Wait 500 ms',
      '  digitalWrite(13, LOW);  // Turn LED OFF (0V)',
      '  Serial.println("OFF");',
      '  delay(500);',
      '}',
    ].join('\n'),
  },
  'lib-rp2040-blink': {
    title: 'Pico Blink & UART0 (GP15/GP25)',
    description: 'Toggles GP15 and onboard LED GP25 on the RP2040.',
    code: [
      '// Annotated Raspberry Pi Pico (RP2040) example',
      'void setup() {',
      '  pinMode(15, OUTPUT);   // External LED on GP15',
      '  pinMode(25, OUTPUT);   // Onboard LED on GP25',
      '  Serial1.begin(115200); // Default UART0',
      '}',
      '',
      'void loop() {',
      '  digitalWrite(15, HIGH); // Turn external LED ON',
      '  digitalWrite(25, HIGH); // Turn onboard LED ON',
      '  delay(400);             // 400 ms pause',
      '  digitalWrite(15, LOW);',
      '  digitalWrite(25, LOW);',
      '  delay(400);',
      '}',
    ].join('\n'),
  },
  'lib-esp32-blink': {
    title: 'ESP32 Annotated Blink (GPIO 2)',
    description: 'Toggles GPIO 2 on ESP32 / ESP32-S3.',
    code: [
      '// Annotated ESP32 example',
      'void setup() {',
      '  pinMode(2, OUTPUT);    // GPIO 2 as output',
      '  Serial.begin(115200);  // Start Serial at 115200 bps',
      '}',
      '',
      'void loop() {',
      '  digitalWrite(2, HIGH); // Logic HIGH (3.3V)',
      '  delay(500);',
      '  digitalWrite(2, LOW);  // Logic LOW (0V)',
      '  delay(500);',
      '}',
    ].join('\n'),
  },
  'lib-rpi-python': {
    title: 'RPi Python gpiozero (LED + Button)',
    description: 'Reads button on GPIO17 and drives LED on GPIO18 offline.',
    code: [
      '# Annotated Raspberry Pi SBC script (offline Python VM)',
      'from gpiozero import LED, Button',
      'import time',
      '',
      'led = LED(18)      # LED connected to GPIO18',
      'btn = Button(17)   # Button connected to GPIO17',
      '',
      'while True:',
      '    if btn.is_pressed:',
      '        led.on()   # Turn LED ON while pressed',
      '        print("BTN: PRESSED")',
      '    else:',
      '        led.off()  # Turn OFF when released',
      '    time.sleep(0.05) # Prevent excessive CPU usage',
    ].join('\n'),
  },
};

export function localizeCodeExample(
  ex: CodeLibraryExample,
  locale: Locale = getLocale(),
): CodeLibraryExample {
  if (locale !== 'en') return ex;
  const en = CODE_LIBRARY_EN[ex.id];
  return en ? { ...ex, ...en } : ex;
}

/**
 * Translates worker-emitted CircuitFault strings into English on display so
 * switching language updates active diagnostics immediately without worker restarts.
 */
export function localizeFault(fault: CircuitFault, locale: Locale = getLocale()): CircuitFault {
  if (locale !== 'en') return fault;

  let message = fault.message;
  let explanation = fault.explanation;
  let suggestedAction = fault.suggestedAction;

  // Short circuit
  if (message.startsWith('Curto-circuito detectado!')) {
    message = 'Short circuit detected! Power rail or HIGH output connected directly to GND/LOW.';
    explanation = 'A power rail or logic HIGH pin is wired directly to GND/LOW with no limiting resistance.';
    suggestedAction = 'Remove the shorting wire or place a resistor/load in series.';
  } else if (message.startsWith('Conflito de barramento: Bateria LiPo')) {
    message = 'Power rail conflict: LiPo battery connected directly to 5V/3.3V! Use a 7805 Regulator.';
    explanation = 'The LiPo battery voltage is wired to the same node as a regulated 5V or 3.3V rail.';
    suggestedAction = 'Separate the power rails and use a 7805 voltage regulator to feed the 5V line.';
  } else if (message.startsWith('Conflito de barramento: 5V')) {
    message = 'Power rail conflict: 5V connected directly to 3.3V!';
    explanation = '5V and 3.3V power sources are tied together on the same rail.';
    suggestedAction = 'Separate the 5V and 3.3V rails on the breadboard.';
  } else {
    // Pattern-matched dynamic faults from solver & thermal engine
    const overvoltPin = message.match(/^Sobretensão no pino (.+) \(([\d.]+)V > máx ([\d.]+)V\)!$/);
    if (overvoltPin) {
      const [, pinRef, v, maxV] = overvoltPin;
      message = `Overvoltage on pin ${pinRef} (${v}V > max ${maxV}V)!`;
      explanation = `Pin ${pinRef} is rated up to ${maxV}V, but is receiving ${v}V.`;
      suggestedAction = `Connect to a ${maxV}V supply or use a resistive divider / regulator.`;
    }

    const overvoltComp = message.match(/^Sobretensão (?:em|no) (.+) \(([\d.]+)V > (?:máx )?([\d.]+)V(?: máx)?\)!$/);
    if (overvoltComp) {
      const [, label, v, maxV] = overvoltComp;
      message = `Overvoltage on ${label} (${v}V > max ${maxV}V)!`;
      explanation = `${label} received ${v}V, above its ${maxV}V maximum rating.`;
      suggestedAction = `Power ${label} with at most ${maxV}V.`;
    }

    const ledBurn = message.match(/^(.+) queimou por sobrecorrente \(([\d.]+)mA > 35mA\)!/);
    if (ledBurn) {
      const [, label, ma] = ledBurn;
      message = `${label} burned out from overcurrent (${ma}mA > 35mA)! Add a resistor (e.g. 220Ω).`;
      explanation = `LED without a proper limiting resistor: current reached ${ma} mA (> 35 mA).`;
      suggestedAction = 'Add a 220 Ω resistor in series between the pin/supply and the LED anode (A) or cathode (K).';
    }

    const pinOver = message.match(/^Sobrecorrente no pino (.+) \(([\d.]+)mA > ([\d.]+)mA\)\.$/);
    if (pinOver) {
      const [, pinId, ma, maxMa] = pinOver;
      message = `Overcurrent on pin ${pinId} (${ma}mA > ${maxMa}mA).`;
      explanation = `Total load on pin ${pinId} reached ${ma} mA (max ${maxMa} mA).`;
      suggestedAction = 'Increase the series resistor value or spread LEDs across different pins.';
    }

    const revPol = message.match(/^Polaridade reversa (?:em|no) (.+): (VCC|IN) no GND e GND em ([\d.]+)V!$/);
    if (revPol) {
      const [, label, posPin, gndV] = revPol;
      message = `Reverse polarity on ${label}: ${posPin} on GND and GND at ${gndV}V!`;
      explanation = `The ${posPin} and GND pins of ${label} are swapped.`;
      suggestedAction = `Swap the power wires so ${posPin} connects to positive and GND to ground (0V).`;
    }

    const powerOver = message.match(/^Sobrecarga de corrente: consumo estimado (\d+) mA excede capacidade das fontes \((\d+) mA\)\.$/);
    if (powerOver) {
      const [, loadMa, maxMa] = powerOver;
      message = `Current overload: estimated draw ${loadMa} mA exceeds supply capacity (${maxMa} mA).`;
      explanation = `Total demand (${loadMa} mA) exceeds the combined capacity of power sources (${maxMa} mA).`;
      suggestedAction = 'Add an auxiliary battery or 7805 regulator for high-current actuators.';
    }

    const overheat = message.match(/^Superaquecimento em (.+) \(([\d.]+)°C > máx ([\d.]+)°C\)!$/);
    if (overheat) {
      const [, label, tempC, tMaxC] = overheat;
      message = `Overheating on ${label} (${tempC}°C > max ${tMaxC}°C)!`;
      const expMatch = explanation?.match(/dissipando ([\d.]+) W com R_th = ([\d.]+) °C\/W/);
      if (expMatch) {
        explanation = `${label} is dissipating ${expMatch[1]} W with R_th = ${expMatch[2]} °C/W, reaching ${tempC} °C (limit ${tMaxC} °C).`;
      }
      if (suggestedAction?.includes('resistência')) {
        suggestedAction = 'Increase resistance (Ω), lower voltage, or enable Heatsink/Fan in the component properties.';
      } else if (suggestedAction) {
        suggestedAction = 'Reduce load/voltage or enable Heatsink and Fan in the component properties.';
      }
    }

    const brownoutMatch = message.match(/^Queda de tensão \(Brownout\): alimentação caiu para ([\d.]+)V sob carga de (\d+) mA!$/);
    if (brownoutMatch) {
      const [, effV, ma] = brownoutMatch;
      message = `Voltage sag (Brownout): supply dropped to ${effV}V under ${ma} mA load!`;
      explanation = 'Battery internal resistance caused a voltage drop during a high-current or motor-stall peak.';
      suggestedAction = 'Reduce motor torque/load, add a decoupling capacitor, or use a higher-capacity supply/LiPo.';
    }
  }

  return { ...fault, message, explanation, suggestedAction };
}

export function localizeStalledMessage(msg: string | null, locale: Locale = getLocale()): string | null {
  if (!msg || locale !== 'en') return msg;
  const match = msg.match(/^A simulação travou em (.+)\. Reiniciar\?$/);
  if (match) {
    return `Simulation stalled on ${match[1]}. Reset?`;
  }
  return msg;
}
