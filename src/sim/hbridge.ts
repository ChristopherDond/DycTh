export interface MotorCommand {
  left: number;  // Normalized [-1, 1]
  right: number; // Normalized [-1, 1]
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Behavioral L298N H-bridge model: converts digital direction pins + PWM duty cycle
 * into signed normalized motor drive for left and right wheels.
 */
export function computeHBridgeDrive(
  in1: boolean,
  in2: boolean,
  enaDuty: number,
  in3: boolean,
  in4: boolean,
  enbDuty: number,
): MotorCommand {
  const dir = (a: boolean, b: boolean) => (a === b ? 0 : a ? 1 : -1);
  return {
    left: dir(in1, in2) * clamp01(enaDuty),
    right: dir(in3, in4) * clamp01(enbDuty),
  };
}
