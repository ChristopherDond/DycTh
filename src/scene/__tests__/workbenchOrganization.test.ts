import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { CURRENT_SCHEMA_VERSION, validateProject } from '../../projects/projectSchema';
import { computeComponentAABBs, computeWireRoute, organizeWireRoutes } from '../wireRouting';
import {
  deleteSelectedComponents,
  filterCommandPaletteEntries,
  findComponentsInScreenRect,
  type PaletteEntry,
  translateSelectedComponents,
} from '../workbenchSelection';

const makeComp = (
  id: string,
  type: PlacedComponent['type'],
  position: [number, number, number],
  label = id,
): PlacedComponent => ({
  id,
  type,
  label,
  position,
  rotationY: 0,
});

describe('D5 — Wire routing lane separation & auto-organize', () => {
  it('offsets orthogonal and curved wire routes laterally and vertically when laneOffset is non-zero', () => {
    const start: [number, number, number] = [-0.08, 0.01, 0];
    const end: [number, number, number] = [0.08, 0.01, 0];

    const orthoCenter = computeWireRoute(start, end, [], 'orthogonal', [], 0);
    const orthoLanePos = computeWireRoute(start, end, [], 'orthogonal', [], 2);
    const orthoLaneNeg = computeWireRoute(start, end, [], 'orthogonal', [], -2);

    // Middle leg shifts by laneOffset * 0.004m and routeY lifts by |laneOffset| * 0.002m
    expect(orthoLanePos[2][0] - orthoCenter[2][0]).toBeCloseTo(0.008, 5);
    expect(orthoLaneNeg[2][0] - orthoCenter[2][0]).toBeCloseTo(-0.008, 5);
    expect(orthoLanePos[1][1] - orthoCenter[1][1]).toBeCloseTo(0.004, 5);
    expect(orthoLaneNeg[1][1] - orthoCenter[1][1]).toBeCloseTo(0.004, 5);

    const curvedCenter = computeWireRoute(start, end, [], 'curved', [], 0);
    const curvedLane = computeWireRoute(start, end, [], 'curved', [], 1);

    // Perpendicular to +X span is +Z (or -Z) with magnitude 0.004m
    expect(Math.abs(curvedLane[2][2] - curvedCenter[2][2])).toBeCloseTo(0.004, 5);
    expect(curvedLane[2][1] - curvedCenter[2][1]).toBeCloseTo(0.002, 5);
  });

  it('assigns centered routeLane offsets for parallel wires and picks orthogonal/curved intelligently', () => {
    const uno = makeComp('uno', 'arduino_uno', [-0.1, 0, -0.05]);
    const bb = makeComp('bb', 'breadboard', [0.08, 0, -0.05]);
    const led = makeComp('led', 'led', [-0.01, 0, 0.12]);
    const res = makeComp('res', 'resistor', [0.01, 0, 0.12]);
    const components = [uno, bb, led, res];

    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'bb', toPinId: '1a', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bb', fromPinId: '2a', toComponentId: 'uno', toPinId: 'D12', color: '#3b82f6' },
      { id: 'w3', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'bb', toPinId: '3a', color: '#111827' },
      // Short unobstructed wire (< 30mm) should stay curved with lane 0
      { id: 'wShort', fromComponentId: 'led', fromPinId: 'K', toComponentId: 'res', toPinId: 'P1', color: '#22c55e', routeStyle: 'orthogonal' },
    ];

    const first = organizeWireRoutes(wires, components);
    expect(first.wires).toHaveLength(4);
    expect(first.updatedCount).toBe(4);

    // Three wires sharing unordered pair (uno, bb) get centered lanes -1, 0, 1 and orthogonal style (dist >= 0.03m)
    expect(first.wires[0].routeLane).toBe(-1);
    expect(first.wires[1].routeLane).toBe(0);
    expect(first.wires[2].routeLane).toBe(1);
    expect(first.wires[0].routeStyle).toBe('orthogonal');
    expect(first.wires[1].routeStyle).toBe('orthogonal');
    expect(first.wires[2].routeStyle).toBe('orthogonal');

    // Short unobstructed wire becomes curved with lane 0
    expect(first.wires[3].routeStyle).toBe('curved');
    expect(first.wires[3].routeLane).toBe(0);

    // Idempotent second pass reports 0 updates
    const second = organizeWireRoutes(first.wires, components);
    expect(second.updatedCount).toBe(0);
  });

  it('assigns -1 and 1 for a 2-wire pair, switches short obstructed wire to orthogonal, and respects targetWireIds', () => {
    const led1 = makeComp('led1', 'led', [-0.012, 0, 0]);
    const led2 = makeComp('led2', 'led', [0.012, 0, 0]);
    const blocker = makeComp('blk', 'servo', [0, 0, 0]);
    const components = [led1, led2, blocker];

    const wires: WireConnection[] = [
      { id: 'wa', fromComponentId: 'led1', fromPinId: 'A', toComponentId: 'led2', toPinId: 'A', color: '#ef4444' },
      { id: 'wb', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'led2', toPinId: 'K', color: '#111827' },
    ];

    const subsetOnly = organizeWireRoutes(wires, components, new Set(['wa']));
    expect(subsetOnly.wires[1]).toBe(wires[1]); // untouched verbatim
    expect(subsetOnly.wires[0].routeStyle).toBe('orthogonal'); // obstacle between pins forces orthogonal
    expect(subsetOnly.wires[0].routeLane).toBe(-1); // separates from sibling wire wb on same pair

    const both = organizeWireRoutes(wires, components);
    expect(both.wires.map((w) => w.routeLane)).toEqual([-1, 1]);
    expect(both.wires.every((w) => w.routeStyle === 'orthogonal')).toBe(true);

    // Ensure AABBs helper still works for obstacles
    expect(computeComponentAABBs(components)).toHaveLength(3);

    // Clamps routeLane to [-8, 8] even when > 17 parallel wires share a pair
    const manyWires: WireConnection[] = Array.from({ length: 20 }, (_, i) => ({
      id: `m-${i}`,
      fromComponentId: 'led1',
      fromPinId: 'A',
      toComponentId: 'led2',
      toPinId: 'K',
      color: '#3b82f6',
    }));
    const clamped = organizeWireRoutes(manyWires, components);
    expect(clamped.wires.every((w) => Number.isInteger(w.routeLane) && w.routeLane! >= -8 && w.routeLane! <= 8)).toBe(true);
    expect(Math.min(...clamped.wires.map((w) => w.routeLane!))).toBe(-8);
    expect(Math.max(...clamped.wires.map((w) => w.routeLane!))).toBe(8);
  });

  it('validates optional WireConnection.routeLane (-8..8 integer) in Zod v2 project schema', () => {
    const base = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: 'p-lane',
      name: 'Lane Test',
      description: '',
      viewMode: 'workbench' as const,
      components: [
        makeComp('led1', 'led', [0, 0, 0]),
        makeComp('res1', 'resistor', [0.05, 0, 0]),
      ],
      wires: [
        {
          id: 'w1',
          fromComponentId: 'led1',
          fromPinId: 'A',
          toComponentId: 'res1',
          toPinId: 'P1',
          color: '#ef4444',
          routeStyle: 'orthogonal' as const,
          routeLane: -3,
        },
      ],
    };

    const validRes = validateProject(base);
    expect(validRes.ok).toBe(true);
    if (validRes.ok) {
      expect(validRes.project.wires[0].routeLane).toBe(-3);
    }

    const outOfRange = validateProject({
      ...base,
      wires: [{ ...base.wires[0], routeLane: 9 }],
    });
    expect(outOfRange.ok).toBe(false);

    const nonInt = validateProject({
      ...base,
      wires: [{ ...base.wires[0], routeLane: 1.5 }],
    });
    expect(nonInt.ok).toBe(false);
  });
});

