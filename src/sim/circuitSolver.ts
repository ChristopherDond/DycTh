import { COMPONENT_CATALOG, type ComponentDefinition, PlacedComponent, WireConnection } from '../catalog/components';
import { findBreadboardPinContacts } from '../scene/breadboardSnap';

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
    | 'power_overload';
  componentId?: string;
  message: string;
}

export interface PowerBudget {
  totalLoadMa: number;
  maxSupplyMa: number;
  overloaded: boolean;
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
  /** Dynamic bindings for I2C devices (OLED SSD1306, MPU6050, LCD 16x2) */
  i2cBindings: Array<{
    deviceId: string;
    deviceType: 'oled_ssd1306' | 'mpu6050' | 'lcd_16x2';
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
  /** Standalone L298N H-bridge bindings */
  l298nBindings: Array<{
    moduleId: string;
    mcuId?: string;
    supplyVoltage: number;
    pins: Record<string, string>;
  }>;
  /** Dynamic bindings for SPI devices (MicroSD, nRF24L01) */
  spiBindings: Array<{
    deviceId: string;
    deviceType: 'microsd_module' | 'nrf24_radio';
    mcuId: string;
    csPin: string;
    powered: boolean;
  }>;
  /** Inter-board UART TX -> RX links between distinct MCUs */
  uartLinks: Array<{
    fromMcuId: string;
    fromTxPin: string;
    toMcuId: string;
    toRxPin: string;
  }>;
  /** Dynamic bindings for A4988 + NEMA 17 stepper motors (E7) */
  stepperBindings: Array<{
    driverId: string;
    motorId?: string;
    mcuId?: string;
    stepPin?: string;
    dirPin?: string;
    enPin?: string;
    powered: boolean;
  }>;
  /** Dynamic bindings for DHT22 ambient sensors (E7) */
  dht22Bindings: Array<{
    sensorId: string;
    mcuId: string;
    dataPin: string;
    temperatureC: number;
    humidityPct: number;
    powered: boolean;
  }>;
  /** Dynamic bindings & live joint angles for 3-DOF articulated robot arms (E7) */
  armAngles: Record<
    string,
    { baseDeg: number; shoulderDeg: number; elbowDeg: number; gripDeg: number; powered: boolean }
  >;
  /** Estimated total load vs available supply current in mA */
  powerBudget: PowerBudget;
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

const KEYPAD_4X4_LAYOUT = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

const keyOf = (compId: string, pinId: string) => `${compId}:${pinId}`;

/**
 * Computes the internal breadboard bus group for a given pinId, or null if not a breadboard pin.
 * - tp_1..30 share top + rail
 * - tn_1..30 share top - rail
 * - bp_1..30 share bottom + rail
 * - bn_1..30 share bottom - rail
 * - 1a..1e share column 1 top strip; 1f..1j share column 1 bottom strip
 */
export function getBreadboardBusKey(compId: string, pinId: string): string | null {
  if (pinId.startsWith('tp_')) return `${compId}:rail_tp`;
  if (pinId.startsWith('tn_')) return `${compId}:rail_tn`;
  if (pinId.startsWith('bp_')) return `${compId}:rail_bp`;
  if (pinId.startsWith('bn_')) return `${compId}:rail_bn`;
  const m = /^(\d+)([a-j])$/.exec(pinId);
  if (!m) return null;
  const col = m[1];
  const half = m[2] <= 'e' ? 'top' : 'bot';
  return `${compId}:strip_${col}_${half}`;
}

class UnionFind {
  public parent: Map<string, string>;

  constructor(initial?: Map<string, string>) {
    this.parent = initial ? new Map(initial) : new Map();
  }

  find(x: string): string {
    let p = this.parent.get(x);
    if (!p) {
      this.parent.set(x, x);
      return x;
    }
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }

  peek(x: string): string {
    let cur = x;
    let p = this.parent.get(cur);
    if (!p) return cur;
    while (p !== cur) {
      cur = p;
      p = this.parent.get(cur) ?? cur;
    }
    return cur;
  }

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }

  flatten(): Map<string, string> {
    for (const k of this.parent.keys()) {
      this.find(k);
    }
    return this.parent;
  }
}

interface NetDriver {
  kind: '5v' | '3v3' | 'vbat' | 'gnd' | 'gpio' | 'pot_wiper';
  voltage: number;
  componentId: string;
  pinId: string;
  high?: boolean;
  maxCurrentMa?: number;
}

const POLARIZED_MAX_V: Partial<Record<PlacedComponent['type'], number>> = {
  oled_ssd1306: 5.5,
  mpu6050: 5.5,
  microsd_module: 5.5,
  nrf24_radio: 3.6,
  hcsr04: 5.5,
  ir_sensor: 5.5,
  servo: 6.5,
  neopixel: 5.5,
  relay_5v: 5.5,
  l298n_module: 24,
  robot_chassis: 24,
  dht22: 5.5,
  lcd_16x2: 5.5,
  robot_arm_3dof: 6.5,
};

const UART_PAIRS: Partial<Record<PlacedComponent['type'], Array<{ tx: string; rx: string }>>> = {
  arduino_uno: [{ tx: 'D1', rx: 'D0' }],
  arduino_nano: [{ tx: 'D1', rx: 'D0' }],
  arduino_mega: [
    { tx: 'D1', rx: 'D0' },
    { tx: 'D18', rx: 'D19' },
    { tx: 'D16', rx: 'D17' },
    { tx: 'D14', rx: 'D15' },
  ],
  rpi_pico: [
    { tx: 'GP0', rx: 'GP1' },
    { tx: 'GP4', rx: 'GP5' },
  ],
  rpi_pico_w: [
    { tx: 'GP0', rx: 'GP1' },
    { tx: 'GP4', rx: 'GP5' },
  ],
  esp32_devkit: [{ tx: 'G17', rx: 'G16' }],
  esp32_s3: [
    { tx: 'G43', rx: 'G44' },
    { tx: 'G17', rx: 'G18' },
  ],
  rpi_sbc: [{ tx: 'GPIO14', rx: 'GPIO15' }],
};

interface StaticDriverGroup {
  kind: 'static';
  entries: Array<{ net: string; driver: NetDriver }>;
}

interface McuDriverGroup {
  kind: 'mcu';
  compId: string;
  maxPinCurrentMa: number;
  entries: Array<
    | { isGpio: false; net: string; driver: NetDriver }
    | { isGpio: true; pinId: string; net: string }
  >;
}

type DriverGroup = StaticDriverGroup | McuDriverGroup;

interface McuCachedMeta {
  compIndex: number;
  compId: string;
  logicVoltage: number;
  overvoltagePins: Array<{ pinId: string; maxVoltage: number; net: string }>;
  inputPins: Array<{ pinId: string; net: string }>;
}

interface BaseCircuitGraph {
  baseParent: Map<string, string>;
  baseUf: UnionFind;
  hasPreResolve: boolean;
  hasRelays: boolean;
  pinNetsByCompId: Map<string, Map<string, string>>;
  driverGroups: DriverGroup[];
  resistorAdj: Map<string, Array<{ toNet: string; ohm: number }>>;
  netToMcuPin: Map<string, { mcuId: string; pinId: string }>;
  uartLinks: SolvedCircuit['uartLinks'];
  mcuMeta: McuCachedMeta[];
}

const BASE_GRAPH_CACHE_MAX = 4;
const baseGraphCache = new Map<string, BaseCircuitGraph>();

/** Clears the internal memoized circuit-topology cache (useful for isolated tests/benchmarks). */
export function clearCircuitSolverCache(): void {
  baseGraphCache.clear();
}

function computeBaseGraphKey(components: PlacedComponent[], wires: WireConnection[]): string {
  const parts: string[] = [String(components.length), String(wires.length)];
  for (let i = 0; i < components.length; i++) {
    const c = components[i];
    const def = COMPONENT_CATALOG[c.type];
    parts.push(`${c.id}\x1f${c.type}`);
    if (c.type === 'breadboard' || def.breadboardFootprint) {
      parts.push(`${c.position[0]},${c.position[1]},${c.position[2]},${c.rotationY}`);
    }
    if (c.type === 'button') parts.push(c.props?.pressed ? 'b1' : 'b0');
    else if (c.type === 'keypad_4x4') parts.push(`k${c.props?.pressedKey ?? ''}`);
    else if (c.type === 'resistor') parts.push(`r${c.props?.resistanceOhm ?? 220}`);
    else if (c.type === 'battery_lipo') parts.push(`v${c.props?.batteryVoltage ?? 7.4}`);
  }
  for (let i = 0; i < wires.length; i++) {
    const w = wires[i];
    parts.push(`${w.fromComponentId}:${w.fromPinId}>${w.toComponentId}:${w.toPinId}`);
  }
  return parts.join('\x1e');
}

function buildStaticDriver(
  comp: PlacedComponent,
  pinId: string,
  role: string,
): NetDriver | null {
  if (role === 'power_5v') {
    return {
      kind: '5v',
      voltage: 5.0,
      componentId: comp.id,
      pinId,
      maxCurrentMa: comp.type === 'battery_5v' ? 1000 : 500,
    };
  }
  if (role === 'power_3v3') {
    return {
      kind: '3v3',
      voltage: 3.3,
      componentId: comp.id,
      pinId,
      maxCurrentMa: 300,
    };
  }
  if (role === 'power_vbat') {
    return {
      kind: 'vbat',
      voltage: comp.props?.batteryVoltage ?? 7.4,
      componentId: comp.id,
      pinId,
      maxCurrentMa: 2000,
    };
  }
  if (role === 'gnd') {
    return { kind: 'gnd', voltage: 0, componentId: comp.id, pinId };
  }
  return null;
}

function buildBaseCircuitGraph(
  components: PlacedComponent[],
  wires: WireConnection[],
): BaseCircuitGraph {
  const baseUf = new UnionFind();
  const compIds = new Set<string>();
  let hasPreResolve = false;
  let hasRelays = false;

  // 1. Register pins, breadboard internal strips, and closed pushbuttons
  for (const comp of components) {
    compIds.add(comp.id);
    if (comp.type === 'relay_5v') {
      hasPreResolve = true;
      hasRelays = true;
    } else if (comp.type === 'regulator_7805') {
      hasPreResolve = true;
    }
    const def = COMPONENT_CATALOG[comp.type];
    for (const pin of def.pins) {
      const k = keyOf(comp.id, pin.id);
      baseUf.find(k);
      if (comp.type === 'breadboard') {
        const bus = getBreadboardBusKey(comp.id, pin.id);
        if (bus) baseUf.union(k, bus);
      }
    }
    if (comp.type === 'button' && comp.props?.pressed) {
      baseUf.union(keyOf(comp.id, 'A'), keyOf(comp.id, 'B'));
    }
    if (comp.type === 'keypad_4x4' && comp.props?.pressedKey) {
      const k = comp.props.pressedKey;
      for (let r = 0; r < 4; r++) {
        const c = KEYPAD_4X4_LAYOUT[r].indexOf(k);
        if (c >= 0) {
          baseUf.union(keyOf(comp.id, `R${r + 1}`), keyOf(comp.id, `C${c + 1}`));
          break;
        }
      }
    }
  }

  for (const contact of findBreadboardPinContacts(components)) {
    baseUf.union(
      keyOf(contact.componentId, contact.pinId),
      keyOf(contact.breadboardId, contact.breadboardPinId),
    );
  }

  for (const w of wires) {
    if (compIds.has(w.fromComponentId) && compIds.has(w.toComponentId)) {
      baseUf.union(keyOf(w.fromComponentId, w.fromPinId), keyOf(w.toComponentId, w.toPinId));
    }
  }

  const baseParent = baseUf.flatten();
  const pinNetsByCompId = new Map<string, Map<string, string>>();
  const driverGroups: DriverGroup[] = [];
  const resistorAdj = new Map<string, Array<{ toNet: string; ohm: number }>>();
  const netToMcuPin = new Map<string, { mcuId: string; pinId: string }>();
  const mcuMeta: McuCachedMeta[] = [];

  if (!hasRelays) {
    const mcuComps: PlacedComponent[] = [];
    for (let i = 0; i < components.length; i++) {
      const comp = components[i];
      const def: ComponentDefinition = COMPONENT_CATALOG[comp.type];
      if (comp.type === 'breadboard') continue;

      const pinMap = new Map<string, string>();
      pinNetsByCompId.set(comp.id, pinMap);

      if (def.isMcu) {
        mcuComps.push(comp);
        const mcuEntries: McuDriverGroup['entries'] = [];
        const overvoltagePins: McuCachedMeta['overvoltagePins'] = [];
        const inputPins: McuCachedMeta['inputPins'] = [];

        for (const pin of def.pins) {
          const net = baseUf.peek(keyOf(comp.id, pin.id));
          pinMap.set(pin.id, net);
          if (pin.maxVoltage) {
            overvoltagePins.push({ pinId: pin.id, maxVoltage: pin.maxVoltage, net });
          }
          const sd = buildStaticDriver(comp, pin.id, pin.role);
          if (sd) {
            mcuEntries.push({ isGpio: false, net, driver: sd });
          } else {
            mcuEntries.push({ isGpio: true, pinId: pin.id, net });
          }
          if (pin.role !== 'power_5v' && pin.role !== 'power_3v3' && pin.role !== 'gnd') {
            if (!netToMcuPin.has(net)) {
              netToMcuPin.set(net, { mcuId: comp.id, pinId: pin.id });
            }
            inputPins.push({ pinId: pin.id, net });
          }
        }
        driverGroups.push({
          kind: 'mcu',
          compId: comp.id,
          maxPinCurrentMa: def.maxPinCurrentMa ?? 40,
          entries: mcuEntries,
        });
        mcuMeta.push({
          compIndex: i,
          compId: comp.id,
          logicVoltage: def.logicVoltage ?? 5.0,
          overvoltagePins,
          inputPins,
        });
      } else {
        const staticEntries: Array<{ net: string; driver: NetDriver }> = [];
        for (const pin of def.pins) {
          const net = baseUf.peek(keyOf(comp.id, pin.id));
          pinMap.set(pin.id, net);
          const sd = buildStaticDriver(comp, pin.id, pin.role);
          if (sd) staticEntries.push({ net, driver: sd });
        }
        if (staticEntries.length > 0) {
          driverGroups.push({ kind: 'static', entries: staticEntries });
        }
        if (comp.type === 'resistor') {
          const n1 = pinMap.get('P1')!;
          const n2 = pinMap.get('P2')!;
          const ohm = Math.max(1, comp.props?.resistanceOhm ?? 220);
          const adj1 = resistorAdj.get(n1);
          if (adj1) adj1.push({ toNet: n2, ohm });
          else resistorAdj.set(n1, [{ toNet: n2, ohm }]);
          const adj2 = resistorAdj.get(n2);
          if (adj2) adj2.push({ toNet: n1, ohm });
          else resistorAdj.set(n2, [{ toNet: n1, ohm }]);
        }
      }
    }

    const uartLinks: SolvedCircuit['uartLinks'] = [];
    for (const srcMcu of mcuComps) {
      const srcPairs = UART_PAIRS[srcMcu.type] ?? [];
      const srcPinMap = pinNetsByCompId.get(srcMcu.id);
      for (const sp of srcPairs) {
        const txNet = srcPinMap?.get(sp.tx);
        if (!txNet) continue;
        for (const dstMcu of mcuComps) {
          if (dstMcu.id === srcMcu.id) continue;
          const dstPairs = UART_PAIRS[dstMcu.type] ?? [];
          const dstPinMap = pinNetsByCompId.get(dstMcu.id);
          for (const dp of dstPairs) {
            if (dstPinMap?.get(dp.rx) === txNet) {
              uartLinks.push({
                fromMcuId: srcMcu.id,
                fromTxPin: sp.tx,
                toMcuId: dstMcu.id,
                toRxPin: dp.rx,
              });
            }
          }
        }
      }
    }

    return {
      baseParent,
      baseUf,
      hasPreResolve,
      hasRelays,
      pinNetsByCompId,
      driverGroups,
      resistorAdj,
      netToMcuPin,
      uartLinks,
      mcuMeta,
    };
  }

  return {
    baseParent,
    baseUf,
    hasPreResolve,
    hasRelays,
    pinNetsByCompId,
    driverGroups,
    resistorAdj,
    netToMcuPin,
    uartLinks: [],
    mcuMeta,
  };
}

function getBaseCircuitGraph(
  components: PlacedComponent[],
  wires: WireConnection[],
  useCache: boolean,
): BaseCircuitGraph {
  if (!useCache) {
    return buildBaseCircuitGraph(components, wires);
  }
  const key = computeBaseGraphKey(components, wires);
  const cached = baseGraphCache.get(key);
  if (cached) return cached;

  const built = buildBaseCircuitGraph(components, wires);
  if (baseGraphCache.size >= BASE_GRAPH_CACHE_MAX) {
    const oldest = baseGraphCache.keys().next().value;
    if (oldest !== undefined) baseGraphCache.delete(oldest);
  }
  baseGraphCache.set(key, built);
  return built;
}

function findShortestResistorPath(
  startNet: string,
  resistorAdj: Map<string, Array<{ toNet: string; ohm: number }>>,
  onVisit: (net: string, ohm: number) => boolean,
): void {
  if (!resistorAdj.has(startNet)) return;
  const dist = new Map<string, number>([[startNet, 0]]);
  const queue: Array<{ net: string; ohm: number }> = [{ net: startNet, ohm: 0 }];

  while (queue.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].ohm < queue[bestIdx].ohm) bestIdx = i;
    }
    const cur = queue[bestIdx];
    queue[bestIdx] = queue[queue.length - 1];
    queue.pop();

    if (cur.ohm > (dist.get(cur.net) ?? Infinity)) continue;
    if (onVisit(cur.net, cur.ohm)) return;

    const edges = resistorAdj.get(cur.net);
    if (!edges) continue;
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      const nextOhm = cur.ohm + edge.ohm;
      if (nextOhm < (dist.get(edge.toNet) ?? Infinity)) {
        dist.set(edge.toNet, nextOhm);
        queue.push({ net: edge.toNet, ohm: nextOhm });
      }
    }
  }
}

