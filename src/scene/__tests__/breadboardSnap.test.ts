import { describe, expect, it } from 'vitest';
import { getPinWorldPos, PlacedComponent } from '../../catalog/components';
import {
  BREADBOARD_SURFACE_Y,
  findBreadboardPinContacts,
  snapComponentToBreadboards,
} from '../breadboardSnap';

const bb: PlacedComponent = {
  id: 'bb',
  type: 'breadboard',
  label: 'Protoboard',
  position: [0.06, 0, 0.02],
  rotationY: 0,
};

describe('breadboardSnap', () => {
  it('snaps led, resistor, and button onto valid adjacent breadboard holes at BREADBOARD_SURFACE_Y', () => {
    const resistor: PlacedComponent = {
      id: 'r1',
      type: 'resistor',
      label: 'R1',
      position: [0, 0, 0],
      rotationY: 0,
      props: { resistanceOhm: 220 },
    };
    // Target near col 7..11, row c
    const resSnap = snapComponentToBreadboards(resistor, [0.03, 0.011], [bb]);
    expect(resSnap.snapped).toBe(true);
    expect(resSnap.position[1]).toBeCloseTo(BREADBOARD_SURFACE_Y, 5);
    expect(resSnap.contacts.map((c) => c.breadboardPinId)).toEqual(
      expect.arrayContaining(['7c', '11c']),
    );

    const led: PlacedComponent = {
      id: 'led1',
      type: 'led',
      label: 'LED',
      position: [0, 0, 0],
      rotationY: 0,
    };
    const ledSnap = snapComponentToBreadboards(led, [0.055, 0.011], [bb]);
    expect(ledSnap.snapped).toBe(true);
    expect(ledSnap.position[1]).toBeCloseTo(BREADBOARD_SURFACE_Y, 5);
    expect(ledSnap.contacts).toHaveLength(2);
    const cols = ledSnap.contacts.map((c) => Number(c.breadboardPinId.match(/^(\d+)/)?.[1]));
    expect(Math.abs(cols[1] - cols[0])).toBe(1);

    const button: PlacedComponent = {
      id: 'btn1',
      type: 'button',
      label: 'Btn',
      position: [0, 0, 0],
      rotationY: 0,
    };
    const btnSnap = snapComponentToBreadboards(button, [0.015, 0.011], [bb]);
    expect(btnSnap.snapped).toBe(true);
    const btnCols = btnSnap.contacts.map((c) => Number(c.breadboardPinId.match(/^(\d+)/)?.[1]));
    expect(Math.abs(btnCols[1] - btnCols[0])).toBe(3);
  });

  it('snaps 90-degree rotated components vertically across the center DIP trench', () => {
    const button: PlacedComponent = {
      id: 'btn1',
      type: 'button',
      label: 'Btn',
      position: [0, 0, 0],
      rotationY: Math.PI / 2,
    };
    const snap = snapComponentToBreadboards(button, [0.06, 0.02], [bb]);
    expect(snap.snapped).toBe(true);
    expect(snap.contacts).toHaveLength(2);
    const [pA, pB] = snap.contacts;
    // Same column, opposite halves (a-e vs f-j)
    const colA = pA.breadboardPinId.match(/^(\d+)([a-j])$/);
    const colB = pB.breadboardPinId.match(/^(\d+)([a-j])$/);
    expect(colA).not.toBeNull();
    expect(colB).not.toBeNull();
    expect(colA![1]).toBe(colB![1]);
    expect(colA![2] <= 'e').not.toBe(colB![2] <= 'e');
  });

  it('supports rotated breadboards and clamps pins inside 30 columns', () => {
    const rotBb: PlacedComponent = { ...bb, rotationY: Math.PI / 2 };
    const resistor: PlacedComponent = {
      id: 'r1',
      type: 'resistor',
      label: 'R1',
      position: [0, 0, 0],
      rotationY: Math.PI / 2,
    };
    const snap = snapComponentToBreadboards(resistor, [0.06, 0.09], [rotBb]);
    expect(snap.snapped).toBe(true);
    expect(snap.contacts).toHaveLength(2);
  });

  it('returns snapped=false and y=0 when dragged off the breadboard', () => {
    const led: PlacedComponent = {
      id: 'led1',
      type: 'led',
      label: 'LED',
      position: [0.06, BREADBOARD_SURFACE_Y, 0.02],
      rotationY: 0,
    };
    const snap = snapComponentToBreadboards(led, [-0.15, -0.10], [bb]);
    expect(snap.snapped).toBe(false);
    expect(snap.position).toEqual([-0.15, 0, -0.10]);
    expect(snap.contacts).toEqual([]);
  });

  it('detects electrical contacts at BREADBOARD_SURFACE_Y and ignores floating legacy components', () => {
    const res: PlacedComponent = {
      id: 'r1',
      type: 'resistor',
      label: 'R1',
      position: [0, 0, 0],
      rotationY: 0,
    };
    const snapped = snapComponentToBreadboards(res, [0.02, 0.011], [bb]);
    const seatedRes: PlacedComponent = { ...res, position: snapped.position };
    const legacyFloating: PlacedComponent = {
      id: 'r_legacy',
      type: 'resistor',
      label: 'Legacy',
      position: [snapped.position[0], 0.014, snapped.position[2]],
      rotationY: 0,
    };

    const contacts = findBreadboardPinContacts([bb, seatedRes, legacyFloating]);
    expect(contacts.filter((c) => c.componentId === 'r1')).toHaveLength(2);
    expect(contacts.filter((c) => c.componentId === 'r_legacy')).toHaveLength(0);

    // Check pin world position actually sits near the resolved hole
    const p1World = getPinWorldPos(seatedRes, 'P1');
    const hole = snapped.contacts.find((c) => c.pinId === 'P1')!.breadboardPinId;
    const holeWorld = getPinWorldPos(bb, hole);
    expect(Math.hypot(p1World[0] - holeWorld[0], p1World[2] - holeWorld[2])).toBeLessThan(0.0022);
  });
});
