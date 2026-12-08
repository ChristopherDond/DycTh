import { COMPONENT_CATALOG, PlacedComponent, WireConnection } from '../catalog/components';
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
  kind: 'short_circuit' | 'overvoltage' | 'led_overcurrent' | 'pin_overcurrent' | 'reverse_polarity';
  componentId?: string;
  message: string;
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
}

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
  private parent = new Map<string, string>();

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

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/**
 * Pure electrical netlist & safety solver.
 * Builds conductive nets from wires, breadboard busbars, and closed switches,
 * computes resistor-limited LED currents, detects shorts/overvoltage/overcurrent,
 * and resolves dynamic MCU pin bindings for sensors and actuators.
 */
export function solveCircuit(
  components: PlacedComponent[],
  wires: WireConnection[],
  mcuOutputs: Record<string, Record<string, McuPinDrive>> = {},
): SolvedCircuit {
  const uf = new UnionFind();
  const compMap = new Map<string, PlacedComponent>();

  // 1. Register all pins and breadboard internal strips
  for (const comp of components) {
    compMap.set(comp.id, comp);
    const def = COMPONENT_CATALOG[comp.type];
    for (const pin of def.pins) {
      const k = keyOf(comp.id, pin.id);
      uf.find(k);
      if (comp.type === 'breadboard') {
        const bus = getBreadboardBusKey(comp.id, pin.id);
        if (bus) uf.union(k, bus);
      }
    }
    // Closed pushbutton bridges A <-> B
    if (comp.type === 'button' && comp.props?.pressed) {
      uf.union(keyOf(comp.id, 'A'), keyOf(comp.id, 'B'));
    }
  }

  // 1b. Apply automatic contacts for components snapped onto breadboards
  for (const contact of findBreadboardPinContacts(components)) {
    uf.union(
      keyOf(contact.componentId, contact.pinId),
      keyOf(contact.breadboardId, contact.breadboardPinId),
    );
  }

  // 2. Apply user wires
  for (const w of wires) {
    if (compMap.has(w.fromComponentId) && compMap.has(w.toComponentId)) {
      uf.union(keyOf(w.fromComponentId, w.fromPinId), keyOf(w.toComponentId, w.toPinId));
    }
  }

  // 3. Identify sources driving each net
  interface NetDriver {
    kind: '5v' | '3v3' | 'gnd' | 'gpio' | 'pot_wiper';
    voltage: number;
    componentId: string;
    pinId: string;
    high?: boolean;
    maxCurrentMa?: number;
  }

  const netDrivers = new Map<string, NetDriver[]>();
  const addDriver = (net: string, driver: NetDriver) => {
    const arr = netDrivers.get(net) ?? [];
    arr.push(driver);
    netDrivers.set(net, arr);
  };

  for (const comp of components) {
    const def = COMPONENT_CATALOG[comp.type];
    for (const pin of def.pins) {
      const net = uf.find(keyOf(comp.id, pin.id));
      if (pin.role === 'power_5v') {
        addDriver(net, { kind: '5v', voltage: 5.0, componentId: comp.id, pinId: pin.id });
      } else if (pin.role === 'power_3v3') {
        addDriver(net, { kind: '3v3', voltage: 3.3, componentId: comp.id, pinId: pin.id });
      } else if (pin.role === 'gnd') {
        addDriver(net, { kind: 'gnd', voltage: 0, componentId: comp.id, pinId: pin.id });
      } else if (def.isMcu) {
        const drive = mcuOutputs[comp.id]?.[pin.id];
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

  // Resolve potentiometer wiper voltage once supply nets are known
  const netVoltagePreliminary = (net: string): number | undefined => {
    const drivers = netDrivers.get(net);
    if (!drivers || drivers.length === 0) return undefined;
    // Prefer rail/GPIO voltage
    return drivers[0].voltage;
  };

  for (const comp of components) {
    if (comp.type !== 'potentiometer') continue;
    const vccNet = uf.find(keyOf(comp.id, 'VCC'));
    const gndNet = uf.find(keyOf(comp.id, 'GND'));
    const wiperNet = uf.find(keyOf(comp.id, 'WIPER'));
    const vHigh = netVoltagePreliminary(vccNet);
    const vLow = netVoltagePreliminary(gndNet);
    if (vHigh !== undefined && vLow !== undefined) {
      const alpha = Math.max(0, Math.min(1, comp.props?.potValue ?? 0.5));
      const vWiper = vLow + (vHigh - vLow) * alpha;
      addDriver(wiperNet, {
        kind: 'pot_wiper',
        voltage: vWiper,
        componentId: comp.id,
        pinId: 'WIPER',
      });
    }
  }

  // 4. Detect direct short circuits & overvoltage on each net
  const faults: CircuitFault[] = [];
  const netVoltages = new Map<string, number>();

  for (const [net, drivers] of netDrivers.entries()) {
    const hasGnd = drivers.some((d) => d.kind === 'gnd' || (d.kind === 'gpio' && !d.high));
    const has5v = drivers.some((d) => d.kind === '5v');
    const has3v3 = drivers.some((d) => d.kind === '3v3');
    const hasGpioHigh = drivers.some((d) => d.kind === 'gpio' && d.high);

    if ((has5v || has3v3 || hasGpioHigh) && hasGnd) {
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

    if (has5v && has3v3) {
      faults.push({
        id: `rail-conflict-${net}`,
        severity: 'error',
        kind: 'short_circuit',
        message: `Conflito de barramento: 5V conectado diretamente a 3.3V!`,
      });
      netVoltages.set(net, 5.0);
      continue;
    }

    const maxV = drivers.reduce((m, d) => Math.max(m, d.voltage), 0);
    netVoltages.set(net, maxV);
  }

  // Check MCU pin overvoltage
  for (const comp of components) {
    const def = COMPONENT_CATALOG[comp.type];
    if (!def.isMcu) continue;
    for (const pin of def.pins) {
      if (!pin.maxVoltage) continue;
      const net = uf.find(keyOf(comp.id, pin.id));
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

  // 5. Build resistor graph between nets to solve series resistance for LEDs
  const resistorAdj = new Map<string, Array<{ toNet: string; ohm: number }>>();
  for (const comp of components) {
    if (comp.type !== 'resistor') continue;
    const n1 = uf.find(keyOf(comp.id, 'P1'));
    const n2 = uf.find(keyOf(comp.id, 'P2'));
    const ohm = Math.max(1, comp.props?.resistanceOhm ?? 220);
    resistorAdj.set(n1, [...(resistorAdj.get(n1) ?? []), { toNet: n2, ohm }]);
    resistorAdj.set(n2, [...(resistorAdj.get(n2) ?? []), { toNet: n1, ohm }]);
  }

  // Propagate known voltages across resistor chains when a node isn't directly driven (e.g. Anode <- R <- 5V)
  const effectiveSource = (targetNet: string): { voltage: number; seriesOhm: number; driver?: NetDriver } | null => {
    if (netVoltages.has(targetNet)) {
      const drivers = netDrivers.get(targetNet) ?? [];
      return { voltage: netVoltages.get(targetNet)!, seriesOhm: 0, driver: drivers[0] };
    }
    // Dijkstra / shortest-resistance path to a driven net
    const dist = new Map<string, number>([[targetNet, 0]]);
    const queue: Array<{ net: string; ohm: number }> = [{ net: targetNet, ohm: 0 }];

    while (queue.length > 0) {
      queue.sort((a, b) => a.ohm - b.ohm);
      const cur = queue.shift()!;
      if (netVoltages.has(cur.net)) {
        const drivers = netDrivers.get(cur.net) ?? [];
        return { voltage: netVoltages.get(cur.net)!, seriesOhm: cur.ohm, driver: drivers[0] };
      }
      for (const edge of resistorAdj.get(cur.net) ?? []) {
        const nextOhm = cur.ohm + edge.ohm;
        if (nextOhm < (dist.get(edge.toNet) ?? Infinity)) {
          dist.set(edge.toNet, nextOhm);
          queue.push({ net: edge.toNet, ohm: nextOhm });
        }
      }
    }
    return null;
  };

  // 6. Solve LED states (brightness + overcurrent burnout)
  const ledStates: Record<string, LedVisualState> = {};
  const pinLoadMa = new Map<string, number>();

  for (const comp of components) {
    if (comp.type !== 'led') continue;
    const anodeNet = uf.find(keyOf(comp.id, 'A'));
    const cathodeNet = uf.find(keyOf(comp.id, 'K'));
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
  const findConnectedMcuPin = (
    targetNet: string,
  ): { mcuId: string; pinId: string; drive?: McuPinDrive } | null => {
    for (const comp of components) {
      const def = COMPONENT_CATALOG[comp.type];
      if (!def.isMcu) continue;
      for (const pin of def.pins) {
        if (pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'gnd') continue;
        if (uf.find(keyOf(comp.id, pin.id)) === targetNet) {
          return { mcuId: comp.id, pinId: pin.id, drive: mcuOutputs[comp.id]?.[pin.id] };
        }
      }
    }
    return null;
  };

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
    const vccNet = uf.find(keyOf(comp.id, 'VCC'));
    const gndNet = uf.find(keyOf(comp.id, 'GND'));
    const sigNet = uf.find(keyOf(comp.id, 'SIG'));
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
    const posNet = uf.find(keyOf(comp.id, 'POS'));
    const negNet = uf.find(keyOf(comp.id, 'NEG'));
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
  for (const comp of components) {
    const def = COMPONENT_CATALOG[comp.type];
    if (!def.isMcu) continue;
    const inputs: Record<string, { voltage: number; high: boolean }> = {};
    const vLogic = def.logicVoltage ?? 5.0;

    for (const pin of def.pins) {
      if (pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'gnd') continue;
      if (mcuOutputs[comp.id]?.[pin.id]?.outputActive) continue;
      const net = uf.find(keyOf(comp.id, pin.id));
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

  // 10. Resolve dynamic Robot Chassis, HC-SR04, and IR bindings
  const robotBindings: SolvedCircuit['robotBindings'] = {};
  const chassis = components.find((c) => c.type === 'robot_chassis');
  if (chassis) {
    const vccNet = uf.find(keyOf(chassis.id, 'VCC'));
    const gndNet = uf.find(keyOf(chassis.id, 'GND'));
    if (isPoweredPair(vccNet, gndNet)) {
      const pinIds = ['IN1', 'IN2', 'ENA', 'IN3', 'IN4', 'ENB'] as const;
      const resolvedPins: Record<string, string> = {};
      let mcuId: string | undefined;
      for (const pid of pinIds) {
        const hit = findConnectedMcuPin(uf.find(keyOf(chassis.id, pid)));
        if (hit) {
          mcuId = mcuId ?? hit.mcuId;
          if (hit.mcuId === mcuId) {
            resolvedPins[pid.toLowerCase()] = hit.pinId;
          }
        }
      }
      robotBindings.chassisId = chassis.id;
      robotBindings.mcuId = mcuId;
      robotBindings.supplyVoltage = netVoltages.get(vccNet) ?? 0;
      robotBindings.pins = resolvedPins;
    }
  }

  const hcsr04Bindings: SolvedCircuit['hcsr04Bindings'] = [];
  for (const comp of components) {
    if (comp.type !== 'hcsr04') continue;
    const vccNet = uf.find(keyOf(comp.id, 'VCC'));
    const gndNet = uf.find(keyOf(comp.id, 'GND'));
    const trigHit = findConnectedMcuPin(uf.find(keyOf(comp.id, 'TRIG')));
    const echoHit = findConnectedMcuPin(uf.find(keyOf(comp.id, 'ECHO')));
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
    const vccNet = uf.find(keyOf(comp.id, 'VCC'));
    const gndNet = uf.find(keyOf(comp.id, 'GND'));
    const outHit = findConnectedMcuPin(uf.find(keyOf(comp.id, 'OUT')));
    if (outHit) {
      irBindings.push({
        sensorId: comp.id,
        mcuId: outHit.mcuId,
        outPin: outHit.pinId,
        powered: isPoweredPair(vccNet, gndNet),
      });
    }
  }

  const halted = faults.some((f) => f.kind === 'short_circuit' || f.kind === 'overvoltage');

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
  };
}
