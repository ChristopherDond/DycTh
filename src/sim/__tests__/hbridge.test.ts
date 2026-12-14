import { describe, expect, it } from 'vitest';
import {
  computeDcMotorCurrentA,
  computeDcMotorDrive,
  computeHBridgeDrive,
  computeMotorLoadFactor,
  DC_MOTOR_NO_LOAD_CURRENT_A,
  DC_MOTOR_STALL_CURRENT_A,
} from '../hbridge';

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

describe('computeMotorLoadFactor & computeDcMotorCurrentA (F3 stall feedback)', () => {
  it('computes 0 load when spinning freely at target speed and 1 when stalled or reversed', () => {
    expect(computeMotorLoadFactor(0, 0)).toBe(0);
    expect(computeMotorLoadFactor(10, 10)).toBeCloseTo(0, 6);
    expect(computeMotorLoadFactor(10, 5)).toBeCloseTo(0.5, 6);
    expect(computeMotorLoadFactor(10, 0)).toBeCloseTo(1, 6);
    expect(computeMotorLoadFactor(-10, 2)).toBeCloseTo(1, 6);
    expect(computeMotorLoadFactor(-10, -10)).toBeCloseTo(0, 6);
  });

  it('interpolates DC motor current between no-load and stall current with duty and voltage', () => {
    expect(computeDcMotorCurrentA(0, 5.0, 1)).toBe(0);
    expect(computeDcMotorCurrentA(1, 1.0, 1)).toBe(0);
    expect(computeDcMotorCurrentA(1, 5.0, 0)).toBeCloseTo(DC_MOTOR_NO_LOAD_CURRENT_A, 6);
    expect(computeDcMotorCurrentA(1, 5.0, 1)).toBeCloseTo(DC_MOTOR_STALL_CURRENT_A, 6);
    expect(computeDcMotorCurrentA(0.5, 5.0, 1)).toBeCloseTo(DC_MOTOR_STALL_CURRENT_A * 0.5, 6);
  });
});
