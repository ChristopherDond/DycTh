import { COMPONENT_CATALOG, type ComponentDefinition, PlacedComponent, WireConnection } from '../../catalog/components';
import { findBreadboardPinContacts } from '../../scene/breadboardSnap';
import { eval74xxGate, isLogicGateIc, rotaryEncoderQuadrature } from '../digitalLogic';
import { applySabotageToCircuit, type SabotageFault } from '../sabotage';
import type {
  CircuitFault,
  DriverGroup,
  McuCachedMeta,
  McuDriverGroup,
  McuPinDrive,
  NetDriver,
  NodeMeasurement,
  SolvedCircuit,
} from './types';

const KEYPAD_4X4_LAYOUT = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

export const UART_PAIRS: Partial<Record<PlacedComponent['type'], Array<{ tx: string; rx: string }>>> = {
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

export const keyOf = (compId: string, pinId: string) => `${compId}:${pinId}`;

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

export class UnionFind {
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

export interface BaseCircuitGraph {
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
    if (c.type === 'button' || c.type === 'joystick' || c.type === 'rotary_encoder') {
      parts.push(c.props?.pressed ? 'b1' : 'b0');
    } else if (c.type === 'dip_switch_8') parts.push(`dip${c.props?.dipBits ?? 0}`);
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

  for (const comp of components) {
    compIds.add(comp.id);
    if (comp.type === 'relay_5v' || comp.type === 'relay_2ch') {
      hasPreResolve = true;
      hasRelays = true;
    } else if (comp.type === 'regulator_7805' || comp.type === 'regulator_ams1117') {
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
    if ((comp.type === 'joystick' || comp.type === 'rotary_encoder') && comp.props?.pressed) {
      baseUf.union(keyOf(comp.id, 'SW'), keyOf(comp.id, 'GND'));
    }
    if (comp.type === 'dip_switch_8') {
      const bits = comp.props?.dipBits ?? 0;
      for (let i = 0; i < 8; i++) {
        if (((bits >> i) & 1) !== 0) {
          baseUf.union(keyOf(comp.id, `A${i + 1}`), keyOf(comp.id, `B${i + 1}`));
        }
      }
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

export function buildCircuitGraph(
  rawComponents: PlacedComponent[],
  rawWires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>>,
  useCache = true,
  sabotageFaults?: SabotageFault[],
) {
  const hasSabotage = Boolean(sabotageFaults && sabotageFaults.length > 0);
  const sabotaged = hasSabotage
    ? applySabotageToCircuit(rawComponents, rawWires, sabotageFaults)
    : null;
  const components = sabotaged ? sabotaged.components : rawComponents;
  const wires = sabotaged ? sabotaged.wires : rawWires;
  const base = getBaseCircuitGraph(components, wires, useCache && !hasSabotage);
  const hasRelays = base.hasRelays;
  const uf = hasRelays ? new UnionFind(base.baseParent) : base.baseUf;
  const getPinNet = (compId: string, pinId: string): string =>
    hasRelays
      ? uf.find(keyOf(compId, pinId))
      : base.pinNetsByCompId.get(compId)?.get(pinId) ?? base.baseUf.peek(keyOf(compId, pinId));

  // Resolve 7805 / AMS1117 linear regulators & 5V/2-ch relays before final net driver merge
  const faults: CircuitFault[] = [];
  const activeRegulators = new Set<string>();
  const relayStates: Record<string, boolean> = {};
  const relay2ChStates: Record<string, [boolean, boolean]> = {};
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
      if (comp.type !== 'regulator_7805' && comp.type !== 'regulator_ams1117') continue;
      const isAms = comp.type === 'regulator_ams1117';
      const inPin = isAms ? 'VIN' : 'IN';
      const outPin = isAms ? 'VOUT' : 'OUT';
      const maxInV = isAms ? 15 : 24;
      const minInV = isAms ? 4.3 : 6.5;
      const outV = isAms ? 3.3 : 5.0;
      const inNet = getPinNet(comp.id, inPin);
      const gndNet = getPinNet(comp.id, 'GND');
      const inV = preNetMaxV.get(inNet) ?? 0;
      const gndV = preNetMaxV.get(gndNet) ?? 0;
      if (preNetHasGnd.has(inNet) && gndV >= 2.0) {
        faults.push({
          id: `revpol-${comp.id}`,
          severity: 'error',
          kind: 'reverse_polarity',
          componentId: comp.id,
          message: `Polaridade reversa no ${comp.label}: ${inPin} no GND e GND em ${gndV.toFixed(1)}V!`,
          explanation: `O pino ${inPin} do regulador ${comp.label} está conectado ao GND enquanto o pino GND recebe ${gndV.toFixed(1)}V.`,
          suggestedAction: `Inverta os fios de alimentação para ligar ${inPin} na fonte positiva e GND no terra (0V).`,
          targets: [comp.id],
        });
      } else if (inV > maxInV) {
        faults.push({
          id: `ov-${comp.id}`,
          severity: 'error',
          kind: 'overvoltage',
          componentId: comp.id,
          message: `Sobretensão no ${comp.label} (${inV.toFixed(1)}V > ${maxInV}V máx)!`,
          explanation: `A tensão de entrada (${inV.toFixed(1)}V) ultrapassa o limite seguro de ${maxInV}V do ${comp.label}.`,
          suggestedAction: `Reduza a tensão da bateria/fonte para no máximo ${maxInV}V.`,
          targets: [comp.id],
        });
      } else if (inV >= minInV && preNetHasGnd.has(gndNet)) {
        activeRegulators.add(comp.id);
        const outNet = getPinNet(comp.id, outPin);
        preNetMaxV.set(outNet, Math.max(preNetMaxV.get(outNet) ?? 0, outV));
      }
    }
    if (hasRelays) {
      for (const comp of components) {
        if (comp.type === 'relay_5v') {
          const vccNet = uf.find(keyOf(comp.id, 'VCC'));
          const gndNet = uf.find(keyOf(comp.id, 'GND'));
          const inNet = uf.find(keyOf(comp.id, 'IN'));
          const active =
            (preNetMaxV.get(vccNet) ?? 0) >= 3.0 &&
            preNetHasGnd.has(gndNet) &&
            (preNetMaxV.get(inNet) ?? 0) >= 2.0;
          relayStates[comp.id] = active;
          uf.union(keyOf(comp.id, 'COM'), keyOf(comp.id, active ? 'NO' : 'NC'));
        } else if (comp.type === 'relay_2ch') {
          const vccNet = uf.find(keyOf(comp.id, 'VCC'));
          const gndNet = uf.find(keyOf(comp.id, 'GND'));
          const powered = (preNetMaxV.get(vccNet) ?? 0) >= 3.0 && preNetHasGnd.has(gndNet);
          const ch1 = powered && (preNetMaxV.get(uf.find(keyOf(comp.id, 'IN1'))) ?? 0) >= 2.0;
          const ch2 = powered && (preNetMaxV.get(uf.find(keyOf(comp.id, 'IN2'))) ?? 0) >= 2.0;
          relay2ChStates[comp.id] = [ch1, ch2];
          relayStates[comp.id] = ch1 || ch2;
          uf.union(keyOf(comp.id, 'COM1'), keyOf(comp.id, ch1 ? 'NO1' : 'NC1'));
          uf.union(keyOf(comp.id, 'COM2'), keyOf(comp.id, ch2 ? 'NO2' : 'NC2'));
        }
      }
    }
  }

  // Identify sources driving each net
  const netDrivers = new Map<string, NetDriver[]>();
  const addDriver = (net: string, driver: NetDriver) => {
    const arr = netDrivers.get(net);
    if (arr) arr.push(driver);
    else netDrivers.set(net, [driver]);
  };

  const compById = new Map(components.map((c) => [c.id, c]));
  if (!hasRelays) {
    if (activeRegulators.size > 0) {
      for (const regId of activeRegulators) {
        const isAms = compById.get(regId)?.type === 'regulator_ams1117';
        const outPin = isAms ? 'VOUT' : 'OUT';
        addDriver(getPinNet(regId, outPin), {
          kind: isAms ? '3v3' : '5v',
          voltage: isAms ? 3.3 : 5.0,
          componentId: regId,
          pinId: outPin,
          maxCurrentMa: isAms ? 800 : 1000,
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
      if ((comp.type === 'regulator_7805' || comp.type === 'regulator_ams1117') && activeRegulators.has(comp.id)) {
        const isAms = comp.type === 'regulator_ams1117';
        const outPin = isAms ? 'VOUT' : 'OUT';
        addDriver(uf.find(keyOf(comp.id, outPin)), {
          kind: isAms ? '3v3' : '5v',
          voltage: isAms ? 3.3 : 5.0,
          componentId: comp.id,
          pinId: outPin,
          maxCurrentMa: isAms ? 800 : 1000,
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

  // Resolve potentiometer, LDR, analog/digital sensors, joystick, encoder, TB6612FNG & 74HCxx logic gates
  for (const comp of components) {
    if (comp.type === 'potentiometer' || comp.type === 'ldr') {
      const outPin = comp.type === 'potentiometer' ? 'WIPER' : 'AO';
      const alpha =
        comp.type === 'potentiometer'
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
    } else if (comp.type === 'pir_sensor') {
      const vHigh = netVoltagePreliminary(getPinNet(comp.id, 'VCC'));
      const vLow = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
      if (vHigh !== undefined && vHigh >= 3.0 && vLow === 0) {
        addDriver(getPinNet(comp.id, 'OUT'), {
          kind: 'pot_wiper',
          voltage: comp.props?.motionDetected ? 3.3 : 0,
          componentId: comp.id,
          pinId: 'OUT',
        });
      }
    } else if (comp.type === 'mq2_gas') {
      const vHigh = netVoltagePreliminary(getPinNet(comp.id, 'VCC'));
      const vLow = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
      if (vHigh !== undefined && vHigh >= 3.0 && vLow === 0) {
        const ppm = Math.max(0, Math.min(1000, comp.props?.gasPpm ?? 80));
        addDriver(getPinNet(comp.id, 'AO'), {
          kind: 'pot_wiper',
          voltage: vHigh * (ppm / 1000),
          componentId: comp.id,
          pinId: 'AO',
        });
        addDriver(getPinNet(comp.id, 'DO'), {
          kind: 'pot_wiper',
          voltage: ppm >= 300 ? vHigh : 0,
          componentId: comp.id,
          pinId: 'DO',
        });
      }
    } else if (comp.type === 'soil_moisture') {
      const vHigh = netVoltagePreliminary(getPinNet(comp.id, 'VCC'));
      const vLow = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
      if (vHigh !== undefined && vHigh >= 3.0 && vLow === 0) {
        const pct = Math.max(0, Math.min(100, comp.props?.soilMoisturePct ?? 45));
        const mode = comp.props?.soilSensorMode ?? 'capacitive';
        const norm = mode === 'capacitive' ? 1 - pct / 100 : pct / 100;
        addDriver(getPinNet(comp.id, 'AO'), {
          kind: 'pot_wiper',
          voltage: vHigh * norm,
          componentId: comp.id,
          pinId: 'AO',
        });
        addDriver(getPinNet(comp.id, 'DO'), {
          kind: 'pot_wiper',
          voltage: pct < 35 ? vHigh : 0,
          componentId: comp.id,
          pinId: 'DO',
        });
      }
    } else if (comp.type === 'joystick') {
      const vHigh = netVoltagePreliminary(getPinNet(comp.id, 'VCC'));
      const vLow = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
      if (vHigh !== undefined && vLow !== undefined) {
        const ax = Math.max(-1, Math.min(1, comp.props?.joyX ?? 0));
        const ay = Math.max(-1, Math.min(1, comp.props?.joyY ?? 0));
        addDriver(getPinNet(comp.id, 'VRX'), {
          kind: 'pot_wiper',
          voltage: vLow + (vHigh - vLow) * ((ax + 1) / 2),
          componentId: comp.id,
          pinId: 'VRX',
        });
        addDriver(getPinNet(comp.id, 'VRY'), {
          kind: 'pot_wiper',
          voltage: vLow + (vHigh - vLow) * ((ay + 1) / 2),
          componentId: comp.id,
          pinId: 'VRY',
        });
      }
    } else if (comp.type === 'rotary_encoder') {
      const vHigh = netVoltagePreliminary(getPinNet(comp.id, 'VCC'));
      const vLow = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
      if (vHigh !== undefined && vLow === 0) {
        const quad = rotaryEncoderQuadrature(comp.props?.encoderSteps ?? 0);
        addDriver(getPinNet(comp.id, 'CLK'), {
          kind: 'pot_wiper',
          voltage: quad.clk ? vHigh : 0,
          componentId: comp.id,
          pinId: 'CLK',
        });
        addDriver(getPinNet(comp.id, 'DT'), {
          kind: 'pot_wiper',
          voltage: quad.dt ? vHigh : 0,
          componentId: comp.id,
          pinId: 'DT',
        });
      }
    } else if (comp.type === 'tb6612fng') {
      const vm = netVoltagePreliminary(getPinNet(comp.id, 'VM')) ?? 0;
      const vcc = netVoltagePreliminary(getPinNet(comp.id, 'VCC')) ?? 0;
      const gnd = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
      const stby = netVoltagePreliminary(getPinNet(comp.id, 'STBY')) ?? vcc;
      if (vm >= 2.5 && vcc >= 2.5 && gnd === 0 && stby >= 1.5) {
        const driveCh = (in1Pin: string, in2Pin: string, pwmPin: string, out1: string, out2: string) => {
          const i1 = (netVoltagePreliminary(getPinNet(comp.id, in1Pin)) ?? 0) >= 1.5;
          const i2 = (netVoltagePreliminary(getPinNet(comp.id, in2Pin)) ?? 0) >= 1.5;
          const pwmV = netVoltagePreliminary(getPinNet(comp.id, pwmPin));
          const duty = pwmV !== undefined ? Math.max(0, Math.min(1, pwmV / Math.max(2.5, vcc))) : 1;
          const vOut = Math.max(0, vm - 0.25) * duty;
          if (i1 !== i2) {
            addDriver(getPinNet(comp.id, out1), { kind: 'pot_wiper', voltage: i1 ? vOut : 0, componentId: comp.id, pinId: out1 });
            addDriver(getPinNet(comp.id, out2), { kind: 'pot_wiper', voltage: i2 ? vOut : 0, componentId: comp.id, pinId: out2 });
          } else {
            addDriver(getPinNet(comp.id, out1), { kind: 'pot_wiper', voltage: 0, componentId: comp.id, pinId: out1 });
            addDriver(getPinNet(comp.id, out2), { kind: 'pot_wiper', voltage: 0, componentId: comp.id, pinId: out2 });
          }
        };
        driveCh('AIN1', 'AIN2', 'PWMA', 'AO1', 'AO2');
        driveCh('BIN1', 'BIN2', 'PWMB', 'BO1', 'BO2');
      }
    } else if (isLogicGateIc(comp.type)) {
      const vcc = netVoltagePreliminary(getPinNet(comp.id, 'VCC')) ?? 0;
      const gnd = netVoltagePreliminary(getPinNet(comp.id, 'GND'));
      if (vcc >= 2.0 && gnd === 0) {
        const th = vcc * 0.5;
        if (comp.type === 'ic_74hc04') {
          for (const ch of ['1', '2', '3']) {
            const a = (netVoltagePreliminary(getPinNet(comp.id, `${ch}A`)) ?? 0) >= th;
            const y = eval74xxGate('ic_74hc04', a);
            addDriver(getPinNet(comp.id, `${ch}Y`), {
              kind: 'pot_wiper',
              voltage: y ? vcc : 0,
              componentId: comp.id,
              pinId: `${ch}Y`,
            });
          }
        } else {
          for (const ch of ['1', '2']) {
            const a = (netVoltagePreliminary(getPinNet(comp.id, `${ch}A`)) ?? 0) >= th;
            const b = (netVoltagePreliminary(getPinNet(comp.id, `${ch}B`)) ?? 0) >= th;
            const y = eval74xxGate(comp.type, a, b);
            addDriver(getPinNet(comp.id, `${ch}Y`), {
              kind: 'pot_wiper',
              voltage: y ? vcc : 0,
              componentId: comp.id,
              pinId: `${ch}Y`,
            });
          }
        }
      }
    }
  }

  // Apply teacher-injected sabotage overrides (undervoltage supplies & shorted-to-GND pins)
  if (sabotaged) {
    for (const sp of sabotaged.shortedToGndPins) {
      addDriver(getPinNet(sp.componentId, sp.pinId), {
        kind: 'gnd',
        voltage: 0,
        componentId: sp.componentId,
        pinId: sp.pinId,
      });
    }
    const vOverrides = sabotaged.supplyVoltageOverrides;
    if (Object.keys(vOverrides).length > 0) {
      for (const drivers of netDrivers.values()) {
        for (let i = 0; i < drivers.length; i++) {
          const d = drivers[i];
          const ov = vOverrides[d.componentId];
          if (ov !== undefined && (d.kind === '5v' || d.kind === '3v3' || d.kind === 'vbat')) {
            drivers[i] = { ...d, voltage: ov };
          }
        }
      }
    }
  }

  // Detect direct short circuits & net voltages
  const netVoltages = new Map<string, number>();

  for (const [net, drivers] of netDrivers.entries()) {
    const hasGnd = drivers.some((d) => d.kind === 'gnd' || (d.kind === 'gpio' && !d.high));
    const has5v = drivers.some((d) => d.kind === '5v');
    const has3v3 = drivers.some((d) => d.kind === '3v3');
    const hasVbat = drivers.some((d) => d.kind === 'vbat');
    const hasGpioHigh = drivers.some((d) => d.kind === 'gpio' && d.high);

    if ((has5v || has3v3 || hasVbat || hasGpioHigh) && hasGnd) {
      const culprit = drivers.find((d) => d.kind !== 'gnd');
      const gndDriver = drivers.find((d) => d.kind === 'gnd' || (d.kind === 'gpio' && !d.high));
      const targets = Array.from(
        new Set([culprit?.componentId, gndDriver?.componentId].filter((id): id is string => Boolean(id))),
      );
      faults.push({
        id: `short-${net}`,
        severity: 'error',
        kind: 'short_circuit',
        componentId: culprit?.componentId,
        message: `Curto-circuito detectado! Alimentação/saída HIGH conectada diretamente ao GND/LOW.`,
        explanation: 'Um barramento de energia ou pino em nível lógico HIGH está ligado sem resistência diretamente ao GND/LOW.',
        suggestedAction: 'Remova o fio que fecha o curto ou adicione um resistor/carga em série.',
        targets,
      });
      netVoltages.set(net, 0);
      continue;
    }

    if ((has5v && has3v3) || (hasVbat && (has5v || has3v3))) {
      const targets = Array.from(new Set(drivers.map((d) => d.componentId)));
      faults.push({
        id: `rail-conflict-${net}`,
        severity: 'error',
        kind: 'short_circuit',
        message: hasVbat
          ? `Conflito de barramento: Bateria LiPo conectada diretamente a 5V/3.3V! Use um Regulador 7805.`
          : `Conflito de barramento: 5V conectado diretamente a 3.3V!`,
        explanation: hasVbat
          ? 'A tensão da bateria LiPo está ligada ao mesmo nó de uma linha regulada de 5V ou 3.3V.'
          : 'Fontes de 5V e 3.3V estão interligadas diretamente no mesmo barramento.',
        suggestedAction: hasVbat
          ? 'Separe os barramentos e utilize um regulador 7805 para alimentar a linha de 5V.'
          : 'Separe os trilhos de 5V e 3.3V na protoboard.',
        targets,
      });
      netVoltages.set(net, drivers.reduce((m, d) => Math.max(m, d.voltage), 0));
      continue;
    }

    netVoltages.set(net, drivers.reduce((m, d) => Math.max(m, d.voltage), 0));
  }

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
    relay2ChStates,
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
  sabotageFaults?: SabotageFault[],
): NodeMeasurement {
  const { uf, hasRelays, resistorAdj, effectiveSource } = buildCircuitGraph(
    components,
    wires,
    mcuOutputs,
    true,
    sabotageFaults,
  );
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
