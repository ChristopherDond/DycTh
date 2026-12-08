import { describe, expect, it } from 'vitest';
import { distanceToEchoCycles } from '../ultrasonic';

describe('distanceToEchoCycles', () => {
  it('converts 0.34m at 16 MHz to ~32000 cycles (2ms)', () => {
    expect(distanceToEchoCycles(0.34, 16_000_000)).toBe(32000);
  });

  it('clamps distances below 2cm', () => {
    expect(distanceToEchoCycles(0.001, 16_000_000)).toBe(distanceToEchoCycles(0.02, 16_000_000));
  });

  it('returns 25ms timeout cycles when null or out of range', () => {
    expect(distanceToEchoCycles(null, 16_000_000)).toBe(400_000);
    expect(distanceToEchoCycles(5.5, 16_000_000)).toBe(400_000);
  });
});
