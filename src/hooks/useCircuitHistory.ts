import { useCallback, useReducer } from 'react';
import type { PlacedComponent, WireConnection } from '../catalog/components';
import type { Note3D } from '../projects/projectStore';

export const MAX_HISTORY = 50;
const EMPTY_NOTES: Note3D[] = [];

export interface CircuitSnapshot {
  components: PlacedComponent[];
  wires: WireConnection[];
  notes?: Note3D[];
}

export interface CircuitHistoryState {
  past: CircuitSnapshot[];
  present: CircuitSnapshot;
  future: CircuitSnapshot[];
  dragBase: CircuitSnapshot | null;
}

export function createHistoryState(initial: CircuitSnapshot): CircuitHistoryState {
  return {
    past: [],
    present: structuredClone(initial),
    future: [],
    dragBase: null,
  };
}

export function commitSnapshot(
  state: CircuitHistoryState,
  next: CircuitSnapshot,
): CircuitHistoryState {
  return {
    past: [...state.past, structuredClone(state.present)].slice(-MAX_HISTORY),
    present: structuredClone(next),
    future: [],
    dragBase: null,
  };
}

export function replacePresent(
  state: CircuitHistoryState,
  next: CircuitSnapshot,
): CircuitHistoryState {
  return {
    ...state,
    present: next,
  };
}

export function beginDragBatch(state: CircuitHistoryState): CircuitHistoryState {
  if (state.dragBase) return state;
  return {
    ...state,
    dragBase: structuredClone(state.present),
  };
}

export function endDragBatch(
  state: CircuitHistoryState,
  moved: boolean,
): CircuitHistoryState {
  if (!state.dragBase) return state;
  if (!moved) {
    return { ...state, dragBase: null };
  }
  return {
    past: [...state.past, state.dragBase].slice(-MAX_HISTORY),
    present: structuredClone(state.present),
    future: [],
    dragBase: null,
  };
}

export function undoHistory(state: CircuitHistoryState): CircuitHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: structuredClone(previous),
    future: [structuredClone(state.present), ...state.future].slice(0, MAX_HISTORY),
    dragBase: null,
  };
}

export function redoHistory(state: CircuitHistoryState): CircuitHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, structuredClone(state.present)].slice(-MAX_HISTORY),
    present: structuredClone(next),
    future: state.future.slice(1),
    dragBase: null,
  };
}

type SnapshotUpdater = CircuitSnapshot | ((prev: CircuitSnapshot) => CircuitSnapshot);

type HistoryAction =
  | { type: 'commit'; updater: SnapshotUpdater }
  | { type: 'replace'; updater: SnapshotUpdater }
  | { type: 'beginDrag' }
  | { type: 'endDrag'; moved: boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; initial: CircuitSnapshot };

function resolveUpdater(prev: CircuitSnapshot, updater: SnapshotUpdater): CircuitSnapshot {
  return typeof updater === 'function' ? updater(prev) : updater;
}

function historyReducer(state: CircuitHistoryState, action: HistoryAction): CircuitHistoryState {
  switch (action.type) {
    case 'commit': {
      const next = resolveUpdater(state.present, action.updater);
      if (next === state.present) return state;
      return commitSnapshot(state, next);
    }
    case 'replace': {
      const next = resolveUpdater(state.present, action.updater);
      if (next === state.present) return state;
      return replacePresent(state, next);
    }
    case 'beginDrag':
      return beginDragBatch(state);
    case 'endDrag':
      return endDragBatch(state, action.moved);
    case 'undo':
      return undoHistory(state);
    case 'redo':
      return redoHistory(state);
    case 'reset':
      return createHistoryState(action.initial);
  }
}

export function useCircuitHistory(initial: CircuitSnapshot) {
  const [state, dispatch] = useReducer(historyReducer, initial, createHistoryState);

  const commit = useCallback((updater: SnapshotUpdater) => {
    dispatch({ type: 'commit', updater });
  }, []);

  const replace = useCallback((updater: SnapshotUpdater) => {
    dispatch({ type: 'replace', updater });
  }, []);

  const beginDrag = useCallback(() => {
    dispatch({ type: 'beginDrag' });
  }, []);

  const endDrag = useCallback((moved: boolean) => {
    dispatch({ type: 'endDrag', moved });
  }, []);

  const undo = useCallback(() => {
    dispatch({ type: 'undo' });
  }, []);

  const redo = useCallback(() => {
    dispatch({ type: 'redo' });
  }, []);

  const reset = useCallback((snapshot: CircuitSnapshot) => {
    dispatch({ type: 'reset', initial: snapshot });
  }, []);

  return {
    components: state.present.components,
    wires: state.present.wires,
    notes: state.present.notes ?? EMPTY_NOTES,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    commit,
    replace,
    beginDrag,
    endDrag,
    undo,
    redo,
    reset,
  };
}
