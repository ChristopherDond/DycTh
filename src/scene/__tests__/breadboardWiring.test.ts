import { describe, expect, it } from 'vitest';
import {
  beginPinPress,
  endPinPress,
  getConnectedBreadboardPinIds,
  getConnectedBreadboardPinIndices,
  movePinPress,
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

describe('pin press / drag-to-wire gesture state machine', () => {
  const unoD13 = { componentId: 'uno_1', pinId: 'D13' };
  const bb5a = { componentId: 'bb_1', pinId: '5a' };

  it('supports click-to-click even with tiny sub-threshold jitter', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 102, 102, false);
    expect(move.startWireFrom).toBeNull();
    expect(move.nextState.moved).toBe(false);

    const up = endPinPress(move.nextState, unoD13, false);
    expect(up).toEqual({ action: 'click', target: unoD13, suppressNextClick: true });
  });

  it('starts a live wire on drag past threshold and connects on release over a breadboard hole', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 110, 100, false);
    expect(move.nextState.moved).toBe(true);
    expect(move.nextState.startedWireDuringDrag).toBe(true);
    expect(move.startWireFrom).toEqual(unoD13);

    const up = endPinPress(move.nextState, bb5a, true);
    expect(up).toEqual({ action: 'connect', target: bb5a, suppressNextClick: true });
  });

  it('cancels when dragged wire is released back on the origin pin', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 120, 110, false);
    const up = endPinPress(move.nextState, unoD13, true);
    expect(up).toEqual({ action: 'cancel', target: unoD13, suppressNextClick: true });
  });

  it('keeps existing pending wire when user drags slightly while targeting destination hole', () => {
    const down = beginPinPress(bb5a, 200, 200);
    const move = movePinPress(down, 208, 204, true);
    expect(move.startWireFrom).toBeNull();
    expect(move.nextState.startedWireDuringDrag).toBe(false);

    const up = endPinPress(move.nextState, { componentId: 'bb_1', pinId: '5b' }, true);
    expect(up).toEqual({
      action: 'connect',
      target: { componentId: 'bb_1', pinId: '5b' },
      suppressNextClick: true,
    });
  });

  it('leaves wire start intact without connecting when drag releases on empty space', () => {
    const down = beginPinPress(unoD13, 100, 100);
    const move = movePinPress(down, 140, 100, false);
    const up = endPinPress(move.nextState, null, true);
    expect(up).toEqual({ action: 'none', suppressNextClick: true });
  });
});
