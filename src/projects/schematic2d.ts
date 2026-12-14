import {
  COMPONENT_CATALOG,
  type ComponentDefinition,
  type ComponentType,
  type PinDefinition,
  type PlacedComponent,
  type WireConnection,
} from '../catalog/components';
import { findBreadboardPinContacts } from '../scene/breadboardSnap';
import { getBreadboardBusKey, keyOf, UnionFind } from '../sim/solver/graph';

export type SchematicSymbolKind =
  | 'mcu'
  | 'resistor'
  | 'led'
  | 'capacitor'
  | 'power'
  | 'button'
  | 'ic'
  | 'generic';

export interface SchematicPin {
  pinId: string;
  label: string;
  x: number;
  y: number;
  side: 'left' | 'right';
}

export interface SchematicNode {
  componentId: string;
  type: ComponentType;
  label: string;
  symbolKind: SchematicSymbolKind;
  valueText?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pins: SchematicPin[];
}

export interface SchematicNetRoute {
  netId: string;
  name: string;
  color: string;
  segments: Array<[[number, number], [number, number]]>;
  junctions: Array<[number, number]>;
}

export interface SchematicDiagram {
  width: number;
  height: number;
  nodes: SchematicNode[];
  routes: SchematicNetRoute[];
}

const SIGNAL_PALETTE = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#4f46e5',
  '#65a30d',
];

const COMPACT_TWO_PIN_KINDS = new Set<SchematicSymbolKind>([
  'resistor',
  'led',
  'capacitor',
  'button',
  'power',
]);

const MAX_COL_NODES = 6;
const HEADER_H = 26;
const PIN_PITCH = 22;
const BOTTOM_PAD = 14;
const ROW_GAP = 42;
const TOP_MARGIN = 68;