function buildCircuitGraph(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>>,
  useCache = true,
) {
  const base = getBaseCircuitGraph(components, wires, useCache);
  const hasRelays = base.hasRelays;
  const uf = hasRelays ? new UnionFind(base.baseParent) : base.baseUf;
  const getPinNet = (compId: string, pinId: string): string =>
    hasRelays
      ? uf.find(keyOf(compId, pinId))
      : base.pinNetsByCompId.get(compId)?.get(pinId) ?? base.baseUf.peek(keyOf(compId, pinId));

  // 2. Resolve 7805 linear regulators & 5V relays before final net driver merge
  const faults: CircuitFault[] = [];
  const activeRegulators = new Set<string>();
  const relayStates: Record<string, boolean> = {};
  if (base.hasPreResolve) {
    const preNetMaxV = new Map<string, number>();
    const preNetHasGnd = new Set<string>();
    for (const comp of components) {
      if (comp.type === 'breadboard') continue;
      const def = COMPONENT_CATALOG[comp.type];
      for (const pin of def.pins) {
        const net = getPinNet(comp.id, pin.id);
        if (pin.role === 'power_5v') preNetMaxV.set(net, Math.max(preNetMaxV.get(net) ?? 0, 5));
        else if (pin.role === 'power_3v3') preNetMaxV.set(net, Math.max(preNetMaxV.get(net) ?? 0, 3.3));
        else if (pin.role === 'power_vbat') {
          const vBat = comp.props?.batteryVoltage ?? 7.4;
          preNetMaxV.set(net, Math.max(preNetMaxV.get(net) ?? 0, vBat));
        } else if (pin.role === 'gnd') preNetHasGnd.add(net);
        else if (def.isMcu) {
          const drive = mcuOutputs[comp.id]?.[pin.id];
          if (drive?.outputActive) {
            if (drive.high) preNetMaxV.set(net, Math.max(preNetMaxV.get(net) ?? 0, drive.voltage));
            else preNetHasGnd.add(net);
          }
        }
      }
    }
    for (const comp of components) {
      if (comp.type !== 'regulator_7805') continue;
      const inNet = getPinNet(comp.id, 'IN');
      const gndNet = getPinNet(comp.id, 'GND');
      const inV = preNetMaxV.get(inNet) ?? 0;
      const gndV = preNetMaxV.get(gndNet) ?? 0;
      if (preNetHasGnd.has(inNet) && gndV >= 2.0) {
        faults.push({
          id: `revpol-${comp.id}`,
          severity: 'error',
          kind: 'reverse_polarity',
          componentId: comp.id,
          message: `Polaridade reversa no ${comp.label}: IN no GND e GND em ${gndV.toFixed(1)}V!`,
        });
      } else if (inV > 24) {
        faults.push({
          id: `ov-${comp.id}`,
          severity: 'error',
          kind: 'overvoltage',
          componentId: comp.id,
          message: `Sobretensão no ${comp.label} (${inV.toFixed(1)}V > 24V máx)!`,
        });
      } else if (inV >= 6.5 && preNetHasGnd.has(gndNet)) {
        activeRegulators.add(comp.id);
        const outNet = getPinNet(comp.id, 'OUT');
        preNetMaxV.set(outNet, Math.max(preNetMaxV.get(outNet) ?? 0, 5.0));
      }
    }
    if (hasRelays) {
      for (const comp of components) {
        if (comp.type !== 'relay_5v') continue;
        const vccNet = uf.find(keyOf(comp.id, 'VCC'));
        const gndNet = uf.find(keyOf(comp.id, 'GND'));
        const inNet = uf.find(keyOf(comp.id, 'IN'));
        const active =
          (preNetMaxV.get(vccNet) ?? 0) >= 3.0 &&
          preNetHasGnd.has(gndNet) &&
          (preNetMaxV.get(inNet) ?? 0) >= 2.0;
        relayStates[comp.id] = active;
        uf.union(keyOf(comp.id, 'COM'), keyOf(comp.id, active ? 'NO' : 'NC'));
      }
    }
  }

  // 3. Identify sources driving each net
  const netDrivers = new Map<string, NetDriver[]>();
  const addDriver = (net: string, driver: NetDriver) => {
    const arr = netDrivers.get(net);
    if (arr) arr.push(driver);
    else netDrivers.set(net, [driver]);
  };

  if (!hasRelays) {
    if (activeRegulators.size > 0) {
      for (const regId of activeRegulators) {
        addDriver(getPinNet(regId, 'OUT'), {
          kind: '5v',
          voltage: 5.0,
          componentId: regId,
          pinId: 'OUT',
          maxCurrentMa: 1000,
        });
      }
    }
    for (let i = 0; i < base.driverGroups.length; i++) {
      const grp = base.driverGroups[i];
      if (grp.kind === 'static') {
        for (let j = 0; j < grp.entries.length; j++) {
          const e = grp.entries[j];
          addDriver(e.net, e.driver);
        }
      } else {
        const compOutputs = mcuOutputs[grp.compId];
        for (let j = 0; j < grp.entries.length; j++) {
          const e = grp.entries[j];
          if (!e.isGpio) {
            addDriver(e.net, e.driver);
          } else if (compOutputs) {
            const drive = compOutputs[e.pinId];
            if (drive?.outputActive) {
              addDriver(e.net, {
                kind: 'gpio',
                voltage: drive.voltage,
                high: drive.high,
                componentId: grp.compId,
                pinId: e.pinId,
                maxCurrentMa: grp.maxPinCurrentMa,
              });
            }
          }
        }
      }
    }
  } else {
    for (const comp of components) {
      if (comp.type === 'breadboard') continue;
      const def = COMPONENT_CATALOG[comp.type];
      if (comp.type === 'regulator_7805' && activeRegulators.has(comp.id)) {
        addDriver(uf.find(keyOf(comp.id, 'OUT')), {
          kind: '5v',
          voltage: 5.0,
          componentId: comp.id,
          pinId: 'OUT',
          maxCurrentMa: 1000,
        });
      }
      const compOutputs = def.isMcu ? mcuOutputs[comp.id] : undefined;
      for (const pin of def.pins) {
        const net = uf.find(keyOf(comp.id, pin.id));
        const sd = buildStaticDriver(comp, pin.id, pin.role);
        if (sd) {
          addDriver(net, sd);
        } else if (compOutputs) {
          const drive = compOutputs[pin.id];
          if (drive?.outputActive) {
            addDriver(net, {
              kind: 'gpio',
              voltage: drive.voltage,
              high: drive.high,
              componentId: comp.id,
              pinId: pin.id,
              maxCurrentMa: def.maxPinCurrentMa ?? 40,
            });
          }
        }
      }
    }
  }

  const netVoltagePreliminary = (net: string): number | undefined => {
    const drivers = netDrivers.get(net);
    return drivers && drivers.length > 0 ? drivers[0].voltage : undefined;
  };

  // Resolve potentiometer wiper & LDR AO analog dividers once supply nets are known
  for (const comp of components) {
    if (comp.type !== 'potentiometer' && comp.type !== 'ldr') continue;
    const outPin = comp.type === 'potentiometer' ? 'WIPER' : 'AO';
    const alpha = comp.type === 'potentiometer'
      ? Math.max(0, Math.min(1, comp.props?.potValue ?? 0.5))
      : Math.max(0, Math.min(1, comp.props?.lightLevel ?? 0.5));
    const vHigh = netVoltagePreliminary(getPinNet(comp.id, 'VCC'));
    const vLow = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
    if (vHigh !== undefined && vLow !== undefined) {
      addDriver(getPinNet(comp.id, outPin), {
        kind: 'pot_wiper',
        voltage: vLow + (vHigh - vLow) * alpha,
        componentId: comp.id,
        pinId: outPin,
      });
    }
  }

  // 4. Detect direct short circuits & net voltages
  const netVoltages = new Map<string, number>();

  for (const [net, drivers] of netDrivers.entries()) {
    const hasGnd = drivers.some((d) => d.kind === 'gnd' || (d.kind === 'gpio' && !d.high));
    const has5v = drivers.some((d) => d.kind === '5v');
    const has3v3 = drivers.some((d) => d.kind === '3v3');
    const hasVbat = drivers.some((d) => d.kind === 'vbat');
    const hasGpioHigh = drivers.some((d) => d.kind === 'gpio' && d.high);

    if ((has5v || has3v3 || hasVbat || hasGpioHigh) && hasGnd) {
      const culprit = drivers.find((d) => d.kind !== 'gnd');
      faults.push({
        id: `short-${net}`,
        severity: 'error',
        kind: 'short_circuit',
        componentId: culprit?.componentId,
        message: `Curto-circuito detectado! Alimentação/saída HIGH conectada diretamente ao GND/LOW.`,
      });
      netVoltages.set(net, 0);
      continue;
    }

    if ((has5v && has3v3) || (hasVbat && (has5v || has3v3))) {
      faults.push({
        id: `rail-conflict-${net}`,
        severity: 'error',
        kind: 'short_circuit',
        message: hasVbat
          ? `Conflito de barramento: Bateria LiPo conectada diretamente a 5V/3.3V! Use um Regulador 7805.`
          : `Conflito de barramento: 5V conectado diretamente a 3.3V!`,
      });
      netVoltages.set(net, drivers.reduce((m, d) => Math.max(m, d.voltage), 0));
      continue;
    }

    netVoltages.set(net, drivers.reduce((m, d) => Math.max(m, d.voltage), 0));
  }

  // 5. Build resistor graph between nets (reuse cached adjacency when no relays exist)
  let resistorAdj = base.resistorAdj;
  if (hasRelays) {
    resistorAdj = new Map<string, Array<{ toNet: string; ohm: number }>>();
    for (const comp of components) {
      if (comp.type !== 'resistor') continue;
      const n1 = uf.find(keyOf(comp.id, 'P1'));
      const n2 = uf.find(keyOf(comp.id, 'P2'));
      const ohm = Math.max(1, comp.props?.resistanceOhm ?? 220);
      resistorAdj.set(n1, [...(resistorAdj.get(n1) ?? []), { toNet: n2, ohm }]);
      resistorAdj.set(n2, [...(resistorAdj.get(n2) ?? []), { toNet: n1, ohm }]);
    }
  }

  const effectiveSource = (targetNet: string): { voltage: number; seriesOhm: number; driver?: NetDriver } | null => {
    const directV = netVoltages.get(targetNet);
    if (directV !== undefined) {
      const drivers = netDrivers.get(targetNet) ?? [];
      return { voltage: directV, seriesOhm: 0, driver: drivers[0] };
    }
    let found: { voltage: number; seriesOhm: number; driver?: NetDriver } | null = null;
    findShortestResistorPath(targetNet, resistorAdj, (net, ohm) => {
      const v = netVoltages.get(net);
      if (v !== undefined) {
        const drivers = netDrivers.get(net) ?? [];
        found = { voltage: v, seriesOhm: ohm, driver: drivers[0] };
        return true;
      }
      return false;
    });
    return found;
  };

  return {
    base,
    hasRelays,
    uf,
    getPinNet,
    netVoltages,
    resistorAdj,
    effectiveSource,
    faults,
    relayStates,
    activeRegulators,
  };
}

