import { PlacedComponent, WireConnection } from '../catalog/components';
import { createSeededRng } from '../scene/arenaRealism';
import { AnalogTransientEngine, type AnalogTransientSnapshot } from './analogTransient';
import { CircuitFault, LedVisualState, McuPinDrive, solveCircuit, SolvedCircuit } from './circuitSolver';
import { buildCircuitGraph } from './solver/graph';
import type { SabotageFault } from './sabotage';
import {
  applyAdcImperfection,
  applyGyroDrift,
  ButtonBounceTracker,
  DEFAULT_WORKBENCH_REALISM,
  isAnalogPinId,
  resolveWorkbenchRealism,
  type WorkbenchRealismConfig,
} from './workbenchRealism';
import { computeHBridgeDrive, MotorCommand, type MotorLoadSample } from './hbridge';
import { I2cControllerBridge } from './i2c/i2cBus';
import { Bme280Device } from './i2c/bme280';
import { Lcd1602Device, type Lcd1602State } from './i2c/lcd1602';
import { Mpu6050Device } from './i2c/mpu6050';
import { Ssd1306Device } from './i2c/ssd1306';
import { createEsp32TcpRouter, type IotEvent, VirtualMqttBroker } from './iot/mqttBridge';
import { ArduinoInterpreterRunner } from './mcu/arduinoInterpreter';
import { AvrUnoRunner } from './mcu/avrRunner';
import { Esp32WasmRunner } from './mcu/esp32Runner';
import { Rp2040PicoRunner } from './mcu/rp2040Runner';
import { RpiPythonRunner } from './mcu/rpiPythonRunner';
import { Hcsr04SensorInput, IrSensorInput, McuRunner } from './mcu/types';
import {
  Ili9341SpiDevice,
  Max7219SpiDevice,
  type Max7219State,
  Mfrc522SpiDevice,
  type TftDisplayState,
} from './spi/phaseBSpiDevices';
import { MicroSdSpiDevice, Nrf24RadioDevice, SpiControllerBridge, VirtualRfAir } from './spi/spiBus';
import { advanceA4988Stepper, createStepperState, type StepperMotorState } from './stepper';
import {
  buildOverheatingFaults,
  clampAmbientTempC,
  type ComponentThermalState,
  DEFAULT_AMBIENT_TEMP_C,
  getEffectiveRth,
  getThermalParams,
  integrateThermalStep,
} from './thermal';

export interface ImuMotionSample {
  axG: number;
  ayG: number;
  azG: number;
  gxDegS: number;
  gyDegS: number;
  gzDegS: number;
}

export interface WheelEncoderSample {
  leftA: boolean;
  leftB: boolean;
  rightA: boolean;
  rightB: boolean;
}

export interface DockContactSample {
  left: boolean;
  right: boolean;
}

export type SimWorkerInMessage =
  | {
      type: 'syncCircuit';
      components: PlacedComponent[];
      wires: WireConnection[];
      resetMcus?: boolean;
      binaryRefs?: Record<string, string>;
      binaries?: Record<string, string>;
    }
  | {
      type: 'updateProps';
      propsById: Record<string, Partial<NonNullable<PlacedComponent['props']>>>;
    }
  | {
      type: 'tick';
      durationUs: number;
      distancesBySensorId: Record<string, number | null>;
      irBlackBySensorId: Record<string, boolean>;
      imuMotionBySensorId?: Record<string, ImuMotionSample>;
      wheelEncoders?: WheelEncoderSample;
      dockContacts?: DockContactSample;
      motorLoad?: MotorLoadSample;
      bumperPressedById?: Record<string, boolean>;
      armTouchById?: Record<string, boolean>;
    }
  | { type: 'mqttPublish'; topic: string; payload: string }
  | { type: 'serialRx'; mcuId?: string; rxPin?: string; bytes: number[] }
  | { type: 'setAmbientTemp'; ambientTempC: number }
  | { type: 'setWorkbenchRealism'; realism: WorkbenchRealismConfig }
  | { type: 'setSabotageFaults'; faults: SabotageFault[] }
  | { type: 'setBatterySag'; enabled: boolean }
  | { type: 'reset' };