function roundCoord(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function trimDecimal(n: number): string {
  const fixed = Number(n.toFixed(2));
  return String(fixed);
}

function classifySymbolKind(type: ComponentType, def: ComponentDefinition): SchematicSymbolKind {
  if (def.isMcu) return 'mcu';
  if (type === 'resistor') return 'resistor';
  if (type === 'led') return 'led';
  if (type === 'capacitor') return 'capacitor';
  if (type === 'battery_5v' || type === 'battery_lipo') return 'power';
  if (type === 'button' || type === 'dip_switch_8') return 'button';
  if (
    type.startsWith('ic_') ||
    type === 'opamp_lm358' ||
    type === 'regulator_7805' ||
    type === 'regulator_ams1117' ||
    type === 'a4988' ||
    type === 'tb6612fng' ||
    type === 'l298n_module'
  ) {
    return 'ic';
  }
  return 'generic';
}

function formatValueText(comp: PlacedComponent): string | undefined {
  if (comp.type === 'resistor') {
    const ohm = comp.props?.resistanceOhm ?? 220;
    if (ohm >= 1_000_000) return `${trimDecimal(ohm / 1_000_000)} MΩ`;
    if (ohm >= 1_000) return `${trimDecimal(ohm / 1_000)} kΩ`;
    return `${trimDecimal(ohm)} Ω`;
  }
  if (comp.type === 'capacitor') {
    const uf = comp.props?.capacitanceUf ?? 100;
    if (uf < 1) return `${trimDecimal(uf * 1000)} nF`;
    if (uf >= 1000) return `${trimDecimal(uf / 1000)} mF`;
    return `${trimDecimal(uf)} µF`;
  }
  if (comp.type === 'battery_lipo') return `${comp.props?.batteryVoltage ?? 7.4}V`;
  if (comp.type === 'battery_5v' || comp.type === 'regulator_7805') return '5V';
  if (comp.type === 'regulator_ams1117') return '3.3V';
  return undefined;
}

function columnGroupOf(def: ComponentDefinition): 0 | 1 | 2 {
  if (def.category === 'power' || def.category === 'mcu') return 0;
  if (def.category === 'input' || def.category === 'prototyping') return 1;
  return 2;
}

function pickKeyPins(pins: PinDefinition[], limit = 6): PinDefinition[] {
  if (pins.length <= limit) return pins;
  const priority = pins.filter(
    (p) =>
      p.role === 'power_5v' ||
      p.role === 'power_3v3' ||
      p.role === 'power_vbat' ||
      p.role === 'gnd' ||
      /^(VCC|GND|5V|3V3|VIN|VOUT)$/i.test(p.id),
  );
  const picked: PinDefinition[] = [];
  const seen = new Set<string>();
  for (const p of priority) {
    if (picked.length >= limit) break;
    if (!seen.has(p.id)) {
      seen.add(p.id);
      picked.push(p);
    }
  }
  for (const p of pins) {
    if (picked.length >= limit) break;
    if (!seen.has(p.id)) {
      seen.add(p.id);
      picked.push(p);
    }
  }
  return picked;
}

function inferNetName(
  members: Array<{ comp: PlacedComponent; def: ComponentDefinition; pin: PinDefinition }>,
  netIndex: number,
): string {
  for (const m of members) {
    if (m.pin.role === 'gnd' || /^GND/i.test(m.pin.id)) return 'GND';
  }
  for (const m of members) {
    if (m.pin.role === 'power_5v' || m.pin.id === '5V') return '5V';
  }
  for (const m of members) {
    if (m.pin.role === 'power_3v3' || m.pin.id === '3V3') return '3V3';
  }
  for (const m of members) {
    if (m.pin.role === 'power_vbat' || m.pin.id === 'VBAT' || m.pin.id === 'VMOT') return 'VBAT';
  }
  for (const m of members) {
    if (m.def.isMcu) return m.pin.id;
  }
  return `NET${netIndex + 1}`;
}

function inferNetColor(netName: string, wireColor: string | undefined, netIndex: number): string {
  if (wireColor && wireColor.trim().length > 0) return wireColor.trim();
  if (netName === '5V' || netName === '3V3' || netName === 'VBAT') return '#dc2626';
  if (netName === 'GND') return '#1e293b';
  return SIGNAL_PALETTE[netIndex % SIGNAL_PALETTE.length];
}

function computeJunctions(
  segments: Array<[[number, number], [number, number]]>,
): Array<[number, number]> {
  const pointMap = new Map<string, [number, number]>();
  for (const [p1, p2] of segments) {
    pointMap.set(`${p1[0]},${p1[1]}`, p1);
    pointMap.set(`${p2[0]},${p2[1]}`, p2);
  }

  const junctions: Array<[number, number]> = [];
  for (const pt of pointMap.values()) {
    const [px, py] = pt;
    let degree = 0;
    for (const [[x1, y1], [x2, y2]] of segments) {
      if ((px === x1 && py === y1) || (px === x2 && py === y2)) {
        degree += 1;
      } else if (y1 === y2 && py === y1 && px > Math.min(x1, x2) && px < Math.max(x1, x2)) {
        degree += 2;
      } else if (x1 === x2 && px === x1 && py > Math.min(y1, y2) && py < Math.max(y1, y2)) {
        degree += 2;
      }
    }
    if (degree >= 3) {
      junctions.push([px, py]);
    }
  }
  return junctions;
}

export function buildSchematic2D(
  components: PlacedComponent[],
  wires: WireConnection[],
): SchematicDiagram {
  const validComponents = components.filter((c) => Boolean(COMPONENT_CATALOG[c.type]));
  if (validComponents.length === 0) {
    return { width: 420, height: 240, nodes: [], routes: [] };
  }

  // 1. Extract electrical nets via UnionFind (wires + breadboard internal buses + snapped contacts)
  const uf = new UnionFind();
  const compById = new Map<string, PlacedComponent>();

  for (const comp of validComponents) {
    compById.set(comp.id, comp);
    const def = COMPONENT_CATALOG[comp.type];
    for (const pin of def.pins) {
      const k = keyOf(comp.id, pin.id);
      uf.find(k);
      if (comp.type === 'breadboard') {
        const bus = getBreadboardBusKey(comp.id, pin.id);
        if (bus) uf.union(k, bus);
      }
    }
  }

  for (const contact of findBreadboardPinContacts(validComponents)) {
    uf.union(
      keyOf(contact.componentId, contact.pinId),
      keyOf(contact.breadboardId, contact.breadboardPinId),
    );
  }

  for (const w of wires) {
    if (compById.has(w.fromComponentId) && compById.has(w.toComponentId)) {
      uf.union(keyOf(w.fromComponentId, w.fromPinId), keyOf(w.toComponentId, w.toPinId));
    }
  }
  uf.flatten();

  const nonBreadboards = validComponents.filter((c) => c.type !== 'breadboard');
  const visibleComps = nonBreadboards.length > 0 ? nonBreadboards : validComponents;

  const netWireColor = new Map<string, string>();
  const wiredNetRoots = new Set<string>();
  for (const w of wires) {
    if (compById.has(w.fromComponentId) && compById.has(w.toComponentId)) {
      const root = uf.peek(keyOf(w.fromComponentId, w.fromPinId));
      wiredNetRoots.add(root);
      if (w.color && !netWireColor.has(root)) {
        netWireColor.set(root, w.color);
      }
    }
  }

  const netMembers = new Map<
    string,
    Array<{ comp: PlacedComponent; def: ComponentDefinition; pin: PinDefinition }>
  >();
  for (const comp of visibleComps) {
    const def = COMPONENT_CATALOG[comp.type];
    for (const pin of def.pins) {
      const root = uf.peek(keyOf(comp.id, pin.id));
      const arr = netMembers.get(root);
      const entry = { comp, def, pin };
      if (arr) arr.push(entry);
      else netMembers.set(root, [entry]);
    }
  }

  const connectedNetEntries = Array.from(netMembers.entries())
    .filter(([root, members]) => {
      if (members.length < 2) return false;
      if (wiredNetRoots.has(root)) return true;
      const firstCompId = members[0].comp.id;
      return members.some((m) => m.comp.id !== firstCompId);
    })
    .sort(([, a], [, b]) => {
      const ka = keyOf(a[0].comp.id, a[0].pin.id);
      const kb = keyOf(b[0].comp.id, b[0].pin.id);
      return ka.localeCompare(kb);
    });

  const connectedPinKeys = new Set<string>();
  for (const [, members] of connectedNetEntries) {
    for (const m of members) {
      connectedPinKeys.add(keyOf(m.comp.id, m.pin.id));
    }
  }

  // 2. Group visible components into tidy columns
  const rawGroups: PlacedComponent[][] = [[], [], []];
  for (const comp of visibleComps) {
    const def = COMPONENT_CATALOG[comp.type];
    rawGroups[columnGroupOf(def)].push(comp);
  }

  const columns: PlacedComponent[][] = [];
  for (const grp of rawGroups) {
    for (let i = 0; i < grp.length; i += MAX_COL_NODES) {
      columns.push(grp.slice(i, i + MAX_COL_NODES));
    }
  }

  // Pre-compute node sizes and selected pins
  interface NodeDraft {
    comp: PlacedComponent;
    def: ComponentDefinition;
    colIdx: number;
    symbolKind: SchematicSymbolKind;
    valueText?: string;
    width: number;
    height: number;
    leftPins: Array<{ pin: PinDefinition; label: string; yOff: number }>;
    rightPins: Array<{ pin: PinDefinition; label: string; yOff: number }>;
  }

  const colDrafts: NodeDraft[][] = columns.map((col, colIdx) =>
    col.map((comp) => {
      const def = COMPONENT_CATALOG[comp.type];
      const symbolKind = classifySymbolKind(comp.type, def);
      const valueText = formatValueText(comp);

      const connectedPins = def.pins.filter((p) => connectedPinKeys.has(keyOf(comp.id, p.id)));
      const isCompact2Pin = COMPACT_TWO_PIN_KINDS.has(symbolKind) && def.pins.length === 2;
      const shownPins = isCompact2Pin
        ? def.pins
        : connectedPins.length > 0
          ? connectedPins
          : pickKeyPins(def.pins, 6);

      const formatPinLabel = (p: PinDefinition, idx: number): string => {
        if (comp.type === 'capacitor' && comp.props?.capacitorKind === 'ceramic') {
          return idx === 0 ? '1' : '2';
        }
        return p.label || p.id;
      };

      const leftPins: NodeDraft['leftPins'] = [];
      const rightPins: NodeDraft['rightPins'] = [];

      if (isCompact2Pin) {
        const width = 112;
        const height = 56;
        leftPins.push({ pin: shownPins[0], label: formatPinLabel(shownPins[0], 0), yOff: height / 2 });
        rightPins.push({ pin: shownPins[1], label: formatPinLabel(shownPins[1], 1), yOff: height / 2 });
        return { comp, def, colIdx, symbolKind, valueText, width, height, leftPins, rightPins };
      }

      if (shownPins.length === 1) {
        const target = colIdx === 0 ? rightPins : leftPins;
        target.push({ pin: shownPins[0], label: formatPinLabel(shownPins[0], 0), yOff: 0 });
      } else {
        const leftCount = Math.floor(shownPins.length / 2);
        shownPins.forEach((p, idx) => {
          const entry = { pin: p, label: formatPinLabel(p, idx), yOff: 0 };
          if (idx < leftCount) leftPins.push(entry);
          else rightPins.push(entry);
        });
      }

      const maxLeftChars = leftPins.reduce((acc, p) => Math.max(acc, p.label.length), 0);
      const maxRightChars = rightPins.reduce((acc, p) => Math.max(acc, p.label.length), 0);
      const titleChars = comp.label.length;
      const width = Math.max(
        136,
        Math.min(220, Math.max((maxLeftChars + maxRightChars) * 6.8 + 46, titleChars * 6.8 + 28)),
      );
      const maxSide = Math.max(leftPins.length, rightPins.length, 1);
      const height = Math.max(64, HEADER_H + maxSide * PIN_PITCH + BOTTOM_PAD);

      leftPins.forEach((p, idx) => {
        p.yOff = HEADER_H + 11 + idx * PIN_PITCH;
      });
      rightPins.forEach((p, idx) => {
        p.yOff = HEADER_H + 11 + idx * PIN_PITCH;
      });

      return { comp, def, colIdx, symbolKind, valueText, width, height, leftPins, rightPins };
    }),
  );

  // Place columns with generous gutters proportional to net count
  const netCount = connectedNetEntries.length;
  const gutterW = Math.max(96, Math.min(220, 48 + netCount * 12));
  const leftMargin = Math.max(64, 36 + Math.min(netCount, 6) * 10);
  const rightMargin = Math.max(64, 36 + Math.min(netCount, 6) * 10);

  const colBounds: Array<{ minX: number; maxX: number }> = [];
  const nodes: SchematicNode[] = [];
  const pinLookup = new Map<
    string,
    { pin: SchematicPin; node: SchematicNode; colIdx: number }
  >();

  let curX = leftMargin;
  let maxBottomY = TOP_MARGIN + 100;

  for (let c = 0; c < colDrafts.length; c++) {
    const drafts = colDrafts[c];
    const colMaxW = drafts.reduce((m, d) => Math.max(m, d.width), 120);
    colBounds.push({ minX: curX, maxX: curX + colMaxW });

    let curY = TOP_MARGIN;
    for (const d of drafts) {
      const nodeX = roundCoord(curX + (colMaxW - d.width) / 2);
      const nodeY = roundCoord(curY);
      const pins: SchematicPin[] = [];

      for (const lp of d.leftPins) {
        pins.push({
          pinId: lp.pin.id,
          label: lp.label,
          x: nodeX,
          y: roundCoord(nodeY + lp.yOff),
          side: 'left',
        });
      }
      for (const rp of d.rightPins) {
        pins.push({
          pinId: rp.pin.id,
          label: rp.label,
          x: roundCoord(nodeX + d.width),
          y: roundCoord(nodeY + rp.yOff),
          side: 'right',
        });
      }

      const node: SchematicNode = {
        componentId: d.comp.id,
        type: d.comp.type,
        label: d.comp.label,
        symbolKind: d.symbolKind,
        ...(d.valueText ? { valueText: d.valueText } : {}),
        x: nodeX,
        y: nodeY,
        width: roundCoord(d.width),
        height: roundCoord(d.height),
        pins,
      };
      nodes.push(node);

      for (const sp of pins) {
        pinLookup.set(keyOf(node.componentId, sp.pinId), { pin: sp, node, colIdx: c });
      }

      curY += d.height + ROW_GAP;
      if (curY > maxBottomY) maxBottomY = curY;
    }

    curX += colMaxW + gutterW;
  }

  const contentRightX = colBounds.length > 0 ? colBounds[colBounds.length - 1].maxX : 320;

  // 3. Orthogonal channel routing
  // Gutter index g:
  //   g = -1: left of column 0
  //   g = 0..colBounds.length-2: between column g and g+1
  //   g = colBounds.length-1: right of last column
  const gutterSlots = new Map<number, number>();
  const allocateTrunkX = (gutterIdx: number): number => {
    const slot = gutterSlots.get(gutterIdx) ?? 0;
    gutterSlots.set(gutterIdx, slot + 1);
    const step = 10;
    if (gutterIdx < 0) {
      return roundCoord(Math.max(16, colBounds[0].minX - 24 - slot * step));
    }
    if (gutterIdx >= colBounds.length - 1) {
      return roundCoord(contentRightX + 24 + slot * step);
    }
    const leftEdge = colBounds[gutterIdx].maxX + 22;
    const rightEdge = colBounds[gutterIdx + 1].minX - 22;
    const span = Math.max(10, rightEdge - leftEdge);
    const offset = (slot * step) % span;
    return roundCoord(leftEdge + offset);
  };

  const hitsAnyNodeHorizontally = (
    x1: number,
    x2: number,
    y: number,
    ignoreCompId: string,
  ): boolean => {
    const lo = Math.min(x1, x2);
    const hi = Math.max(x1, x2);
    for (const n of nodes) {
      if (n.componentId === ignoreCompId) continue;
      if (y >= n.y - 4 && y <= n.y + n.height + 4 && hi > n.x - 4 && lo < n.x + n.width + 4) {
        return true;
      }
    }
    return false;
  };

  const routes: SchematicNetRoute[] = [];
  let detourTrackIdx = 0;
  let maxRouteX = contentRightX;
  let maxRouteY = maxBottomY;

  connectedNetEntries.forEach(([root, members], netIdx) => {
    const resolvedPins = members
      .map((m) => pinLookup.get(keyOf(m.comp.id, m.pin.id)))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    if (resolvedPins.length < 2) return;

    const netName = inferNetName(members, netIdx);
    const color = inferNetColor(netName, netWireColor.get(root), netIdx);

    const minCol = Math.min(...resolvedPins.map((p) => p.colIdx));
    const maxCol = Math.max(...resolvedPins.map((p) => p.colIdx));
    let gutterIdx: number;
    if (maxCol > minCol) {
      gutterIdx = minCol;
    } else {
      const rightCount = resolvedPins.filter((p) => p.pin.side === 'right').length;
      gutterIdx = rightCount >= resolvedPins.length / 2 ? minCol : minCol - 1;
    }

    const trunkX = allocateTrunkX(gutterIdx);
    if (trunkX > maxRouteX) maxRouteX = trunkX;

    const rawSegments: Array<[[number, number], [number, number]]> = [];
    const pushSeg = (ax: number, ay: number, bx: number, by: number) => {
      const rx1 = roundCoord(ax);
      const ry1 = roundCoord(ay);
      const rx2 = roundCoord(bx);
      const ry2 = roundCoord(by);
      if (rx1 === rx2 && ry1 === ry2) return;
      rawSegments.push([
        [rx1, ry1],
        [rx2, ry2],
      ]);
      if (Math.max(rx1, rx2) > maxRouteX) maxRouteX = Math.max(rx1, rx2);
      if (Math.max(ry1, ry2) > maxRouteY) maxRouteY = Math.max(ry1, ry2);
    };

    const trunkYs: number[] = [];

    for (const item of resolvedPins) {
      const { pin, node, colIdx } = item;
      const facesTrunk =
        (pin.side === 'right' && trunkX >= pin.x + 6) ||
        (pin.side === 'left' && trunkX <= pin.x - 6);

      if (facesTrunk && !hitsAnyNodeHorizontally(pin.x, trunkX, pin.y, node.componentId)) {
        pushSeg(pin.x, pin.y, trunkX, pin.y);
        trunkYs.push(pin.y);
      } else {
        const stubOut = 14 + (detourTrackIdx % 4) * 5;
        const colBound = colBounds[colIdx];
        const exitX = roundCoord(
          pin.side === 'left' ? colBound.minX - stubOut : colBound.maxX + stubOut,
        );
        const railY = roundCoord(maxBottomY + 12 + detourTrackIdx * 12);
        detourTrackIdx += 1;

        pushSeg(pin.x, pin.y, exitX, pin.y);
        pushSeg(exitX, pin.y, exitX, railY);
        pushSeg(exitX, railY, trunkX, railY);
        trunkYs.push(railY);
      }
    }

    if (trunkYs.length >= 2) {
      const minY = Math.min(...trunkYs);
      const maxY = Math.max(...trunkYs);
      pushSeg(trunkX, minY, trunkX, maxY);
    }

    const junctions = computeJunctions(rawSegments);
    routes.push({
      netId: `net-${netIdx + 1}`,
      name: netName,
      color,
      segments: rawSegments,
      junctions,
    });
  });

  const width = Math.max(320, Math.ceil(maxRouteX + rightMargin));
  const height = Math.max(200, Math.ceil(maxRouteY + 36));

  return { width, height, nodes, routes };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeColor(color: string, fallback: string): string {
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^[a-zA-Z]+$/.test(trimmed)) return trimmed;
  return fallback;
}

function adjustWireColorForTheme(color: string, theme: 'light' | 'dark'): string {
  const safe = sanitizeColor(color, theme === 'dark' ? '#94a3b8' : '#1e293b');
  if (theme !== 'dark') return safe;
  const hex = safe.toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(hex)) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma < 0.12) return '#94a3b8';
  }
  return safe;
}

