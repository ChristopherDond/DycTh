import { describe, expect, it } from 'vitest';
import { cn } from '../cn';
import { getNextTabIndex } from '../Tabs';

describe('UI primitives helpers', () => {
  it('joins truthy class names and skips falsy values', () => {
    expect(cn('a', false, null, undefined, 'b', 'c')).toBe('a b c');
  });

  it('computes wrapping tab indices for ArrowLeft, ArrowRight, Home, and End', () => {
    expect(getNextTabIndex(0, 'ArrowRight', 4)).toBe(1);
    expect(getNextTabIndex(3, 'ArrowRight', 4)).toBe(0);
    expect(getNextTabIndex(0, 'ArrowLeft', 4)).toBe(3);
    expect(getNextTabIndex(2, 'Home', 4)).toBe(0);
    expect(getNextTabIndex(1, 'End', 4)).toBe(3);
    expect(getNextTabIndex(1, 'Enter', 4)).toBeNull();
  });
});
