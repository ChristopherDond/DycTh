import { describe, expect, it } from 'vitest';
import { computeDcMotorDrive, computeHBridgeDrive } from '../hbridge';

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

describe('computeDcMotorDrive', () => {
  it('scales speed and stall torque with supply voltage and drops below threshold', () => {
    const off = computeDcMotorDrive(1.0, 1.0);
    expect(off.targetOmega).toBe(0);
    expect(off.dampingFactor).toBe(0);

    const v33 = computeDcMotorDrive(1.0, 3.3);
    const v50 = computeDcMotorDrive(1.0, 5.0);
    expect(v50.targetOmega).toBeCloseTo(10, 4);
    expect(v33.targetOmega).toBeLessThan(v50.targetOmega * 0.7);
    expect(v33.stallTorqueNm).toBeLessThan(v50.stallTorqueNm);
  });

  it('reduces acceleration gain under heavy payload and lowers speed on high rolling drag', () => {
    const light = computeDcMotorDrive(1.0, 5.0, 0.95, 1.0);
    const heavy = computeDcMotorDrive(1.0, 5.0, 2.0, 1.0);
    const grass = computeDcMotorDrive(1.0, 5.0, 0.95, 0.72);

    expect(heavy.dampingFactor).toBeLessThan(light.dampingFactor);
    expect(grass.targetOmega).toBeLessThan(light.targetOmega);
  });
});
