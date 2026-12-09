import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import {
  beginDragBatch,
  commitSnapshot,
  createHistoryState,
  endDragBatch,
  MAX_HISTORY,
  redoHistory,
  replacePresent,
  undoHistory,
} from '../useCircuitHistory';

const makeComp = (id: string, x = 0): PlacedComponent => ({
  id,
  type: 'led',
  label: `LED ${id}`,
  position: [x, 0, 0],
  rotationY: 0,
});

const makeWire = (id: string): WireConnection => ({
  id,
  fromComponentId: 'a',
  fromPinId: 'A',
  toComponentId: 'b',
  toPinId: 'K',
  color: '#ef4444',
});

describe('useCircuitHistory state machine', () => {
  it('commits snapshots, undoes, redoes, and clears redo stack on new commit', () => {
    let state = createHistoryState({ components: [], wires: [] });
    expect(state.past).toHaveLength(0);
    expect(state.future).toHaveLength(0);

    state = commitSnapshot(state, { components: [makeComp('c1')], wires: [] });
    state = commitSnapshot(state, { components: [makeComp('c1'), makeComp('c2')], wires: [makeWire('w1')] });
    expect(state.past).toHaveLength(2);
    expect(state.present.components).toHaveLength(2);

    state = undoHistory(state);
    expect(state.present.components.map((c) => c.id)).toEqual(['c1']);
    expect(state.present.wires).toHaveLength(0);
    expect(state.future).toHaveLength(1);

    state = redoHistory(state);
    expect(state.present.components.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(state.present.wires).toHaveLength(1);

    // Undo once then commit a branch -> future must be cleared
    state = undoHistory(state);
    state = commitSnapshot(state, { components: [makeComp('c1'), makeComp('c3')], wires: [] });
    expect(state.future).toHaveLength(0);
    expect(state.present.components.map((c) => c.id)).toEqual(['c1', 'c3']);
  });

  it('batches continuous drag moves into a single undo entry and skips no-op clicks', () => {
    let state = createHistoryState({ components: [makeComp('bb', 0)], wires: [] });

    // Simulate click without drag (moved = false)
    state = beginDragBatch(state);
    state = endDragBatch(state, false);
    expect(state.past).toHaveLength(0);
    expect(state.dragBase).toBeNull();

    // Simulate multi-frame drag (moved = true)
    state = beginDragBatch(state);
    state = replacePresent(state, { components: [makeComp('bb', 0.02)], wires: [] });
    state = replacePresent(state, { components: [makeComp('bb', 0.05)], wires: [] });
    state = replacePresent(state, { components: [makeComp('bb', 0.09)], wires: [] });
    expect(state.past).toHaveLength(0); // not pushed mid-drag

    state = endDragBatch(state, true);
    expect(state.past).toHaveLength(1);
    expect(state.present.components[0].position[0]).toBe(0.09);

    state = undoHistory(state);
    expect(state.present.components[0].position[0]).toBe(0);
  });

  it('caps history stack at MAX_HISTORY (50) snapshots', () => {
    let state = createHistoryState({ components: [], wires: [] });
    for (let i = 1; i <= MAX_HISTORY + 15; i++) {
      state = commitSnapshot(state, { components: [makeComp(`c${i}`)], wires: [] });
    }
    expect(state.past).toHaveLength(MAX_HISTORY);
    expect(state.present.components[0].id).toBe(`c${MAX_HISTORY + 15}`);
  });

  it('isolates snapshots from external mutation and handles empty undo/redo safely', () => {
    const comp = makeComp('c1', 0.01);
    let state = createHistoryState({ components: [comp], wires: [] });
    comp.position[0] = 0.99;
    expect(state.present.components[0].position[0]).toBe(0.01);

    const sameUndo = undoHistory(state);
    expect(sameUndo).toBe(state);
    const sameRedo = redoHistory(state);
    expect(sameRedo).toBe(state);
  });
});
