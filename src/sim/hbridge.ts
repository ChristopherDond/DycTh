export interface MotorCommand {
  left: number;  // Normalized [-1, 1]
  right: number; // Normalized [-1, 1]
}

export interface DcMotorDriveResult {
  targetOmega: number;   // No-load target angular velocity (rad/s)
  dampingFactor: number; // AccelerationBased gain proportional to V / totalMass
  stallTorqueNm: number; // Estimated stall torque (N·m)
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const MOTOR_V_DROP = 1.0;
const MOTOR_V_NOM = 5.0;
const BASE_ROBOT_MASS_KG = 0.95;
const BASE_MAX_OMEGA = 10;
const BASE_MOTOR_DAMPING = 90;
const NOMINAL_STALL_TORQUE_NM = 0.12;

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

/**
 * DC motor torque-speed curve dependent on supply voltage, chassis+payload mass,
 * and terrain rolling resistance for Rapier MotorModel.AccelerationBased.
 */
export function computeDcMotorDrive(
  cmd: number,
  supplyVoltage: number,
  totalMassKg = BASE_ROBOT_MASS_KG,
  rollingDragFactor = 1.0,
): DcMotorDriveResult {
  if (supplyVoltage < 1.5 || Math.abs(cmd) < 1e-4) {
    return { targetOmega: 0, dampingFactor: 0, stallTorqueNm: 0 };
  }
  const vScale = Math.min(1.8, Math.max(0, (supplyVoltage - MOTOR_V_DROP) / (MOTOR_V_NOM - MOTOR_V_DROP)));
  const massScale = BASE_ROBOT_MASS_KG / Math.max(BASE_ROBOT_MASS_KG, totalMassKg);
  const dragScale = Math.max(0.4, rollingDragFactor);
  return {
    targetOmega: cmd * BASE_MAX_OMEGA * vScale * dragScale,
    dampingFactor: BASE_MOTOR_DAMPING * Math.min(1.5, vScale) * massScale,
    stallTorqueNm: NOMINAL_STALL_TORQUE_NM * vScale * Math.abs(cmd),
  };
}