interface ThemePalette {
  bg: string;
  gridDot: string;
  nodeFill: string;
  nodeStroke: string;
  headerFill: string;
  text: string;
  muted: string;
  symbolStroke: string;
  accent: string;
}

const PALETTES: Record<'light' | 'dark', ThemePalette> = {
  light: {
    bg: '#ffffff',
    gridDot: '#cbd5e1',
    nodeFill: '#f8fafc',
    nodeStroke: '#334155',
    headerFill: '#e2e8f0',
    text: '#0f172a',
    muted: '#475569',
    symbolStroke: '#0f172a',
    accent: '#0284c7',
  },
  dark: {
    bg: '#0f172a',
    gridDot: '#334155',
    nodeFill: '#1e293b',
    nodeStroke: '#94a3b8',
    headerFill: '#0b1220',
    text: '#f8fafc',
    muted: '#cbd5e1',
    symbolStroke: '#e2e8f0',
    accent: '#38bdf8',
  },
};

function renderCompactSymbol(node: SchematicNode, pal: ThemePalette): string {
  const cx = roundCoord(node.x + node.width / 2);
  const cy = roundCoord(node.y + node.height / 2);
  const lx = roundCoord(node.x);
  const rx = roundCoord(node.x + node.width);
  const labelText = escapeXml(node.label);
  const valText = node.valueText ? escapeXml(node.valueText) : '';
  const parts: string[] = [];

  parts.push(
    `<text x="${cx}" y="${roundCoord(node.y + 10)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${pal.text}">${labelText}</text>`,
  );

  if (node.symbolKind === 'resistor') {
    const startX = roundCoord(cx - 28);
    const endX = roundCoord(cx + 28);
    const pts = [
      `${startX},${cy}`,
      `${roundCoord(cx - 22)},${roundCoord(cy - 8)}`,
      `${roundCoord(cx - 13)},${roundCoord(cy + 8)}`,
      `${roundCoord(cx - 4)},${roundCoord(cy - 8)}`,
      `${roundCoord(cx + 5)},${roundCoord(cy + 8)}`,
      `${roundCoord(cx + 14)},${roundCoord(cy - 8)}`,
      `${roundCoord(cx + 22)},${roundCoord(cy + 8)}`,
      `${endX},${cy}`,
    ].join(' ');
    parts.push(
      `<line x1="${lx}" y1="${cy}" x2="${startX}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      `<polyline points="${pts}" fill="none" stroke="${pal.symbolStroke}" stroke-width="2" stroke-linejoin="round" />`,
      `<line x1="${endX}" y1="${cy}" x2="${rx}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
    );
  } else if (node.symbolKind === 'led') {
    const triLeft = roundCoord(cx - 12);
    const triRight = roundCoord(cx + 10);
    parts.push(
      `<line x1="${lx}" y1="${cy}" x2="${triLeft}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      `<polygon points="${triLeft},${roundCoord(cy - 10)} ${triLeft},${roundCoord(cy + 10)} ${triRight},${cy}" fill="${pal.nodeFill}" stroke="${pal.symbolStroke}" stroke-width="2" stroke-linejoin="round" />`,
      `<line x1="${triRight}" y1="${roundCoord(cy - 10)}" x2="${triRight}" y2="${roundCoord(cy + 10)}" stroke="${pal.symbolStroke}" stroke-width="2.2" />`,
      `<line x1="${triRight}" y1="${cy}" x2="${rx}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      // Emission arrows
      `<line x1="${roundCoord(cx + 2)}" y1="${roundCoord(cy - 12)}" x2="${roundCoord(cx + 11)}" y2="${roundCoord(cy - 20)}" stroke="${pal.accent}" stroke-width="1.5" />`,
      `<polygon points="${roundCoord(cx + 12)},${roundCoord(cy - 21)} ${roundCoord(cx + 7)},${roundCoord(cy - 19)} ${roundCoord(cx + 10)},${roundCoord(cy - 16)}" fill="${pal.accent}" />`,
      `<line x1="${roundCoord(cx + 9)}" y1="${roundCoord(cy - 8)}" x2="${roundCoord(cx + 18)}" y2="${roundCoord(cy - 16)}" stroke="${pal.accent}" stroke-width="1.5" />`,
      `<polygon points="${roundCoord(cx + 19)},${roundCoord(cy - 17)} ${roundCoord(cx + 14)},${roundCoord(cy - 15)} ${roundCoord(cx + 17)},${roundCoord(cy - 12)}" fill="${pal.accent}" />`,
    );
  } else if (node.symbolKind === 'capacitor') {
    const p1 = roundCoord(cx - 5);
    const p2 = roundCoord(cx + 5);
    const isPolarized = node.pins.some((p) => p.label === '+');
    parts.push(
      `<line x1="${lx}" y1="${cy}" x2="${p1}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      `<line x1="${p1}" y1="${roundCoord(cy - 13)}" x2="${p1}" y2="${roundCoord(cy + 13)}" stroke="${pal.symbolStroke}" stroke-width="2.5" />`,
      `<line x1="${p2}" y1="${roundCoord(cy - 13)}" x2="${p2}" y2="${roundCoord(cy + 13)}" stroke="${pal.symbolStroke}" stroke-width="2.5" />`,
      `<line x1="${p2}" y1="${cy}" x2="${rx}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
    );
    if (isPolarized) {
      parts.push(
        `<text x="${roundCoord(p1 - 10)}" y="${roundCoord(cy - 8)}" text-anchor="middle" font-size="11" font-weight="700" fill="${pal.symbolStroke}">+</text>`,
      );
    }
  } else if (node.symbolKind === 'power') {
    const x1 = roundCoord(cx - 10);
    const x2 = roundCoord(cx - 2);
    const x3 = roundCoord(cx + 6);
    const x4 = roundCoord(cx + 14);
    parts.push(
      `<line x1="${lx}" y1="${cy}" x2="${x1}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      `<line x1="${x1}" y1="${roundCoord(cy - 13)}" x2="${x1}" y2="${roundCoord(cy + 13)}" stroke="${pal.symbolStroke}" stroke-width="2.2" />`,
      `<line x1="${x2}" y1="${roundCoord(cy - 7)}" x2="${x2}" y2="${roundCoord(cy + 7)}" stroke="${pal.symbolStroke}" stroke-width="3" />`,
      `<line x1="${x3}" y1="${roundCoord(cy - 13)}" x2="${x3}" y2="${roundCoord(cy + 13)}" stroke="${pal.symbolStroke}" stroke-width="2.2" />`,
      `<line x1="${x4}" y1="${roundCoord(cy - 7)}" x2="${x4}" y2="${roundCoord(cy + 7)}" stroke="${pal.symbolStroke}" stroke-width="3" />`,
      `<line x1="${x4}" y1="${cy}" x2="${rx}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      `<text x="${roundCoord(x1 - 9)}" y="${roundCoord(cy - 7)}" text-anchor="middle" font-size="11" font-weight="700" fill="#dc2626">+</text>`,
      `<text x="${roundCoord(x4 + 9)}" y="${roundCoord(cy - 7)}" text-anchor="middle" font-size="11" font-weight="700" fill="${pal.muted}">-</text>`,
    );
  } else {
    // button / switch
    const c1 = roundCoord(cx - 14);
    const c2 = roundCoord(cx + 14);
    parts.push(
      `<line x1="${lx}" y1="${cy}" x2="${c1}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      `<circle cx="${c1}" cy="${cy}" r="3" fill="${pal.nodeFill}" stroke="${pal.symbolStroke}" stroke-width="1.8" />`,
      `<circle cx="${c2}" cy="${cy}" r="3" fill="${pal.nodeFill}" stroke="${pal.symbolStroke}" stroke-width="1.8" />`,
      `<line x1="${c1}" y1="${roundCoord(cy - 2)}" x2="${c2}" y2="${roundCoord(cy - 11)}" stroke="${pal.symbolStroke}" stroke-width="2" stroke-linecap="round" />`,
      `<line x1="${cx}" y1="${roundCoord(cy - 7)}" x2="${cx}" y2="${roundCoord(cy - 15)}" stroke="${pal.symbolStroke}" stroke-width="1.5" />`,
      `<line x1="${roundCoord(cx - 8)}" y1="${roundCoord(cy - 15)}" x2="${roundCoord(cx + 8)}" y2="${roundCoord(cy - 15)}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
      `<line x1="${c2}" y1="${cy}" x2="${rx}" y2="${cy}" stroke="${pal.symbolStroke}" stroke-width="2" />`,
    );
  }

  // Terminal dots & optional value text
  for (const p of node.pins) {
    parts.push(
      `<circle cx="${roundCoord(p.x)}" cy="${roundCoord(p.y)}" r="2.6" fill="${pal.symbolStroke}" />`,
    );
  }
  if (valText) {
    parts.push(
      `<text x="${cx}" y="${roundCoord(node.y + node.height - 2)}" text-anchor="middle" font-size="10" fill="${pal.muted}">${valText}</text>`,
    );
  }
  return `<g data-node-id="${escapeXml(node.componentId)}" data-symbol="${node.symbolKind}">${parts.join('')}</g>`;
}

