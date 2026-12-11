import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  beginPinPress,
  computePreviewWireArch,
  endPinPress,
  getConnectedBreadboardPinIds,
  getConnectedBreadboardPinIndices,
  movePinPress,
  projectPointerToWirePlane,
  resolveMeshRaycast,
  WIRE_PREVIEW_MAX_ARCH,
  WIRE_PREVIEW_PLANE_Y,
  type PinTarget,
} from '../breadboardWireHelper';
import { COMPONENT_CATALOG } from '../../catalog/components';

describe('getConnectedBreadboardPinIds', () => {
  it('returns the other 4 holes in the same terminal strip half and excludes the opposite half', () => {
    const topStrip = getConnectedBreadboardPinIds('5a');
    expect(topStrip).toEqual(['5b', '5c', '5d', '5e']);
    expect(topStrip).not.toContain('5a');
    expect(topStrip).not.toContain('5f');

    const botStrip = getConnectedBreadboardPinIds('5h');
    expect(botStrip).toEqual(['5f', '5g', '5i', '5j']);
  });

  it('returns the other 29 holes in the same power rail', () => {
    const rail = getConnectedBreadboardPinIds('tp_1');
    expect(rail).toHaveLength(29);
    expect(rail).toContain('tp_30');
    expect(rail).not.toContain('tp_1');
    expect(rail).not.toContain('tn_1');
  });

  it('matches catalog indices for O(1) instanced highlighting', () => {
    const indices = getConnectedBreadboardPinIndices('12c');
    const resolvedIds = indices.map((idx) => COMPONENT_CATALOG.breadboard.pins[idx].id);
    expect(resolvedIds).toEqual(['12a', '12b', '12d', '12e']);
  });
});

describe('projectPointerToWirePlane & computePreviewWireArch', () => {
  it('keeps preview wire endpoint on the low y=0.01m workbench plane even near the top horizon in perspective view', () => {
    const cam = new THREE.PerspectiveCamera(48, 1280 / 720, 0.01, 40);
    cam.position.set(0, 0.34, 0.24);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    const rect = { left: 0, top: 0, width: 1280, height: 720 };
    const center = projectPointerToWirePlane(640, 360, rect, cam);
    const highOnScreen = projectPointerToWirePlane(640, 40, rect, cam);

    expect(center).not.toBeNull();
    expect(center![1]).toBe(WIRE_PREVIEW_PLANE_Y);
    expect(highOnScreen).not.toBeNull();
    expect(highOnScreen![1]).toBe(WIRE_PREVIEW_PLANE_Y);
    expect(Math.abs(highOnScreen![0])).toBeLessThanOrEqual(0.34);
    expect(Math.abs(highOnScreen![2])).toBeLessThanOrEqual(0.26);

    expect(computePreviewWireArch(0.5)).toBe(WIRE_PREVIEW_MAX_ARCH);
    expect(computePreviewWireArch(0.02)).toBe(0.01);
  });

  it('restores THREE.Mesh.prototype.raycast when toggling wire interactivity off and back on', () => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 8),
      new THREE.MeshBasicMaterial(),
    );
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));

    // Disable raycasting while wiring (pendingWireStart active)
    mesh.raycast = resolveMeshRaycast(false);
    expect(raycaster.intersectObject(mesh)).toHaveLength(0);

    // Re-enable raycasting after wire connects (must never set mesh.raycast = undefined)
    mesh.raycast = resolveMeshRaycast(true);
    expect(() => raycaster.intersectObject(mesh)).not.toThrow();
    expect(raycaster.intersectObject(mesh).length).toBeGreaterThan(0);
  });
});

describe('pin press / drag-to-wire gesture state machine', () => {
  const unoD13 = { componentId: 'uno_1', pinId: 'D13' };
  const unoD12 = { componentId: 'uno_1', pinId: 'D12' };
  const bb5a = { componentId: 'bb_1', pinId: '5a' };
  const bb6a = { componentId: 'bb_1', pinId: '6a' };

  it('supports click-to-click even with tiny sub-threshold jitter', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 102, 102, false);
    expect(move.startWireFrom).toBeNull();
    expect(move.nextState.moved).toBe(false);

    const up = endPinPress(move.nextState, unoD13, false);
    expect(up).toEqual({ action: 'click', target: unoD13 });
  });

  it('starts a live wire on drag past threshold and connects on release over a breadboard hole', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 110, 100, false);
    expect(move.nextState.moved).toBe(true);
    expect(move.nextState.startedWireDuringDrag).toBe(true);
    expect(move.startWireFrom).toEqual(unoD13);

    const up = endPinPress(move.nextState, bb5a, true);
    expect(up).toEqual({ action: 'connect', target: bb5a });
  });

  it('cancels when dragged wire is released back on the origin pin', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 120, 110, false);
    const up = endPinPress(move.nextState, unoD13, true);
    expect(up).toEqual({ action: 'cancel', target: unoD13 });
  });

  it('connects multiple wires consecutively back-to-back without state lockup', () => {
    let pending: PinTarget | null = null;
    const wires: Array<[PinTarget, PinTarget]> = [];
    const applyPinClick = (t: PinTarget) => {
      if (!pending) {
        pending = t;
      } else if (pending.componentId === t.componentId && pending.pinId === t.pinId) {
        pending = null;
      } else {
        wires.push([pending, t]);
        pending = null;
      }
    };

    // Wire 1 via click-to-click (unoD13 -> bb5a)
    const w1Start = endPinPress(beginPinPress(unoD13, 50, 50), unoD13, Boolean(pending));
    if (w1Start.target) applyPinClick(w1Start.target);
    expect(pending).toEqual(unoD13);

    const w1End = endPinPress(beginPinPress(bb5a, 120, 80), bb5a, Boolean(pending));
    if (w1End.target) applyPinClick(w1End.target);
    expect(pending).toBeNull();
    expect(wires).toHaveLength(1);

    // Wire 2 immediately after via click-to-click (unoD12 -> bb6a)
    const w2Start = endPinPress(beginPinPress(unoD12, 60, 50), unoD12, Boolean(pending));
    if (w2Start.target) applyPinClick(w2Start.target);
    expect(pending).toEqual(unoD12);

    // Release on target hole even if pointerdown grazed adjacent surface (state === null)
    const w2End = endPinPress(null, bb6a, Boolean(pending));
    if (w2End.target) applyPinClick(w2End.target);
    expect(pending).toBeNull();
    expect(wires).toHaveLength(2);

    // Wire 3 immediately after via drag-to-wire (bb5a -> bb6a)
    const dragDown = beginPinPress(bb5a, 120, 80);
    const dragMove = movePinPress(dragDown, 145, 80, Boolean(pending));
    if (dragMove.startWireFrom) applyPinClick(dragMove.startWireFrom);
    expect(pending).toEqual(bb5a);
    const dragUp = endPinPress(dragMove.nextState, bb6a, Boolean(pending));
    if (dragUp.target) applyPinClick(dragUp.target);
    expect(pending).toBeNull();
    expect(wires).toHaveLength(3);
  });

  it('leaves wire start intact without connecting when drag releases on empty space', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 140, 100, false);
    const up = endPinPress(move.nextState, null, true);
    expect(up).toEqual({ action: 'none' });
  });
});