export interface SimTickSnapshot {
  faults: CircuitFault[];
  halted: boolean;
  ledStates: Record<string, LedVisualState>;
  servoAngles: Record<string, number>;
  buzzerFreqs: Record<string, number>;
  mcuOutputs: Record<string, Record<string, McuPinDrive>>;
  motors: MotorCommand;
  robotBindings: SolvedCircuit['robotBindings'];
  hcsr04Bindings: SolvedCircuit['hcsr04Bindings'];
  irBindings: SolvedCircuit['irBindings'];
  servoBindings: SolvedCircuit['servoBindings'];
  i2cBindings: SolvedCircuit['i2cBindings'];
  neopixelBindings: SolvedCircuit['neopixelBindings'];
  spiBindings: SolvedCircuit['spiBindings'];
  uartLinks: SolvedCircuit['uartLinks'];
  powerBudget: SolvedCircuit['powerBudget'];
  rfPacketCount: number;
  relayStates: Record<string, boolean>;
  relay2ChStates?: Record<string, [boolean, boolean]>;
  l298nMotors: Record<string, MotorCommand>;
  oledBuffers: Record<string, Uint8Array>;
  lcdDisplays: Record<string, Lcd1602State>;
  max7219States?: Record<string, Max7219State>;
  tftDisplays?: Record<string, TftDisplayState>;
  sevenSegStates?: Record<string, number[]>;
  dcMotorSpeeds?: Record<string, number>;
  stepperAngles: Record<string, number>;
  armAngles: SolvedCircuit['armAngles'];
  neopixelColors: Record<string, string[]>;
  iotEvents: IotEvent[];
  mqttSubscriptions?: string[];
  serialLines: string[];
  diagnostics: string[];
  uartTxBytes?: Record<string, number[]>;
  thermalStates: Record<string, ComponentThermalState>;
  ambientTempC: number;
  analogSnapshot?: AnalogTransientSnapshot;
}

export type SimWorkerOutMessage =
  | { type: 'ready'; snapshot: SimTickSnapshot }
  | { type: 'tickResult'; snapshot: SimTickSnapshot; simulatedUs?: number }
  | { type: 'error'; message: string };

const MCU_TYPES = new Set([
  'arduino_uno',
  'arduino_nano',
  'arduino_mega',
  'rpi_pico',
  'rpi_pico_w',
  'esp32_devkit',
  'esp32_s3',
  'rpi_sbc',
]);

function defaultRxPinForBoard(boardType: string): string {
  switch (boardType) {
    case 'rpi_pico':
    case 'rpi_pico_w':
      return 'GP1';
    case 'esp32_devkit':
      return 'G3';
    case 'esp32_s3':
      return 'G44';
    case 'rpi_sbc':
      return 'GPIO15';
    default:
      return 'D0';
  }
}

function defaultTxPinForBoard(boardType: string): string {
  switch (boardType) {
    case 'rpi_pico':
    case 'rpi_pico_w':
      return 'GP0';
    case 'esp32_devkit':
      return 'G1';
    case 'esp32_s3':
      return 'G43';
    case 'rpi_sbc':
      return 'GPIO14';
    default:
      return 'D1';
  }
}

const MAX_WORKER_BINARIES = 32;

export interface SimWorkerRuntimeDeps {
  solveCircuit?: typeof solveCircuit;
  createRunner?: (comp: PlacedComponent, payload?: string) => McuRunner | null;
}