function renderBoxNode(node: SchematicNode, pal: ThemePalette): string {
  const x = roundCoord(node.x);
  const y = roundCoord(node.y);
  const w = roundCoord(node.width);
  const h = roundCoord(node.height);
  const cx = roundCoord(x + w / 2);
  const parts: string[] = [];

  parts.push(
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${pal.nodeFill}" stroke="${pal.nodeStroke}" stroke-width="1.8" />`,
    `<path d="M ${x + 6} ${y} H ${x + w - 6} A 6 6 0 0 1 ${x + w} ${y + 6} V ${y + HEADER_H} H ${x} V ${y + 6} A 6 6 0 0 1 ${x + 6} ${y} Z" fill="${pal.headerFill}" />`,
    `<line x1="${x}" y1="${roundCoord(y + HEADER_H)}" x2="${roundCoord(x + w)}" y2="${roundCoord(y + HEADER_H)}" stroke="${pal.nodeStroke}" stroke-width="1" opacity="0.6" />`,
  );

  if (node.symbolKind === 'mcu' || node.symbolKind === 'ic') {
    parts.push(
      `<path d="M ${roundCoord(cx - 7)} ${y} A 7 7 0 0 0 ${roundCoord(cx + 7)} ${y}" fill="none" stroke="${pal.nodeStroke}" stroke-width="1.4" />`,
    );
  }

  parts.push(
    `<text x="${cx}" y="${roundCoord(y + 17)}" text-anchor="middle" font-size="11" font-weight="700" fill="${pal.text}">${escapeXml(node.label)}</text>`,
  );

  if (node.valueText) {
    parts.push(
      `<text x="${cx}" y="${roundCoord(y + h - 5)}" text-anchor="middle" font-size="9.5" fill="${pal.muted}">${escapeXml(node.valueText)}</text>`,
    );
  }

  for (const p of node.pins) {
    const px = roundCoord(p.x);
    const py = roundCoord(p.y);
    const isLeft = p.side === 'left';
    const labelX = roundCoord(isLeft ? px + 8 : px - 8);
    const anchor = isLeft ? 'start' : 'end';
    parts.push(
      `<line x1="${px}" y1="${py}" x2="${roundCoord(isLeft ? px - 5 : px + 5)}" y2="${py}" stroke="${pal.nodeStroke}" stroke-width="1.6" />`,
      `<circle cx="${px}" cy="${py}" r="2.6" fill="${pal.accent}" stroke="${pal.nodeFill}" stroke-width="1" />`,
      `<text x="${labelX}" y="${roundCoord(py + 3.5)}" text-anchor="${anchor}" font-size="10" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="${pal.text}">${escapeXml(p.label)}</text>`,
    );
  }

  return `<g data-node-id="${escapeXml(node.componentId)}" data-symbol="${node.symbolKind}">${parts.join('')}</g>`;
}

