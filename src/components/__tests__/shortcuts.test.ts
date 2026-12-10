import { describe, expect, it } from 'vitest';
import { getNextPartIndex } from '../control-panel/InspectorTab';
import { SHORTCUT_ITEMS } from '../ShortcutsDialog';

describe('Shortcuts & Inspector keyboard navigation', () => {
  it('documents the global shortcuts including help (?) and undo/redo', () => {
    const keys = SHORTCUT_ITEMS.map((item) => item.keys);
    expect(keys).toContain('?');
    expect(keys).toContain('R');
    expect(keys).toContain('Ctrl + D');
    expect(keys).toContain('Ctrl + Z');
  });

  it('cycles workbench parts selection with ArrowDown, ArrowUp, Home, and End', () => {
    expect(getNextPartIndex(0, 'ArrowDown', 3)).toBe(1);
    expect(getNextPartIndex(2, 'ArrowDown', 3)).toBe(0);
    expect(getNextPartIndex(0, 'ArrowUp', 3)).toBe(2);
    expect(getNextPartIndex(1, 'Home', 3)).toBe(0);
    expect(getNextPartIndex(0, 'End', 3)).toBe(2);
    expect(getNextPartIndex(0, 'ArrowDown', 0)).toBeNull();
  });
});