export function createSimWorkerRuntime(
  postMessage: (msg: SimWorkerOutMessage) => void,
  deps: SimWorkerRuntimeDeps = {},
) {
  const solveFn = deps.solveCircuit ?? solveCircuit;
  let components: PlacedComponent[] = [];
  let wires: WireConnection[] = [];
  let componentBinaryRefs: Record<string, string> = {};
  const binaryStore = new Map<string, string>();
  const runners = new Map<string, McuRunner>();
  const runnerKeys = new Map<string, string>();
  const i2cBridges = new Map<string, I2cControllerBridge>();
  const spiBridges = new Map<string, SpiControllerBridge>();
  const oledDevices = new Map<string, Ssd1306Device>();
  const lcdDevices = new Map<string, Lcd1602Device>();
  const mpuDevices = new Map<string, Mpu6050Device>();
  const bme280Devices = new Map<string, Bme280Device>();
  const stepperStates = new Map<string, StepperMotorState>();
  const microSdDevices = new Map<string, MicroSdSpiDevice>();
  const nrf24Devices = new Map<string, Nrf24RadioDevice>();
  const max7219Devices = new Map<string, Max7219SpiDevice>();
  const tftDevices = new Map<string, Ili9341SpiDevice>();
  const rfidDevices = new Map<string, Mfrc522SpiDevice>();
  const analogEngine = new AnalogTransientEngine();
  let lastAnalogSnapshot: AnalogTransientSnapshot | undefined;
  const rfAir = new VirtualRfAir();
  const mqttBroker = new VirtualMqttBroker();
  const espTcpRouter = createEsp32TcpRouter(mqttBroker);
  let activeUartLinks: SolvedCircuit['uartLinks'] = [];
  let oledFrames: Record<string, Uint8Array> = {};
  let lcdFrames: Record<string, Lcd1602State> = {};
  let neopixelColors: Record<string, string[]> = {};
  let mcuOutputs: Record<string, Record<string, McuPinDrive>> = {};
  let pendingUartTxBytes: Record<string, number[]> = {};
  let lastSolved: SolvedCircuit | null = null;
  let latestMotorLoad: MotorLoadSample | undefined;
  let ambientTempC = DEFAULT_AMBIENT_TEMP_C;
  const thermalTemps = new Map<string, number>();
  let workbenchRealism: WorkbenchRealismConfig = { ...DEFAULT_WORKBENCH_REALISM };
  let realismRng = createSeededRng(DEFAULT_WORKBENCH_REALISM.seed);
  const bounceTracker = new ButtonBounceTracker();
  let sabotageFaults: SabotageFault[] = [];
  let batterySagEnabled = false;
  let simElapsedSec = 0;

  function solveCurrent(comps = components, wrs = wires): SolvedCircuit {
    const hasOpts = sabotageFaults.length > 0 || batterySagEnabled;
    return hasOpts
      ? solveFn(comps, wrs, mcuOutputs, latestMotorLoad, {
          sabotageFaults: sabotageFaults.length > 0 ? sabotageFaults : undefined,
          batterySagEnabled,
        })
      : solveFn(comps, wrs, mcuOutputs, latestMotorLoad);
  }

  function syncThermalMap(resetAll = false) {
    if (resetAll) thermalTemps.clear();
    const validIds = new Set<string>();
    for (const comp of components) {
      if (!getThermalParams(comp.type)) continue;
      validIds.add(comp.id);
      if (!thermalTemps.has(comp.id)) {
        thermalTemps.set(comp.id, ambientTempC);
      }
    }
    for (const id of Array.from(thermalTemps.keys())) {
      if (!validIds.has(id)) thermalTemps.delete(id);
    }
  }

  function resolveBinaryPayload(comp: PlacedComponent): string | undefined {
    if (comp.props?.hexOrBin) return comp.props.hexOrBin;
    const ref = componentBinaryRefs[comp.id];
    return ref ? binaryStore.get(ref) : undefined;
  }

  function createRunner(comp: PlacedComponent): McuRunner | null {
    const payload = resolveBinaryPayload(comp);
    if (deps.createRunner) {
      const custom = deps.createRunner(comp, payload);
      if (custom) {
        if (comp.type === 'rpi_sbc' || comp.type === 'rpi_pico_w') {
          custom.attachMqttBroker?.(mqttBroker);
        }
        return custom;
      }
      return null;
    }
    if (comp.type === 'rpi_sbc') {
      const src = comp.props?.code ?? payload ?? '';
      const runner = new RpiPythonRunner(src, comp.props?.files);
      runner.attachMqttBroker(mqttBroker);
      return runner;
    }
    if (comp.props?.binaryFormat === 'interpreted' && MCU_TYPES.has(comp.type)) {
      const src = comp.props?.code ?? payload ?? '';
      return new ArduinoInterpreterRunner(
        src,
        comp.type as 'arduino_uno' | 'arduino_nano' | 'arduino_mega' | 'rpi_pico' | 'rpi_pico_w' | 'esp32_devkit' | 'esp32_s3',
      );
    }
    if (!payload) return null;
    if (comp.type === 'arduino_uno' || comp.type === 'arduino_nano' || comp.type === 'arduino_mega') {
      return new AvrUnoRunner(payload, comp.type);
    }
    if (comp.type === 'rpi_pico' || comp.type === 'rpi_pico_w') {
      const fmt = comp.props?.binaryFormat;
      const runner = new Rp2040PicoRunner(
        payload,
        fmt === 'hex' || fmt === 'uf2' ? fmt : 'bin',
        comp.type,
      );
      if (comp.type === 'rpi_pico_w') runner.attachMqttBroker(mqttBroker);
      return runner;
    }
    if (comp.type === 'esp32_devkit' || comp.type === 'esp32_s3') {
      const runner = new Esp32WasmRunner(payload, comp.type);
      runner.attachTcpHandler(espTcpRouter);
      return runner;
    }
    return null;
  }

  function syncRunners(forceReset = false) {
    const activeIds = new Set<string>();
    for (const comp of components) {
      if (!MCU_TYPES.has(comp.type)) {
        continue;
      }
      activeIds.add(comp.id);
      const extraFilesSig =
        comp.type === 'rpi_sbc' && comp.props?.files ? JSON.stringify(comp.props.files) : '';
      const bodySig =
        comp.type === 'rpi_sbc'
          ? `${comp.props?.code ?? resolveBinaryPayload(comp) ?? ''}::${extraFilesSig}`
          : comp.props?.binaryFormat === 'interpreted'
            ? comp.props?.code ?? resolveBinaryPayload(comp) ?? ''
            : componentBinaryRefs[comp.id] ?? comp.props?.hexOrBin ?? '';
      const sig = `${comp.type}:${comp.props?.binaryFormat ?? ''}:${bodySig}`;
      if (forceReset || !runners.has(comp.id) || runnerKeys.get(comp.id) !== sig) {
        const r = createRunner(comp);
        if (r) {
          r.attachUartTxCallback?.((txPin, byte) => {
            for (const link of activeUartLinks) {
              if (link.fromMcuId === comp.id && link.fromTxPin === txPin) {
                runners.get(link.toMcuId)?.receiveUartByte?.(link.toRxPin, byte);
              }
            }
            if (txPin === defaultTxPinForBoard(comp.type)) {
              const arr = pendingUartTxBytes[comp.id] ?? (pendingUartTxBytes[comp.id] = []);
              if (arr.length < 4096) arr.push(byte & 0xff);
            }
          });
          runners.set(comp.id, r);
          runnerKeys.set(comp.id, sig);
        } else {
          runners.delete(comp.id);
          runnerKeys.delete(comp.id);
        }
        delete mcuOutputs[comp.id];
      }
    }
    for (const id of Array.from(runners.keys())) {
      if (!activeIds.has(id)) {
        runners.delete(id);
        runnerKeys.delete(id);
        delete mcuOutputs[id];
      }
    }
  }

  function clearPeripherals() {
    oledDevices.clear();
    lcdDevices.clear();
    mpuDevices.clear();
    bme280Devices.clear();
    stepperStates.clear();
    microSdDevices.clear();
    nrf24Devices.clear();
    max7219Devices.clear();
    tftDevices.clear();
    rfidDevices.clear();
    analogEngine.reset();
    lastAnalogSnapshot = undefined;
    rfAir.clear();
    oledFrames = {};
    lcdFrames = {};
    neopixelColors = {};
  }

  function hbridgeMotorsFor(mcuId: string | undefined, pins: Record<string, string> | undefined): MotorCommand {
    if (!mcuId || !pins) return { left: 0, right: 0 };
    const mcuDrive = mcuOutputs[mcuId] ?? {};
    const isHigh = (pin?: string) => (pin ? Boolean(mcuDrive[pin]?.high) : false);
    const dutyOf = (pin?: string) => (pin ? (mcuDrive[pin]?.duty ?? 1) : 1);
    return computeHBridgeDrive(
      isHigh(pins.in1),
      isHigh(pins.in2),
      dutyOf(pins.ena),
      isHigh(pins.in3),
      isHigh(pins.in4),
      dutyOf(pins.enb),
    );
  }

  function syncI2cPeripherals(
    solved: SolvedCircuit,
    imuMotionBySensorId?: Record<string, ImuMotionSample>,
  ) {
    for (const [mcuId, runner] of runners.entries()) {
      let bridge = i2cBridges.get(mcuId);
      if (!bridge) {
        bridge = new I2cControllerBridge();
        i2cBridges.set(mcuId, bridge);
      }
      bridge.clearDevices();
      runner.attachI2cBridge?.(bridge);

      for (const b of solved.i2cBindings) {
        if (b.mcuId !== mcuId || !b.powered) continue;
        if (b.deviceType === 'oled_ssd1306') {
          let dev = oledDevices.get(b.deviceId);
          if (!dev) {
            dev = new Ssd1306Device(b.address);
            oledDevices.set(b.deviceId, dev);
          }
          bridge.registerDevice(dev);
        } else if (b.deviceType === 'lcd_16x2' || b.deviceType === 'lcd_20x4') {
          let dev = lcdDevices.get(b.deviceId);
          if (!dev) {
            dev = b.deviceType === 'lcd_20x4' ? new Lcd1602Device(b.address, 20, 4) : new Lcd1602Device(b.address);
            lcdDevices.set(b.deviceId, dev);
          }
          bridge.registerDevice(dev);
        } else if (b.deviceType === 'bme280') {
          let dev = bme280Devices.get(b.deviceId);
          if (!dev) {
            dev = new Bme280Device(b.address);
            bme280Devices.set(b.deviceId, dev);
          }
          const comp = components.find((c) => c.id === b.deviceId);
          dev.setEnvironment(
            comp?.props?.temperatureC ?? 24,
            comp?.props?.pressureHpa ?? 1013.25,
            comp?.props?.humidityPct ?? 50,
          );
          bridge.registerDevice(dev);
        } else if (b.deviceType === 'mpu6050') {
          let dev = mpuDevices.get(b.deviceId);
          if (!dev) {
            dev = new Mpu6050Device(b.address);
            mpuDevices.set(b.deviceId, dev);
          }
          const liveImu = imuMotionBySensorId?.[b.deviceId];
          if (liveImu) {
            dev.setMotion(liveImu.axG, liveImu.ayG, liveImu.azG, liveImu.gxDegS, liveImu.gyDegS, liveImu.gzDegS);
          } else {
            const comp = components.find((c) => c.id === b.deviceId);
            const rx = ((comp?.props?.tiltX ?? 0) * Math.PI) / 180;
            const rz = ((comp?.props?.tiltZ ?? 0) * Math.PI) / 180;
            dev.setMotion(Math.sin(rz), Math.sin(rx), Math.cos(rx) * Math.cos(rz), 0, 0, 0);
          }
          bridge.registerDevice(dev);
        }
      }
    }
  }

  function syncSpiPeripherals(solved: SolvedCircuit) {
    for (const [mcuId, runner] of runners.entries()) {
      let bridge = spiBridges.get(mcuId);
      if (!bridge) {
        bridge = new SpiControllerBridge();
        spiBridges.set(mcuId, bridge);
      }
      bridge.clearDevices();
      runner.attachSpiBridge?.(bridge);

      for (const b of solved.spiBindings) {
        if (b.mcuId !== mcuId || !b.powered) continue;
        if (b.deviceType === 'microsd_module') {
          let dev = microSdDevices.get(b.deviceId);
          if (!dev) {
            dev = new MicroSdSpiDevice(b.deviceId);
            microSdDevices.set(b.deviceId, dev);
          }
          bridge.registerDevice(b.csPin, dev);
        } else if (b.deviceType === 'nrf24_radio') {
          let dev = nrf24Devices.get(b.deviceId);
          if (!dev) {
            dev = new Nrf24RadioDevice(b.deviceId, rfAir);
            nrf24Devices.set(b.deviceId, dev);
          }
          bridge.registerDevice(b.csPin, dev);
        } else if (b.deviceType === 'max7219_matrix') {
          let dev = max7219Devices.get(b.deviceId);
          if (!dev) {
            dev = new Max7219SpiDevice(b.deviceId);
            max7219Devices.set(b.deviceId, dev);
          }
          bridge.registerDevice(b.csPin, dev);
        } else if (b.deviceType === 'tft_ili9341') {
          let dev = tftDevices.get(b.deviceId);
          if (!dev) {
            dev = new Ili9341SpiDevice(b.deviceId);
            tftDevices.set(b.deviceId, dev);
          }
          if (b.dcPin) {
            dev.setDataCommand(Boolean(mcuOutputs[mcuId]?.[b.dcPin]?.high));
          }
          bridge.registerDevice(b.csPin, dev);
        } else if (b.deviceType === 'rfid_mfrc522') {
          let dev = rfidDevices.get(b.deviceId);
          if (!dev) {
            dev = new Mfrc522SpiDevice(b.deviceId);
            rfidDevices.set(b.deviceId, dev);
          }
          const comp = components.find((c) => c.id === b.deviceId);
          dev.setVirtualTag(Boolean(comp?.props?.rfidTagPresent), comp?.props?.rfidTagUid);
          bridge.registerDevice(b.csPin, dev);
        }
      }
    }
  }

  function buildSnapshot(
    serialLines: string[],
    diagnostics: string[],
    dtSec = 0,
    deltaDisplays = false,
  ): SimTickSnapshot {
    const solved = lastSolved ?? solveCurrent();
    lastSolved = solved;
    const motors = solved.halted
      ? { left: 0, right: 0 }
      : hbridgeMotorsFor(solved.robotBindings.mcuId, solved.robotBindings.pins);

    const l298nMotors: Record<string, MotorCommand> = {};
    if (!solved.halted) {
      for (const b of solved.l298nBindings) {
        l298nMotors[b.moduleId] = hbridgeMotorsFor(b.mcuId, b.pins);
      }
    }

    const dirtyOledFrames: Record<string, Uint8Array> = {};
    const dirtyLcdFrames: Record<string, Lcd1602State> = {};

    for (const b of solved.i2cBindings) {
      if (b.deviceType === 'oled_ssd1306' && b.powered) {
        const dev = oledDevices.get(b.deviceId);
        const frame = dev?.getFrameIfDirty();
        if (frame) {
          oledFrames[b.deviceId] = frame;
          dirtyOledFrames[b.deviceId] = frame;
        }
      } else if ((b.deviceType === 'lcd_16x2' || b.deviceType === 'lcd_20x4') && b.powered) {
        const dev = lcdDevices.get(b.deviceId);
        const frame = dev?.getStateIfDirty();
        if (frame) {
          lcdFrames[b.deviceId] = frame;
          dirtyLcdFrames[b.deviceId] = frame;
        }
      }
    }

    const max7219States: Record<string, Max7219State> = {};
    for (const [id, dev] of max7219Devices.entries()) {
      max7219States[id] = dev.getState();
    }
    const tftDisplays: Record<string, TftDisplayState> = {};
    for (const [id, dev] of tftDevices.entries()) {
      tftDisplays[id] = dev.getState();
    }

    const stepperAngles: Record<string, number> = {};
    for (const [id, st] of stepperStates.entries()) {
      stepperAngles[id] = st.angleDeg;
    }

    const uartTxBytes = pendingUartTxBytes;
    pendingUartTxBytes = {};

    const mqttSubscriptions = mqttBroker.getAllSubscriptions();

    const thermalStates: Record<string, ComponentThermalState> = {};
    for (const comp of components) {
      const params = getThermalParams(comp.type);
      const rThEff = getEffectiveRth(comp.type, comp.props);
      if (!params || rThEff === null) continue;
      const powerW = solved.halted ? 0 : (solved.componentPowerW?.[comp.id] ?? 0);
      const prevTemp = thermalTemps.get(comp.id) ?? ambientTempC;
      const tempC =
        dtSec > 0
          ? integrateThermalStep(prevTemp, powerW, rThEff, params.cTh, ambientTempC, dtSec)
          : prevTemp;
      thermalTemps.set(comp.id, tempC);
      thermalStates[comp.id] = {
        tempC,
        powerW,
        rThEff,
        tMaxC: params.tMaxC,
        overheating: tempC > params.tMaxC,
      };
    }
    const hasAnalog = components.some(
      (c) =>
        c.type === 'capacitor' ||
        c.type === 'transistor_npn' ||
        c.type === 'transistor_pnp' ||
        c.type === 'mosfet_n' ||
        c.type === 'ic_555' ||
        c.type === 'opamp_lm358',
    );
    if (hasAnalog && dtSec > 0 && !solved.halted) {
      const g = buildCircuitGraph(components, wires, mcuOutputs, false);
      lastAnalogSnapshot = analogEngine.step(
        components,
        wires,
        g.getPinNet,
        g.netVoltages,
        g.effectiveSource,
        dtSec,
      );
    } else if (!hasAnalog) {
      lastAnalogSnapshot = undefined;
    }

    const overheatFaults = buildOverheatingFaults(components, thermalStates);
    const faults = overheatFaults.length > 0 ? [...solved.faults, ...overheatFaults] : solved.faults;

    return {
      faults,
      halted: solved.halted,
      ledStates: solved.ledStates,
      servoAngles: solved.servoAngles,
      buzzerFreqs: solved.buzzerFreqs,
      mcuOutputs: { ...mcuOutputs },
      motors,
      robotBindings: solved.robotBindings,
      hcsr04Bindings: solved.hcsr04Bindings,
      irBindings: solved.irBindings,
      servoBindings: solved.servoBindings,
      i2cBindings: solved.i2cBindings,
      neopixelBindings: solved.neopixelBindings,
      spiBindings: solved.spiBindings,
      uartLinks: solved.uartLinks,
      powerBudget: solved.powerBudget,
      rfPacketCount: rfAir.packetCount,
      relayStates: solved.relayStates,
      relay2ChStates: solved.relay2ChStates,
      l298nMotors,
      oledBuffers: deltaDisplays ? dirtyOledFrames : { ...oledFrames },
      lcdDisplays: deltaDisplays ? dirtyLcdFrames : { ...lcdFrames },
      max7219States,
      tftDisplays,
      sevenSegStates: solved.sevenSegStates,
      dcMotorSpeeds: solved.dcMotorSpeeds,
      stepperAngles,
      armAngles: solved.armAngles,
      neopixelColors: { ...neopixelColors },
      iotEvents: mqttBroker.drainEvents(),
      ...(mqttSubscriptions.length > 0 ? { mqttSubscriptions } : {}),
      serialLines,
      diagnostics,
      ...(Object.keys(uartTxBytes).length > 0 ? { uartTxBytes } : {}),
      thermalStates,
      ambientTempC,
      ...(lastAnalogSnapshot ? { analogSnapshot: lastAnalogSnapshot } : {}),
    };
  }

  function handleMessage(msg: SimWorkerInMessage) {
    try {
      if (msg.type === 'syncCircuit') {
        if (msg.binaries) {
          for (const [ref, payload] of Object.entries(msg.binaries)) {
            if (!binaryStore.has(ref) && binaryStore.size >= MAX_WORKER_BINARIES) {
              const oldest = binaryStore.keys().next().value;
              if (oldest !== undefined) binaryStore.delete(oldest);
            }
            binaryStore.set(ref, payload);
          }
        }
        componentBinaryRefs = msg.binaryRefs ?? {};
        components = msg.components;
        wires = msg.wires;
        syncRunners(Boolean(msg.resetMcus));
        if (msg.resetMcus) {
          pendingUartTxBytes = {};
          clearPeripherals();
        }
        syncThermalMap(Boolean(msg.resetMcus));
        lastSolved = null;
        postMessage({ type: 'ready', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'updateProps') {
        components = components.map((c) => {
          const patch = msg.propsById[c.id];
          return patch ? { ...c, props: { ...c.props, ...patch } } : c;
        });
        lastSolved = null;
        postMessage({ type: 'ready', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'mqttPublish') {
        mqttBroker.publishFromHost(msg.topic, msg.payload);
        postMessage({ type: 'tickResult', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'serialRx') {
        const targets = msg.mcuId
          ? (() => {
              const r = runners.get(msg.mcuId);
              return r ? [r] : [];
            })()
          : Array.from(runners.values());
        for (const runner of targets) {
          const rxPin = msg.rxPin ?? defaultRxPinForBoard(runner.boardType);
          for (let i = 0; i < msg.bytes.length; i++) {
            runner.receiveUartByte?.(rxPin, msg.bytes[i] & 0xff);
          }
        }
      } else if (msg.type === 'setAmbientTemp') {
        const prevAmb = ambientTempC;
        ambientTempC = clampAmbientTempC(msg.ambientTempC);
        for (const [id, t] of thermalTemps.entries()) {
          if (Math.abs(t - prevAmb) < 0.01) {
            thermalTemps.set(id, ambientTempC);
          }
        }
        postMessage({ type: 'ready', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'setWorkbenchRealism') {
        workbenchRealism = msg.realism;
        const resolved = resolveWorkbenchRealism(workbenchRealism);
        realismRng = createSeededRng(resolved.seed);
        if (!resolved.enabled) bounceTracker.reset();
        lastSolved = null;
        postMessage({ type: 'ready', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'setSabotageFaults') {
        sabotageFaults = msg.faults ?? [];
        lastSolved = null;
        postMessage({ type: 'ready', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'setBatterySag') {
        batterySagEnabled = Boolean(msg.enabled);
        lastSolved = null;
        postMessage({ type: 'ready', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'reset') {
        mcuOutputs = {};
        pendingUartTxBytes = {};
        latestMotorLoad = undefined;
        simElapsedSec = 0;
        bounceTracker.reset();
        realismRng = createSeededRng(resolveWorkbenchRealism(workbenchRealism).seed);
        clearPeripherals();
        syncThermalMap(true);
        for (const r of runners.values()) r.reset();
        lastSolved = null;
        postMessage({ type: 'ready', snapshot: buildSnapshot([], []) });
      } else if (msg.type === 'tick') {
        if (msg.motorLoad) {
          const prev = latestMotorLoad;
          if (
            !prev ||
            Math.abs(prev.left - msg.motorLoad.left) > 0.02 ||
            Math.abs(prev.right - msg.motorLoad.right) > 0.02
          ) {
            lastSolved = null;
          }
          latestMotorLoad = msg.motorLoad;
        } else if (latestMotorLoad !== undefined) {
          latestMotorLoad = undefined;
          lastSolved = null;
        }
        if (msg.bumperPressedById) {
          let bumperChanged = false;
          for (let i = 0; i < components.length; i++) {
            const c = components[i];
            if (c.type === 'button' && Object.prototype.hasOwnProperty.call(msg.bumperPressedById, c.id)) {
              const nextPressed = Boolean(msg.bumperPressedById[c.id]);
              if (Boolean(c.props?.pressed) !== nextPressed) {
                components[i] = { ...c, props: { ...c.props, pressed: nextPressed } };
                bumperChanged = true;
              }
            }
          }
          if (bumperChanged) lastSolved = null;
        }
        const dtMs = msg.durationUs / 1000;
        simElapsedSec += msg.durationUs / 1_000_000;

        // C1 Chaos Mode: apply contact bounce on buttons/switches when enabled
        const resolvedWbRealism = resolveWorkbenchRealism(workbenchRealism);
        let tickComponents = components;
        if (resolvedWbRealism.enabled && resolvedWbRealism.buttonBounceMs > 0) {
          let bounced = false;
          const mapped = components.map((c) => {
            if (c.type !== 'button' && c.type !== 'joystick' && c.type !== 'rotary_encoder') return c;
            const desired = Boolean(c.props?.pressed);
            const eff = bounceTracker.sample(c.id, desired, dtMs, workbenchRealism);
            if (eff !== desired) {
              bounced = true;
              return { ...c, props: { ...c.props, pressed: eff } };
            }
            return c;
          });
          if (bounced) {
            tickComponents = mapped;
            lastSolved = null;
          }
        }

        const preSolved = lastSolved ?? solveCurrent(tickComponents, wires);
        lastSolved = preSolved;
        activeUartLinks = preSolved.uartLinks;
        const serialLines: string[] = [];
        const diagnostics: string[] = [];

        if (!preSolved.halted) {
          // C1 Chaos Mode: apply gradual gyroscope drift on MPU6050 IMU samples
          let imuSamples = msg.imuMotionBySensorId;
          if (resolvedWbRealism.enabled && resolvedWbRealism.gyroDriftDegPerSec > 0) {
            const drifted: Record<string, ImuMotionSample> = {};
            const baseSamples = imuSamples ?? {};
            for (const b of preSolved.i2cBindings) {
              if (b.deviceType !== 'mpu6050' || !b.powered) continue;
              const raw = baseSamples[b.deviceId] ?? { axG: 0, ayG: 0, azG: 1, gxDegS: 0, gyDegS: 0, gzDegS: 0 };
              drifted[b.deviceId] = applyGyroDrift(raw, simElapsedSec, workbenchRealism);
            }
            imuSamples = { ...baseSamples, ...drifted };
          }
          syncI2cPeripherals(preSolved, imuSamples);
          syncSpiPeripherals(preSolved);
          let mcuStepped = false;
          for (const [mcuId, runner] of runners.entries()) {
            const hcsr: Hcsr04SensorInput[] = preSolved.hcsr04Bindings
              .filter((b) => b.mcuId === mcuId && b.powered)
              .map((b) => ({
                sensorId: b.sensorId,
                trigPin: b.trigPin,
                echoPin: b.echoPin,
                distanceM: msg.distancesBySensorId[b.sensorId] ?? null,
              }));

            const irs: IrSensorInput[] = preSolved.irBindings
              .filter((b) => b.mcuId === mcuId && b.powered)
              .map((b) => ({
                sensorId: b.sensorId,
                outPin: b.outPin,
                detectedBlack: msg.irBlackBySensorId[b.sensorId] ?? false,
              }));

            const inputs = { ...(preSolved.mcuInputs[mcuId] ?? {}) };
            // C1 Chaos Mode: apply Gaussian noise & offset on analog ADC pins
            if (resolvedWbRealism.enabled && (resolvedWbRealism.adcNoiseMv > 0 || resolvedWbRealism.adcOffsetMv !== 0)) {
              for (const [pinId, val] of Object.entries(inputs)) {
                if (isAnalogPinId(pinId)) {
                  const noisyV = applyAdcImperfection(val.voltage, runner.logicVoltage, realismRng, workbenchRealism);
                  inputs[pinId] = { voltage: noisyV, high: noisyV >= runner.logicVoltage * 0.5 };
                }
              }
            }
            // Inject quadrature wheel encoder A/B pulses and docking contact sensors if wired to this MCU
            if (preSolved.robotBindings.mcuId === mcuId && preSolved.robotBindings.pins) {
              const p = preSolved.robotBindings.pins;
              const vHigh = runner.logicVoltage;
              if (msg.wheelEncoders) {
                if (p.encLA) inputs[p.encLA] = { voltage: msg.wheelEncoders.leftA ? vHigh : 0, high: msg.wheelEncoders.leftA };
                if (p.encLB) inputs[p.encLB] = { voltage: msg.wheelEncoders.leftB ? vHigh : 0, high: msg.wheelEncoders.leftB };
                if (p.encRA) inputs[p.encRA] = { voltage: msg.wheelEncoders.rightA ? vHigh : 0, high: msg.wheelEncoders.rightA };
                if (p.encRB) inputs[p.encRB] = { voltage: msg.wheelEncoders.rightB ? vHigh : 0, high: msg.wheelEncoders.rightB };
              }
              if (msg.dockContacts) {
                if (p.contactL) inputs[p.contactL] = { voltage: msg.dockContacts.left ? vHigh : 0, high: msg.dockContacts.left };
                if (p.contactR) inputs[p.contactR] = { voltage: msg.dockContacts.right ? vHigh : 0, high: msg.dockContacts.right };
              }
            }
            if (msg.armTouchById) {
              const vHigh = runner.logicVoltage;
              for (const [armId, arm] of Object.entries(preSolved.armAngles)) {
                if (arm.powered && arm.touchMcuId === mcuId && arm.touchPin) {
                  const touched = Boolean(msg.armTouchById[armId]);
                  inputs[arm.touchPin] = { voltage: touched ? vHigh : 0, high: touched };
                }
              }
            }

            const stepRes = runner.step(
              msg.durationUs,
              inputs,
              hcsr,
              irs,
            );
            mcuOutputs[mcuId] = stepRes.pins;
            mcuStepped = true;
            if (stepRes.neopixelFrames) {
              for (const nb of preSolved.neopixelBindings) {
                if (nb.mcuId === mcuId && nb.powered && stepRes.neopixelFrames[nb.dinPin]) {
                  neopixelColors[nb.stripId] = stepRes.neopixelFrames[nb.dinPin];
                }
              }
            }
            serialLines.push(...stepRes.serialLines);
            diagnostics.push(...stepRes.diagnostics);
          }

          // Advance A4988 + NEMA 17 stepper motors
          const dtSec = msg.durationUs / 1_000_000;
          for (const sb of preSolved.stepperBindings) {
            if (!sb.motorId || !sb.mcuId || !sb.stepPin) continue;
            const drive = mcuOutputs[sb.mcuId] ?? {};
            const stepDrive = drive[sb.stepPin];
            const dirDrive = sb.dirPin ? drive[sb.dirPin] : undefined;
            const enDrive = sb.enPin ? drive[sb.enPin] : undefined;
            const enabled = enDrive?.outputActive ? !enDrive.high : true;
            const cur = stepperStates.get(sb.motorId) ?? createStepperState();
            stepperStates.set(
              sb.motorId,
              advanceA4988Stepper(cur, {
                powered: sb.powered,
                enabled,
                dirHigh: Boolean(dirDrive?.high),
                stepHigh: Boolean(stepDrive?.high),
                stepFreqHz: stepDrive?.freqHz,
                dtSec,
              }),
            );
          }

          if (mcuStepped) {
            lastSolved = null;
          }
        }

        postMessage({
          type: 'tickResult',
          simulatedUs: msg.durationUs,
          snapshot: buildSnapshot(serialLines, diagnostics, msg.durationUs / 1_000_000, true),
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      postMessage({ type: 'error', message });
    }
  }

  return {
    handleMessage,
    getBinaryCacheSize: () => binaryStore.size,
    getRunnerCount: () => runners.size,
  };
}

if (typeof window === 'undefined' && typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  const runtime = createSimWorkerRuntime((msg) => self.postMessage(msg));
  self.onmessage = (event: MessageEvent<SimWorkerInMessage>) => {
    runtime.handleMessage(event.data);
  };
}
