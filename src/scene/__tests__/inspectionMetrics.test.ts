import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ComponentDefinition } from '../../catalog/components';
import { INSPECTION_TOLERANCE_MM, measureComponentGeometry } from '../inspectionMetrics';

function makeTestDef(overrides?: Partial<ComponentDefinition>): ComponentDefinition {
  return {
    type: 'led',
    name: 'Peça Teste',
    category: 'output',
    description: 'Teste de inspeção geométrica',
    size: [0.02, 0.01, 0.01], // 20 x 10 x 10 mm
    pins: [
      { id: 'P1', label: 'P1', localPos: [-0.01, 0.005, 0], role: 'passive' },
      { id: 'P2', label: 'P2', localPos: [0.01, 0.005, 0], role: 'passive' },
    ],
    ...overrides,
  };
}

describe('inspectionMetrics — 3D geometry & pin deviation (> 0.5 mm)', () => {
  it('reports zero deviations when mesh footprint, base Y=0, XZ center, and pins align within 0.5 mm', () => {
    const def = makeTestDef();
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.01));
    body.position.set(0, 0.005, 0);
    root.add(body);

    const report = measureComponentGeometry(root, def);

    expect(report.withinTolerance).toBe(true);
    expect(report.deviations).toEqual([]);
    expect(report.outOfTolerancePins).toEqual([]);
    expect(report.centerXzDeviationMm).toBeCloseTo(0, 4);
    expect(report.baseYDeviationMm).toBeCloseTo(0, 4);
    expect(report.maxPinDeviationMm).toBeCloseTo(0, 4);
  });

  it('flags size, center XZ, base Y, and pin deviations above 0.5 mm', () => {
    const def = makeTestDef();
    const root = new THREE.Group();
    // 22mm wide (+2mm), shifted +1.2mm in X and +1.5mm in Y
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.01, 0.01));
    body.position.set(0.0012, 0.0065, 0);
    root.add(body);

    const report = measureComponentGeometry(root, def);

    expect(report.withinTolerance).toBe(false);
    expect(report.deviations.some((d) => d.kind === 'size_x')).toBe(true);
    expect(report.deviations.some((d) => d.kind === 'center_xz')).toBe(true);
    expect(report.deviations.some((d) => d.kind === 'base_y')).toBe(true);
    // P1 at x = -10mm, while shifted box min.x is 1.2 - 11 = -9.8mm (0.2mm gap),
    // and box min.y is 6.5 - 5 = 1.5mm (still below P1 y=5mm, so P1 distance is 0.2mm <= 0.5mm).
    // Now add a floating pin at y = 0.0005 (1.0mm below box min.y = 1.5mm) to verify pin deviation.
    const defFloating = makeTestDef({
      pins: [
        { id: 'OK_PIN', label: 'OK', localPos: [-0.009, 0.005, 0], role: 'passive' },
        { id: 'BAD_PIN', label: 'BAD', localPos: [0, 0.0005, 0], role: 'passive' },
      ],
    });
    const floatingReport = measureComponentGeometry(root, defFloating);
    expect(floatingReport.outOfTolerancePins.map((p) => p.pinId)).toEqual(['BAD_PIN']);
    expect(floatingReport.outOfTolerancePins[0].contactDistanceMm).toBeCloseTo(1.0, 2);
  });

  it('distinguishes pins within 0.5 mm tolerance (0.3 mm) from pins exceeding it (0.8 mm)', () => {
    const def = makeTestDef({
      pins: [
        { id: 'NEAR', label: 'Near', localPos: [0.0103, 0.005, 0], role: 'passive' }, // 0.3 mm outside
        { id: 'FAR', label: 'Far', localPos: [0.0108, 0.005, 0], role: 'passive' }, // 0.8 mm outside
      ],
    });
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.01));
    body.position.set(0, 0.005, 0);
    root.add(body);

    const report = measureComponentGeometry(root, def);
    const near = report.pinResults.find((p) => p.pinId === 'NEAR')!;
    const far = report.pinResults.find((p) => p.pinId === 'FAR')!;

    expect(near.contactDistanceMm).toBeCloseTo(0.3, 2);
    expect(near.exceedsTolerance).toBe(false);
    expect(far.contactDistanceMm).toBeCloseTo(0.8, 2);
    expect(far.exceedsTolerance).toBe(true);
    expect(far.contactDistanceMm).toBeGreaterThan(INSPECTION_TOLERANCE_MM);
  });

  it('treats pins seated inside a solid female header mesh as 0 mm contact distance', () => {
    const def = makeTestDef({
      size: [0.04, 0.012, 0.02],
      pins: [{ id: 'D13', label: 'D13', localPos: [0, 0.01, 0], role: 'gpio' }],
    });
    const root = new THREE.Group();
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.002, 0.02));
    pcb.position.set(0, 0.001, 0);
    // 6mm tall female header (y: 0.006 .. 0.012); pin at y=0.010 is 2mm deep inside
    const header = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.004));
    header.position.set(0, 0.009, 0);
    root.add(pcb, header);

    const report = measureComponentGeometry(root, def);
    expect(report.pinResults[0].contactDistanceMm).toBe(0);
    expect(report.withinTolerance).toBe(true);
  });

  it('ignores pin hit targets and inspection helper overlays', () => {
    const def = makeTestDef({
      pins: [{ id: 'P1', label: 'P1', localPos: [0.02, 0.005, 0], role: 'passive' }],
    });
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.01));
    body.position.set(0, 0.005, 0);
    const hitTarget = new THREE.Mesh(new THREE.SphereGeometry(0.004));
    hitTarget.position.set(0.02, 0.005, 0);
    hitTarget.userData = { isPinTarget: true };
    root.add(body, hitTarget);

    const report = measureComponentGeometry(root, def);
    expect(report.meshCount).toBe(1);
    expect(report.pinResults[0].contactDistanceMm).toBeCloseTo(10, 1);
    expect(report.pinResults[0].exceedsTolerance).toBe(true);
  });
});
