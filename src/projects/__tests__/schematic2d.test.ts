import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { BREADBOARD_SURFACE_Y, snapComponentToBreadboards } from '../../scene/breadboardSnap';
import { STARTER_PROJECTS } from '../projectStore';
import { buildSchematic2D, renderSchematicSvg } from '../schematic2d';

describe('2D schematic generator (D3)', () => {
  it('handles an empty circuit with a valid finite SVG canvas', () => {
    const diagram = buildSchematic2D([], []);
    expect(diagram.width).toBeGreaterThanOrEqual(320);
    expect(diagram.height).toBeGreaterThanOrEqual(200);
    expect(Number.isFinite(diagram.width)).toBe(true);
    expect(Number.isFinite(diagram.height)).toBe(true);
    expect(diagram.nodes).toEqual([]);
    expect(diagram.routes).toEqual([]);

    const svg = renderSchematicSvg(diagram, { title: 'Empty Bench', theme: 'light' });
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('</svg>');
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('Infinity');
  });

  it('collapses breadboard chains into direct electrical nets and hides breadboard node', () => {
    const starter = STARTER_PROJECTS[0]; // uno + bb + r1 (220Ω) + led1
    const diagram = buildSchematic2D(starter.components, starter.wires);

    expect(diagram.nodes.some((n) => n.type === 'breadboard')).toBe(false);
    expect(diagram.nodes.map((n) => n.componentId).sort()).toEqual(['led1', 'r1', 'uno']);

    const unoNode = diagram.nodes.find((n) => n.componentId === 'uno')!;
    const rNode = diagram.nodes.find((n) => n.componentId === 'r1')!;
    const ledNode = diagram.nodes.find((n) => n.componentId === 'led1')!;

    expect(unoNode.symbolKind).toBe('mcu');
    expect(rNode.symbolKind).toBe('resistor');
    expect(rNode.valueText).toBe('220 Ω');
    expect(ledNode.symbolKind).toBe('led');

    // Only connected MCU pins should be shown (D13 and GND)
    expect(unoNode.pins.map((p) => p.pinId).sort()).toEqual(['D13', 'GND']);

    // 3 collapsed nets: D13-P1, P2-A, K-GND
    expect(diagram.routes).toHaveLength(3);
    expect(diagram.routes.some((r) => r.name === 'GND')).toBe(true);

    // Every segment must be strictly orthogonal with finite coordinates
    for (const route of diagram.routes) {
      expect(route.segments.length).toBeGreaterThan(0);
      for (const [[x1, y1], [x2, y2]] of route.segments) {
        expect(Number.isFinite(x1) && Number.isFinite(y1)).toBe(true);
        expect(Number.isFinite(x2) && Number.isFinite(y2)).toBe(true);
        expect(x1 === x2 || y1 === y2).toBe(true);
      }
    }
  });

  it('resolves snapped breadboard pin contacts without explicit jumper wires', () => {
    const bb: PlacedComponent = {
      id: 'bb1',
      type: 'breadboard',
      label: 'Protoboard',
      position: [0, 0, 0],
      rotationY: 0,
    };
    const rawR: PlacedComponent = {
      id: 'r1',
      type: 'resistor',
      label: 'R1',
      position: [0, BREADBOARD_SURFACE_Y, 0],
      rotationY: 0,
      props: { resistanceOhm: 1000 },
    };
    const rawLed: PlacedComponent = {
      id: 'led1',
      type: 'led',
      label: 'LED1',
      position: [0, BREADBOARD_SURFACE_Y, 0],
      rotationY: 0,
    };

    const snapR = snapComponentToBreadboards(rawR, [-0.02, -0.012], [bb]);
    expect(snapR.snapped).toBe(true);
    const snappedR: PlacedComponent = { ...rawR, position: snapR.position };

    // Place LED anode on the same column as resistor P2 (shifted slightly right)
    const snapLed = snapComponentToBreadboards(rawLed, [snapR.position[0] + 0.0125, -0.008], [bb]);
    expect(snapLed.snapped).toBe(true);
    const snappedLed: PlacedComponent = { ...rawLed, position: snapLed.position };

    const diagram = buildSchematic2D([bb, snappedR, snappedLed], []);
    expect(diagram.nodes.some((n) => n.type === 'breadboard')).toBe(false);
    expect(diagram.routes.length).toBeGreaterThanOrEqual(1);
  });

  it('keeps breadboard node when it is the only component on the workbench', () => {
    const bb: PlacedComponent = {
      id: 'bb-only',
      type: 'breadboard',
      label: 'Protoboard',
      position: [0, 0, 0],
      rotationY: 0,
    };
    const diagram = buildSchematic2D([bb], []);
    expect(diagram.nodes).toHaveLength(1);
    expect(diagram.nodes[0].type).toBe('breadboard');
    expect(diagram.nodes[0].pins.length).toBeGreaterThan(0);
    expect(diagram.nodes[0].pins.length).toBeLessThanOrEqual(6);
  });

  it('renders standalone unconnected components with up to 6 key pins', () => {
    const uno: PlacedComponent = {
      id: 'u1',
      type: 'arduino_uno',
      label: 'Uno',
      position: [0, 0, 0],
      rotationY: 0,
    };
    const diagram = buildSchematic2D([uno], []);
    expect(diagram.nodes).toHaveLength(1);
    expect(diagram.nodes[0].pins.length).toBeGreaterThan(0);
    expect(diagram.nodes[0].pins.length).toBeLessThanOrEqual(6);
  });

  it('records T-junction dots on 3-way nets and keeps all segments strictly orthogonal', () => {
    const components: PlacedComponent[] = [
      { id: 'bat', type: 'battery_lipo', label: 'LiPo', position: [0, 0, 0], rotationY: 0, props: { batteryVoltage: 7.4 } },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.05, 0, 0], rotationY: 0, props: { resistanceOhm: 10000 } },
      { id: 'led1', type: 'led', label: 'LED1', position: [0.1, 0, 0], rotationY: 0 },
      { id: 'led2', type: 'led', label: 'LED2', position: [0.1, 0, 0.05], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'r1', toPinId: 'P1', color: '#dc2626' },
      { id: 'w2', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#f59e0b' },
      { id: 'w3', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led2', toPinId: 'A', color: '#f59e0b' },
      { id: 'w4', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'bat', toPinId: 'GND', color: '#111827' },
      { id: 'w5', fromComponentId: 'led2', fromPinId: 'K', toComponentId: 'bat', toPinId: 'GND', color: '#111827' },
    ];

    const diagram = buildSchematic2D(components, wires);
    const gndRoute = diagram.routes.find((r) => r.name === 'GND');
    expect(gndRoute).toBeDefined();
    expect(gndRoute!.junctions.length).toBeGreaterThanOrEqual(1);

    const sharedSignalRoute = diagram.routes.find((r) => r.color === '#f59e0b');
    expect(sharedSignalRoute).toBeDefined();
    expect(sharedSignalRoute!.junctions.length).toBeGreaterThanOrEqual(1);

    for (const route of diagram.routes) {
      for (const [[x1, y1], [x2, y2]] of route.segments) {
        expect(x1 === x2 || y1 === y2).toBe(true);
      }
    }

    const rNode = diagram.nodes.find((n) => n.componentId === 'r1')!;
    expect(rNode.valueText).toBe('10 kΩ');
    const batNode = diagram.nodes.find((n) => n.componentId === 'bat')!;
    expect(batNode.symbolKind).toBe('power');
    expect(batNode.valueText).toBe('7.4V');
  });

  it('renders distinct symbols, escapes XML special characters, and supports light/dark themes', () => {
    const components: PlacedComponent[] = [
      { id: 'bat', type: 'battery_5v', label: 'PSU <5V> & "Main"', position: [0, 0, 0], rotationY: 0 },
      { id: 'btn', type: 'button', label: "SW'1", position: [0.05, 0, 0], rotationY: 0 },
      { id: 'cap', type: 'capacitor', label: 'C1', position: [0.05, 0, 0.05], rotationY: 0, props: { capacitanceUf: 100, capacitorKind: 'electrolytic' } },
      { id: 'ic', type: 'ic_555', label: 'NE555', position: [0.1, 0, 0], rotationY: 0 },
      { id: 'led', type: 'led', label: 'D1', position: [0.15, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'btn', toPinId: 'A', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'btn', fromPinId: 'B', toComponentId: 'ic', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w3', fromComponentId: 'ic', fromPinId: 'OUT', toComponentId: 'led', toPinId: 'A', color: '#22c55e' },
      { id: 'w4', fromComponentId: 'ic', fromPinId: 'THRES', toComponentId: 'cap', toPinId: 'P1', color: '#3b82f6' },
      { id: 'w5', fromComponentId: 'cap', fromPinId: 'P2', toComponentId: 'bat', toPinId: 'GND', color: '#111827' },
      { id: 'w6', fromComponentId: 'led', fromPinId: 'K', toComponentId: 'bat', toPinId: 'GND', color: '#111827' },
    ];

    const diagram = buildSchematic2D(components, wires);
    expect(diagram.nodes.find((n) => n.componentId === 'btn')?.symbolKind).toBe('button');
    expect(diagram.nodes.find((n) => n.componentId === 'cap')?.symbolKind).toBe('capacitor');
    expect(diagram.nodes.find((n) => n.componentId === 'cap')?.valueText).toBe('100 µF');
    expect(diagram.nodes.find((n) => n.componentId === 'ic')?.symbolKind).toBe('ic');

    const lightSvg = renderSchematicSvg(diagram, { title: 'Test <A & B> "Demo"', theme: 'light' });
    const darkSvg = renderSchematicSvg(diagram, { title: 'Test Dark', theme: 'dark' });

    expect(lightSvg).toContain('Test &lt;A &amp; B&gt; &quot;Demo&quot;');
    expect(lightSvg).toContain('PSU &lt;5V&gt; &amp; &quot;Main&quot;');
    expect(lightSvg).toContain('SW&apos;1');
    expect(lightSvg).not.toContain('PSU <5V>');
    expect(lightSvg).toContain('100 µF');
    expect(lightSvg).not.toEqual(darkSvg);
  });

  it('builds and renders every starter project without NaN or invalid geometry', () => {
    for (const proj of STARTER_PROJECTS) {
      const diagram = buildSchematic2D(proj.components, proj.wires);
      expect(diagram.width).toBeGreaterThanOrEqual(320);
      expect(diagram.height).toBeGreaterThanOrEqual(200);
      const svg = renderSchematicSvg(diagram, { title: proj.name, theme: 'light' });
      expect(svg.startsWith('<svg ')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg).not.toContain('NaN');
      expect(svg).not.toContain('Infinity');
    }
  });
});