/**
 * Virtual multimeter probe helper: computes voltage difference, continuity, and resistance between two component pins.
 */
export function measureCircuitNodes(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>>,
  nodeA: string,
  nodeB: string,
): NodeMeasurement {
  const { uf, hasRelays, resistorAdj, effectiveSource } = buildCircuitGraph(components, wires, mcuOutputs);
  const netA = hasRelays ? uf.find(nodeA) : uf.peek(nodeA);
  const netB = hasRelays ? uf.find(nodeB) : uf.peek(nodeB);
  const continuity = netA === netB;
  const voltageA = effectiveSource(netA)?.voltage ?? null;
  const voltageB = effectiveSource(netB)?.voltage ?? null;
  const voltageDiff = voltageA !== null && voltageB !== null ? voltageA - voltageB : null;

  let resistanceOhm: number | null = continuity ? 0 : null;
  if (!continuity) {
    findShortestResistorPath(netA, resistorAdj, (net, ohm) => {
      if (net === netB) {
        resistanceOhm = ohm;
        return true;
      }
      return false;
    });
  }

  return { nodeA, nodeB, voltageA, voltageB, voltageDiff, continuity, resistanceOhm };
}

/**
 * Uncached electrical netlist & safety solver (kept for cache equivalence tests and benchmarks).
 */