export function renderSchematicSvg(
  diagram: SchematicDiagram,
  options?: { title?: string; theme?: 'light' | 'dark' },
): string {
  const theme = options?.theme ?? 'light';
  const pal = PALETTES[theme];
  const w = Math.max(320, Math.round(Number.isFinite(diagram.width) ? diagram.width : 420));
  const h = Math.max(200, Math.round(Number.isFinite(diagram.height) ? diagram.height : 240));
  const patternId = `dycth-grid-${theme}`;

  const chunks: string[] = [];
  chunks.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif">`,
  );
  chunks.push(
    `<defs><pattern id="${patternId}" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="${pal.gridDot}" opacity="0.65" /></pattern></defs>`,
  );
  chunks.push(`<rect width="${w}" height="${h}" fill="${pal.bg}" />`);
  chunks.push(`<rect width="${w}" height="${h}" fill="url(#${patternId})" />`);

  if (options?.title) {
    chunks.push(
      `<g data-role="title-block">`,
      `<rect x="12" y="10" width="${Math.max(180, w - 24)}" height="32" rx="6" fill="${pal.nodeFill}" stroke="${pal.nodeStroke}" stroke-width="1" opacity="0.95" />`,
      `<text x="24" y="30" font-size="13" font-weight="700" fill="${pal.text}">${escapeXml(options.title)}</text>`,
      `<text x="${w - 24}" y="30" text-anchor="end" font-size="10.5" fill="${pal.muted}">DycTh 3D · 2D Schematic</text>`,
      `</g>`,
    );
  }

  // Render orthogonal net routes
  chunks.push(`<g data-role="routes">`);
  for (const route of diagram.routes) {
    const stroke = adjustWireColorForTheme(route.color, theme);
    chunks.push(`<g data-net-id="${escapeXml(route.netId)}" data-net-name="${escapeXml(route.name)}">`);
    for (const [[x1, y1], [x2, y2]] of route.segments) {
      chunks.push(
        `<line x1="${roundCoord(x1)}" y1="${roundCoord(y1)}" x2="${roundCoord(x2)}" y2="${roundCoord(y2)}" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" />`,
      );
    }
    for (const [jx, jy] of route.junctions) {
      chunks.push(
        `<circle cx="${roundCoord(jx)}" cy="${roundCoord(jy)}" r="3.6" fill="${stroke}" />`,
      );
    }
    chunks.push(`</g>`);
  }
  chunks.push(`</g>`);

  // Render component symbols / IC boxes
  chunks.push(`<g data-role="nodes">`);
  for (const node of diagram.nodes) {
    const isCompact = COMPACT_TWO_PIN_KINDS.has(node.symbolKind) && node.pins.length === 2;
    chunks.push(isCompact ? renderCompactSymbol(node, pal) : renderBoxNode(node, pal));
  }
  chunks.push(`</g>`);

  chunks.push(`</svg>`);
  return chunks.join('');
}