describe('D5 — Box select, group transform/delete, and Command Palette search', () => {
  it('finds components inside a screen rectangle in any drag direction and skips null projections', () => {
    const comps = [
      makeComp('a', 'led', [0, 0, 0]),
      makeComp('b', 'resistor', [0.05, 0, 0]),
      makeComp('c', 'button', [0.1, 0, 0]),
      makeComp('behind', 'buzzer', [-0.1, 0, 0]),
    ];

    const screenMap: Record<string, { x: number; y: number } | null> = {
      '0': { x: 120, y: 150 },
      '0.05': { x: 240, y: 210 },
      '0.1': { x: 400, y: 350 },
      '-0.1': null,
    };

    const project = (pos: [number, number, number]) => screenMap[String(pos[0])] ?? null;

    // Reversed drag (bottom-right to top-left)
    const matched = findComponentsInScreenRect(
      { x1: 260, y1: 230, x2: 100, y2: 140 },
      comps,
      project,
    );
    expect(matched).toEqual(['a', 'b']);
  });

  it('translates selected components while clamping safely to workbench bounds and preserving relative formation', () => {
    const comps = [
      makeComp('a', 'led', [0.10, 0, 0.05]),
      makeComp('b', 'resistor', [0.20, 0, 0.15]),
      makeComp('unselected', 'button', [-0.05, 0, -0.05]),
    ];

    // Try moving way past +X (0.26) and +Z (0.19)
    const moved = translateSelectedComponents(comps, new Set(['a', 'b']), 0.5, 0.5, 0.005);

    const a = moved.find((c) => c.id === 'a')!;
    const b = moved.find((c) => c.id === 'b')!;
    const u = moved.find((c) => c.id === 'unselected')!;

    // b hits the edge (0.26, 0.19), and a stops at (0.16, 0.09) preserving exact 0.10m offset!
    expect(b.position[0]).toBeCloseTo(0.26, 5);
    expect(b.position[2]).toBeCloseTo(0.19, 5);
    expect(a.position[0]).toBeCloseTo(0.16, 5);
    expect(a.position[2]).toBeCloseTo(0.09, 5);
    expect(b.position[0] - a.position[0]).toBeCloseTo(0.10, 5);
    expect(b.position[2] - a.position[2]).toBeCloseTo(0.10, 5);

    // Unselected component did not move
    expect(u.position).toEqual([-0.05, 0, -0.05]);
  });

  it('deletes all selected components and every wire attached to them', () => {
    const comps = [
      makeComp('a', 'led', [0, 0, 0]),
      makeComp('b', 'resistor', [0.05, 0, 0]),
      makeComp('c', 'button', [0.1, 0, 0]),
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'a', fromPinId: 'anode', toComponentId: 'b', toPinId: 'a', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'b', fromPinId: 'b', toComponentId: 'c', toPinId: 'a', color: '#3b82f6' },
      { id: 'w3', fromComponentId: 'c', fromPinId: 'b', toComponentId: 'c', toPinId: 'a', color: '#22c55e' },
    ];

    const res = deleteSelectedComponents(comps, wires, new Set(['a', 'b']));
    expect(res.components.map((c) => c.id)).toEqual(['c']);
    expect(res.wires.map((w) => w.id)).toEqual(['w3']);
  });

  it('filters Command Palette entries diacritic-insensitively with multi-token matching and label prefix priority', () => {
    const entries: PaletteEntry[] = [
      { id: 'act-note', label: 'Adicionar Nota 3D', keywords: 'sticky annotation', category: 'action' },
      { id: 'comp-btn', label: 'Botão Push', subtitle: 'Entrada', keywords: 'button switch tactil', category: 'component' },
      { id: 'act-schem', label: 'Abrir Esquemático 2D', keywords: 'diagram svg png', category: 'action' },
      { id: 'comp-led', label: 'LED 5mm', subtitle: 'Saída', keywords: 'diodo light botao', category: 'component' },
    ];

    // Diacritic-insensitive search prioritizes prefix match ("Botão Push") over keyword match ("LED 5mm")
    const btnResults = filterCommandPaletteEntries(entries, 'botao');
    expect(btnResults.map((e) => e.id)).toEqual(['comp-btn', 'comp-led']);

    // Multi-token across label + keywords without accents
    const schemResults = filterCommandPaletteEntries(entries, 'esquematico svg');
    expect(schemResults.map((e) => e.id)).toEqual(['act-schem']);

    // Empty query returns all entries
    expect(filterCommandPaletteEntries(entries, '   ')).toHaveLength(entries.length);
  });
});