export function solveCircuitUncached(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>> = {},
): SolvedCircuit {
  return solveCircuitInternal(components, wires, mcuOutputs, false);
}

/**
 * Pure electrical netlist & safety solver.
 * Builds conductive nets from wires, breadboard busbars, relays, and closed switches,
 * computes resistor-limited LED currents, detects shorts/overvoltage/overcurrent,
 * and resolves dynamic MCU pin bindings for sensors and actuators.
 */
export function solveCircuit(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>> = {},
): SolvedCircuit {
  return solveCircuitInternal(components, wires, mcuOutputs, true);
}

function solveCircuitInternal(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>>,
  useCache: boolean,
): SolvedCircuit {
  const {
    base,
    hasRelays,
    getPinNet,
    netVoltages,
    effectiveSource,
    faults,
    relayStates,
    activeRegulators,
  } = buildCircuitGraph(components, wires, mcuOutputs, useCache);

  // Check MCU pin overvoltage
  if (!hasRelays) {
    for (let i = 0; i < base.mcuMeta.length; i++) {
      const mcu = base.mcuMeta[i];
      const label = components[mcu.compIndex].label;
      for (let j = 0; j < mcu.overvoltagePins.length; j++) {
        const p = mcu.overvoltagePins[j];
        const v = netVoltages.get(p.net);
        if (v !== undefined && v > p.maxVoltage) {
          faults.push({
            id: `ov-${mcu.compId}-${p.pinId}`,
            severity: 'error',
            kind: 'overvoltage',
            componentId: mcu.compId,
            message: `Sobretensão no pino ${label}:${p.pinId} (${v.toFixed(1)}V > máx ${p.maxVoltage}V)!`,
          });
        }
      }
    }
  } else {
    for (const comp of components) {
      const def = COMPONENT_CATALOG[comp.type];
      if (!def.isMcu) continue;
      for (const pin of def.pins) {
        if (!pin.maxVoltage) continue;
        const net = getPinNet(comp.id, pin.id);
        const v = netVoltages.get(net);
        if (v !== undefined && v > pin.maxVoltage) {
          faults.push({
            id: `ov-${comp.id}-${pin.id}`,
            severity: 'error',
            kind: 'overvoltage',
            componentId: comp.id,
            message: `Sobretensão no pino ${comp.label}:${pin.id} (${v.toFixed(1)}V > máx ${pin.maxVoltage}V)!`,
          });
        }
      }
    }
  }

  // 6. Solve LED states (brightness + overcurrent burnout)
  const ledStates: Record<string, LedVisualState> = {};
  const pinLoadMa = new Map<string, number>();

  for (const comp of components) {
    if (comp.type !== 'led') continue;
    const anodeNet = getPinNet(comp.id, 'A');
    const cathodeNet = getPinNet(comp.id, 'K');
    const srcA = effectiveSource(anodeNet);
    const srcK = effectiveSource(cathodeNet);

    if (!srcA || !srcK) {
      ledStates[comp.id] = { brightness: 0, currentMa: 0, burnedOut: false };
      continue;
    }

    const vDiff = srcA.voltage - srcK.voltage;
    const vf = 2.0;
    if (vDiff <= vf) {
      ledStates[comp.id] = { brightness: 0, currentMa: 0, burnedOut: false };
      continue;
    }

    const totalR = srcA.seriesOhm + srcK.seriesOhm;
    const effectiveR = Math.max(15, totalR); // internal source + LED dynamic resistance ~15 ohm
    const currentMa = ((vDiff - vf) / effectiveR) * 1000;
    const burnedOut = totalR < 40 && currentMa > 35;

    if (burnedOut) {
      faults.push({
        id: `led-burn-${comp.id}`,
        severity: 'error',
        kind: 'led_overcurrent',
        componentId: comp.id,
        message: `${comp.label} queimou por sobrecorrente (${currentMa.toFixed(0)}mA > 35mA)! Adicione um resistor (ex: 220Ω).`,
      });
    }

    const activeDriver = srcA.driver?.kind === 'gpio' ? srcA.driver : srcK.driver?.kind === 'gpio' ? srcK.driver : undefined;
    if (activeDriver) {
      const pk = keyOf(activeDriver.componentId, activeDriver.pinId);
      const nextMa = (pinLoadMa.get(pk) ?? 0) + currentMa;
      pinLoadMa.set(pk, nextMa);
      if (nextMa > (activeDriver.maxCurrentMa ?? 40)) {
        faults.push({
          id: `pin-oc-${pk}`,
          severity: 'warning',
          kind: 'pin_overcurrent',
          componentId: activeDriver.componentId,
          message: `Sobrecorrente no pino ${activeDriver.pinId} (${nextMa.toFixed(0)}mA > ${activeDriver.maxCurrentMa}mA).`,
        });
      }
    }

    ledStates[comp.id] = {
      brightness: burnedOut ? 0 : Math.max(0.05, Math.min(1, currentMa / 16)),
      currentMa,
      burnedOut,
    };
  }

  // Helper to locate which MCU pin drives a given net
  let relayNetToMcuPin: Map<string, { mcuId: string; pinId: string }> | null = null;
  if (hasRelays) {
    relayNetToMcuPin = new Map();
    for (const comp of components) {
      const def = COMPONENT_CATALOG[comp.type];
      if (!def.isMcu) continue;
      for (const pin of def.pins) {
        if (pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'gnd') continue;
        const net = getPinNet(comp.id, pin.id);
        if (!relayNetToMcuPin.has(net)) {
          relayNetToMcuPin.set(net, { mcuId: comp.id, pinId: pin.id });
        }
      }
    }
  }
  const activeNetToMcuPin = relayNetToMcuPin ?? base.netToMcuPin;

  const findConnectedMcuPin = (
    targetNet: string,
  ): { mcuId: string; pinId: string; drive?: McuPinDrive } | null => {
    const hit = activeNetToMcuPin.get(targetNet);
    if (!hit) return null;
    return { mcuId: hit.mcuId, pinId: hit.pinId, drive: mcuOutputs[hit.mcuId]?.[hit.pinId] };
  };

  for (const comp of components) {
    const maxV = POLARIZED_MAX_V[comp.type];
    if (maxV === undefined) continue;
    const vccV = netVoltages.get(getPinNet(comp.id, 'VCC'));
    const gndV = netVoltages.get(getPinNet(comp.id, 'GND'));
    if (vccV === 0 && gndV !== undefined && gndV >= 2.5) {
      faults.push({
        id: `revpol-${comp.id}`,
        severity: 'error',
        kind: 'reverse_polarity',
        componentId: comp.id,
        message: `Polaridade reversa em ${comp.label}: VCC no GND e GND em ${gndV.toFixed(1)}V!`,
      });
    } else if (vccV !== undefined && vccV > maxV) {
      faults.push({
        id: `ov-mod-${comp.id}`,
        severity: 'error',
        kind: 'overvoltage',
        componentId: comp.id,
        message: `Sobretensão em ${comp.label} (${vccV.toFixed(1)}V > máx ${maxV}V)!`,
      });
    }
  }

  const isPoweredPair = (vccNet: string, gndNet: string): boolean => {
    const vcc = netVoltages.get(vccNet) ?? 0;
    const gnd = netVoltages.get(gndNet);
    return vcc >= 3.0 && gnd === 0;
  };

  // 7. Solve Servo angles & bindings (from PWM pulse width or duty cycle on SIG pin)
  const servoAngles: Record<string, number> = {};
  const servoBindings: SolvedCircuit['servoBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'servo') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const sigNet = getPinNet(comp.id, 'SIG');
    const powered = isPoweredPair(vccNet, gndNet);
    const mcuPin = findConnectedMcuPin(sigNet);
    if (mcuPin) {
      servoBindings.push({
        servoId: comp.id,
        mcuId: mcuPin.mcuId,
        sigPin: mcuPin.pinId,
        powered,
      });
    }
    if (!powered) {
      servoAngles[comp.id] = 0;
      continue;
    }
    const drive = mcuPin?.drive;
    if (!drive) {
      servoAngles[comp.id] = 0;
      continue;
    }
    if (drive.pulseWidthUs >= 400 && drive.pulseWidthUs <= 2600) {
      const norm = Math.max(0, Math.min(1, (drive.pulseWidthUs - 544) / (2400 - 544)));
      servoAngles[comp.id] = norm * 180;
    } else {
      servoAngles[comp.id] = Math.max(0, Math.min(1, drive.duty)) * 180;
    }
  }

  // 8. Solve Buzzer frequencies
  const buzzerFreqs: Record<string, number> = {};
  for (const comp of components) {
    if (comp.type !== 'buzzer') continue;
    const posNet = getPinNet(comp.id, 'POS');
    const negNet = getPinNet(comp.id, 'NEG');
    const negV = netVoltages.get(negNet);
    const mcuPin = findConnectedMcuPin(posNet);
    if (negV === 0 && mcuPin?.drive && mcuPin.drive.freqHz >= 40) {
      buzzerFreqs[comp.id] = Math.min(6000, mcuPin.drive.freqHz);
    } else {
      buzzerFreqs[comp.id] = 0;
    }
  }

  // 9. Resolve MCU input pin states (from Buttons, Potentiometers, Pull resistors, or direct rails)
  const mcuInputs: Record<string, Record<string, { voltage: number; high: boolean }>> = {};
  if (!hasRelays) {
    for (let i = 0; i < base.mcuMeta.length; i++) {
      const mcu = base.mcuMeta[i];
      const inputs: Record<string, { voltage: number; high: boolean }> = {};
      const compOut = mcuOutputs[mcu.compId];
      for (let j = 0; j < mcu.inputPins.length; j++) {
        const p = mcu.inputPins[j];
        if (compOut?.[p.pinId]?.outputActive) continue;
        const src = effectiveSource(p.net);
        if (
          src &&
          !(src.driver?.kind === 'gpio' && src.driver.componentId === mcu.compId && src.driver.pinId === p.pinId)
        ) {
          inputs[p.pinId] = {
            voltage: src.voltage,
            high: src.voltage >= mcu.logicVoltage * 0.5,
          };
        }
      }
      mcuInputs[mcu.compId] = inputs;
    }
  } else {
    for (const comp of components) {
      const def = COMPONENT_CATALOG[comp.type];
      if (!def.isMcu) continue;
      const inputs: Record<string, { voltage: number; high: boolean }> = {};
      const vLogic = def.logicVoltage ?? 5.0;

      for (const pin of def.pins) {
        if (pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'gnd') continue;
        if (mcuOutputs[comp.id]?.[pin.id]?.outputActive) continue;
        const net = getPinNet(comp.id, pin.id);
        const src = effectiveSource(net);
        if (
          src &&
          !(src.driver?.kind === 'gpio' && src.driver.componentId === comp.id && src.driver.pinId === pin.id)
        ) {
          inputs[pin.id] = {
            voltage: src.voltage,
            high: src.voltage >= vLogic * 0.5,
          };
        }
      }
      mcuInputs[comp.id] = inputs;
    }
  }

  // 10. Resolve dynamic Robot Chassis, L298N, HC-SR04, IR, I2C, and NeoPixel bindings
  const resolveHBridge = (comp: PlacedComponent) => {
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    if (!isPoweredPair(vccNet, gndNet)) return null;
    const pinIds = ['IN1', 'IN2', 'ENA', 'IN3', 'IN4', 'ENB'] as const;
    const resolvedPins: Record<string, string> = {};
    let mcuId: string | undefined;
    for (const pid of pinIds) {
      const hit = findConnectedMcuPin(getPinNet(comp.id, pid));
      if (hit) {
        mcuId = mcuId ?? hit.mcuId;
        if (hit.mcuId === mcuId) {
          resolvedPins[pid.toLowerCase()] = hit.pinId;
        }
      }
    }
    if (comp.type === 'robot_chassis') {
      const encMap = [
        ['ENC_LA', 'encLA'],
        ['ENC_LB', 'encLB'],
        ['ENC_RA', 'encRA'],
        ['ENC_RB', 'encRB'],
      ] as const;
      for (const [pinName, keyName] of encMap) {
        const hit = findConnectedMcuPin(getPinNet(comp.id, pinName));
        if (hit && (!mcuId || hit.mcuId === mcuId)) {
          mcuId = mcuId ?? hit.mcuId;
          resolvedPins[keyName] = hit.pinId;
        }
      }
    }
    return {
      mcuId,
      supplyVoltage: netVoltages.get(vccNet) ?? 0,
      pins: resolvedPins,
    };
  };

  const robotBindings: SolvedCircuit['robotBindings'] = {};
  const chassis = components.find((c) => c.type === 'robot_chassis');
  if (chassis) {
    const hb = resolveHBridge(chassis);
    if (hb) {
      robotBindings.chassisId = chassis.id;
      robotBindings.mcuId = hb.mcuId;
      robotBindings.supplyVoltage = hb.supplyVoltage;
      robotBindings.pins = hb.pins;
    }
  }

  const l298nBindings: SolvedCircuit['l298nBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'l298n_module') continue;
    const hb = resolveHBridge(comp);
    if (hb) {
      l298nBindings.push({ moduleId: comp.id, ...hb });
    }
  }

  const hcsr04Bindings: SolvedCircuit['hcsr04Bindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'hcsr04') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const trigHit = findConnectedMcuPin(getPinNet(comp.id, 'TRIG'));
    const echoHit = findConnectedMcuPin(getPinNet(comp.id, 'ECHO'));
    if (trigHit && echoHit && trigHit.mcuId === echoHit.mcuId) {
      hcsr04Bindings.push({
        sensorId: comp.id,
        mcuId: trigHit.mcuId,
        trigPin: trigHit.pinId,
        echoPin: echoHit.pinId,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const irBindings: SolvedCircuit['irBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'ir_sensor') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const outHit = findConnectedMcuPin(getPinNet(comp.id, 'OUT'));
    if (outHit) {
      irBindings.push({
        sensorId: comp.id,
        mcuId: outHit.mcuId,
        outPin: outHit.pinId,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const i2cBindings: SolvedCircuit['i2cBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'oled_ssd1306' && comp.type !== 'mpu6050' && comp.type !== 'lcd_16x2') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const sdaHit = findConnectedMcuPin(getPinNet(comp.id, 'SDA'));
    const sclHit = findConnectedMcuPin(getPinNet(comp.id, 'SCL'));
    if (sdaHit && sclHit && sdaHit.mcuId === sclHit.mcuId && sdaHit.pinId !== sclHit.pinId) {
      i2cBindings.push({
        deviceId: comp.id,
        deviceType: comp.type,
        mcuId: sdaHit.mcuId,
        address: comp.type === 'oled_ssd1306' ? 0x3c : comp.type === 'lcd_16x2' ? 0x27 : 0x68,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const neopixelBindings: SolvedCircuit['neopixelBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'neopixel') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const dinHit = findConnectedMcuPin(getPinNet(comp.id, 'DIN'));
    if (dinHit) {
      neopixelBindings.push({
        stripId: comp.id,
        mcuId: dinHit.mcuId,
        dinPin: dinHit.pinId,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const spiBindings: SolvedCircuit['spiBindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'microsd_module' && comp.type !== 'nrf24_radio') continue;
    const vccNet = getPinNet(comp.id, 'VCC');
    const gndNet = getPinNet(comp.id, 'GND');
    const mosiHit = findConnectedMcuPin(getPinNet(comp.id, 'MOSI'));
    const misoHit = findConnectedMcuPin(getPinNet(comp.id, 'MISO'));
    const sckHit = findConnectedMcuPin(getPinNet(comp.id, 'SCK'));
    const csPinName = comp.type === 'nrf24_radio' ? 'CSN' : 'CS';
    const csHit = findConnectedMcuPin(getPinNet(comp.id, csPinName));
    const mcuId = mosiHit?.mcuId ?? misoHit?.mcuId ?? sckHit?.mcuId ?? csHit?.mcuId;
    if (
      mcuId &&
      sckHit?.mcuId === mcuId &&
      (mosiHit?.mcuId === mcuId || misoHit?.mcuId === mcuId)
    ) {
      spiBindings.push({
        deviceId: comp.id,
        deviceType: comp.type,
        mcuId,
        csPin: csHit?.mcuId === mcuId ? csHit.pinId : '',
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  // Inter-board UART TX -> RX links between distinct MCUs
  let uartLinks: SolvedCircuit['uartLinks'];
  if (!hasRelays) {
    uartLinks = base.uartLinks.map((u) => ({ ...u }));
  } else {
    uartLinks = [];
    const mcuComps = components.filter((c) => COMPONENT_CATALOG[c.type].isMcu);
    for (const srcMcu of mcuComps) {
      const srcPairs = UART_PAIRS[srcMcu.type] ?? [];
      for (const sp of srcPairs) {
        const txNet = getPinNet(srcMcu.id, sp.tx);
        for (const dstMcu of mcuComps) {
          if (dstMcu.id === srcMcu.id) continue;
          const dstPairs = UART_PAIRS[dstMcu.type] ?? [];
          for (const dp of dstPairs) {
            if (getPinNet(dstMcu.id, dp.rx) === txNet) {
              uartLinks.push({
                fromMcuId: srcMcu.id,
                fromTxPin: sp.tx,
                toMcuId: dstMcu.id,
                toRxPin: dp.rx,
              });
            }
          }
        }
      }
    }
  }

  // E7: Resolve A4988 + NEMA 17 stepper bindings, DHT22 sensors, and 3-DOF robot arm joint angles
  const stepperBindings: SolvedCircuit['stepperBindings'] = [];
  const steppers = components.filter((c) => c.type === 'stepper_nema17');
  for (const drv of components) {
    if (drv.type !== 'a4988') continue;
    const gndNet = getPinNet(drv.id, 'GND');
    const vddOk = isPoweredPair(getPinNet(drv.id, 'VDD'), gndNet);
    const vmotOk = isPoweredPair(getPinNet(drv.id, 'VMOT'), gndNet);
    const stepHit = findConnectedMcuPin(getPinNet(drv.id, 'STEP'));
    const dirHit = findConnectedMcuPin(getPinNet(drv.id, 'DIR'));
    const enHit = findConnectedMcuPin(getPinNet(drv.id, 'EN'));
    const mcuId = stepHit?.mcuId ?? dirHit?.mcuId ?? enHit?.mcuId;

    const n1a = getPinNet(drv.id, '1A');
    const n1b = getPinNet(drv.id, '1B');
    const motor = steppers.find(
      (m) =>
        getPinNet(m.id, 'A+') === n1a ||
        getPinNet(m.id, 'A-') === n1b ||
        getPinNet(m.id, 'B+') === getPinNet(drv.id, '2A'),
    );
    stepperBindings.push({
      driverId: drv.id,
      motorId: motor?.id,
      mcuId,
      stepPin: stepHit && stepHit.mcuId === mcuId ? stepHit.pinId : undefined,
      dirPin: dirHit && dirHit.mcuId === mcuId ? dirHit.pinId : undefined,
      enPin: enHit && enHit.mcuId === mcuId ? enHit.pinId : undefined,
      powered: vddOk && vmotOk,
    });
  }

  const dht22Bindings: SolvedCircuit['dht22Bindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'dht22') continue;
    const powered = isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'));
    const dataHit = findConnectedMcuPin(getPinNet(comp.id, 'DATA'));
    if (dataHit) {
      dht22Bindings.push({
        sensorId: comp.id,
        mcuId: dataHit.mcuId,
        dataPin: dataHit.pinId,
        temperatureC: comp.props?.temperatureC ?? 24,
        humidityPct: comp.props?.humidityPct ?? 55,
        powered,
      });
    }
  }

  const driveToServoDeg = (drive?: McuPinDrive, fallbackDeg = 90): number => {
    if (!drive || !drive.outputActive) return fallbackDeg;
    if (drive.pulseWidthUs >= 400 && drive.pulseWidthUs <= 2600) {
      const norm = Math.max(0, Math.min(1, (drive.pulseWidthUs - 544) / (2400 - 544)));
      return norm * 180;
    }
    return Math.max(0, Math.min(1, drive.duty)) * 180;
  };

  const armAngles: SolvedCircuit['armAngles'] = {};
  for (const comp of components) {
    if (comp.type !== 'robot_arm_3dof') continue;
    const powered = isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'));
    const baseHit = findConnectedMcuPin(getPinNet(comp.id, 'BASE'));
    const shoulderHit = findConnectedMcuPin(getPinNet(comp.id, 'SHOULDER'));
    const elbowHit = findConnectedMcuPin(getPinNet(comp.id, 'ELBOW'));
    const gripHit = findConnectedMcuPin(getPinNet(comp.id, 'GRIP'));
    armAngles[comp.id] = {
      baseDeg: powered ? driveToServoDeg(baseHit?.drive, 90) : 90,
      shoulderDeg: powered ? driveToServoDeg(shoulderHit?.drive, 90) : 90,
      elbowDeg: powered ? driveToServoDeg(elbowHit?.drive, 90) : 90,
      gripDeg: powered ? driveToServoDeg(gripHit?.drive, 90) : 90,
      powered,
    };
  }

  // Estimate total circuit current draw (mA) vs supply capacity
  let totalLoadMa = 0;
  let maxSupplyMa = 0;

  for (const comp of components) {
    if (comp.type === 'arduino_uno' || comp.type === 'arduino_nano') {
      totalLoadMa += 35;
      maxSupplyMa += 500;
    } else if (comp.type === 'arduino_mega') {
      totalLoadMa += 60;
      maxSupplyMa += 500;
    } else if (comp.type === 'rpi_pico') {
      totalLoadMa += 25;
      maxSupplyMa += 500;
    } else if (comp.type === 'rpi_pico_w') {
      totalLoadMa += 55;
      maxSupplyMa += 500;
    } else if (comp.type === 'esp32_devkit' || comp.type === 'esp32_s3') {
      totalLoadMa += 80;
      maxSupplyMa += 500;
    } else if (comp.type === 'rpi_sbc') {
      totalLoadMa += 350;
      maxSupplyMa += 1500;
    } else if (comp.type === 'battery_5v') {
      maxSupplyMa += 1000;
    } else if (comp.type === 'battery_lipo') {
      maxSupplyMa += 2000;
    } else if (comp.type === 'regulator_7805' && activeRegulators.has(comp.id)) {
      maxSupplyMa += 1000;
    } else if (comp.type === 'led') {
      totalLoadMa += ledStates[comp.id]?.currentMa ?? 0;
    } else if (comp.type === 'servo' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 180;
    } else if (comp.type === 'relay_5v' && relayStates[comp.id]) {
      totalLoadMa += 70;
    } else if (comp.type === 'neopixel' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 60;
    } else if (
      (comp.type === 'robot_chassis' || comp.type === 'l298n_module') &&
      isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))
    ) {
      totalLoadMa += 250;
    } else if (comp.type === 'robot_arm_3dof' && isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 320;
    } else if (comp.type === 'a4988' && isPoweredPair(getPinNet(comp.id, 'VMOT'), getPinNet(comp.id, 'GND'))) {
      totalLoadMa += 350;
    } else if (
      (comp.type === 'oled_ssd1306' ||
        comp.type === 'lcd_16x2' ||
        comp.type === 'dht22' ||
        comp.type === 'mpu6050' ||
        comp.type === 'hcsr04' ||
        comp.type === 'ir_sensor' ||
        comp.type === 'microsd_module' ||
        comp.type === 'nrf24_radio') &&
      isPoweredPair(getPinNet(comp.id, 'VCC'), getPinNet(comp.id, 'GND'))
    ) {
      totalLoadMa +=
        comp.type === 'microsd_module' ? 45 : comp.type === 'lcd_16x2' ? 25 : comp.type === 'oled_ssd1306' ? 20 : 15;
    }
  }

  // Cap effective supply when a single 7805 feeds > 1000 mA or total draw exceeds capacity
  const overloaded = maxSupplyMa > 0 && totalLoadMa > maxSupplyMa;
  if (overloaded) {
    faults.push({
      id: 'power-overload',
      severity: 'warning',
      kind: 'power_overload',
      message: `Sobrecarga de corrente: consumo estimado ${Math.round(totalLoadMa)} mA excede capacidade das fontes (${maxSupplyMa} mA).`,
    });
  }

  const halted = faults.some(
    (f) => f.kind === 'short_circuit' || f.kind === 'overvoltage' || f.kind === 'reverse_polarity',
  );

  return {
    faults,
    halted,
    netVoltages,
    ledStates,
    servoAngles,
    buzzerFreqs,
    mcuInputs,
    robotBindings,
    hcsr04Bindings,
    irBindings,
    servoBindings,
    i2cBindings,
    neopixelBindings,
    relayStates,
    l298nBindings,
    spiBindings,
    uartLinks,
    stepperBindings,
    dht22Bindings,
    armAngles,
    powerBudget: {
      totalLoadMa: Math.round(totalLoadMa),
      maxSupplyMa,
      overloaded,
    },
  };
}
