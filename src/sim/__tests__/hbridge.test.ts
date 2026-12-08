import { describe, expect, it } from 'vitest';
import { computeHBridgeDrive } from '../hbridge';

describe('computeHBridgeDrive', () => {
  it('drives forward and reverse with PWM scaling', () => {
    expect(computeHBridgeDrive(true, false, 0.5, false, true, 0.8)).toEqual({
      left: 0.5,
      right: -0.8,
    });
  });

  it('stops when IN1==IN2 or IN3==IN4 (brake/coast)', () => {
    expect(computeHBridgeDrive(true, true, 1, false, false, 1)).toEqual({
      left: 0,
      right: 0,
    });
  });

  it('clamps duty cycle to [0, 1]', () => {
    expect(computeHBridgeDrive(true, false, 1.5, false, true, -0.2)).toEqual({
      left: 1,
      right: -0,
    });
  });
});
