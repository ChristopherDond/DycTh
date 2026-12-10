import { describe, expect, it } from 'vitest';
import { bomToCsv, buildBomRows } from '../bom';
import { BLANK_PROJECT, STARTER_PROJECTS } from '../projectStore';
import { decodeProjectShareFragment, encodeProjectShareFragment } from '../shareLink';

describe('BOM export & shareable project links', () => {
  it('groups components and exports valid CSV', () => {
    const rows = buildBomRows([
      { id: 'u1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.1, 0, 0], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'r2', type: 'resistor', label: 'R2', position: [0.12, 0, 0], rotationY: 0, props: { resistanceOhm: 220 } },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].isBoard).toBe(true);
    expect(rows[1].quantity).toBe(2);
    const csv = bomToCsv(rows);
    expect(csv).toContain('Componente,Tipo,Quantidade,Placa,Detalhes');
    expect(csv).toContain('220 Ω');
  });

  it('round-trips a starter project through shareable fragment and validates via Zod', async () => {
    const encoded = await encodeProjectShareFragment(STARTER_PROJECTS[0]);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    expect(encoded.fragment.startsWith('#p=')).toBe(true);

    const decoded = await decodeProjectShareFragment(encoded.fragment);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.project.name).toBe(STARTER_PROJECTS[0].name);
    expect(decoded.project.components.length).toBe(STARTER_PROJECTS[0].components.length);
  });

  it('rejects oversized projects and malformed fragments', async () => {
    const huge = {
      ...BLANK_PROJECT,
      description: 'x'.repeat(25_000),
    };
    const encoded = await encodeProjectShareFragment(huge);
    // Compressed repeated 'x' is tiny, so test random/incompressible data instead
    const incompressible = {
      ...BLANK_PROJECT,
      wires: Array.from({ length: 900 }, (_, i) => ({
        id: `w-${((i * 2654435761) >>> 0).toString(36)}-${i}`,
        fromComponentId: `c-${((i * 1597334677) >>> 0).toString(36)}`,
        fromPinId: `P${(i * 7919) % 997}`,
        toComponentId: `d-${((i * 2246822519) >>> 0).toString(36)}`,
        toPinId: `Q${(i * 65537) % 991}`,
        color: '#ef4444',
      })),
    };
    const tooBig = await encodeProjectShareFragment(incompressible);
    expect(encoded.ok).toBe(true);
    expect(tooBig.ok).toBe(false);

    const bad = await decodeProjectShareFragment('#p=z.not-valid-base64!');
    expect(bad.ok).toBe(false);
  });
});
