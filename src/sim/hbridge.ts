export interface MotorCommand {
  left: number;  // Normalized [-1, 1]
  right: number; // Normalized [-1, 1]
}

export interface MotorLoadSample {
  left: number;  // Mechanical slip/stall factor [0 = free at target, 1 = stalled]
  right: number;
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
export const DEFAULT_MOTOR_GEAR_RATIO = 48;
export const DC_MOTOR_NO_LOAD_CURRENT_A = 0.14;
export const DC_MOTOR_STALL_CURRENT_A = 0.85;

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
 * terrain rolling resistance, and gearbox reduction ratio (normalized at 48:1)
 * for Rapier MotorModel.AccelerationBased.
 */
export function computeDcMotorDrive(
  cmd: number,
  supplyVoltage: number,
  totalMassKg = BASE_ROBOT_MASS_KG,
  rollingDragFactor = 1.0,
  gearRatio = DEFAULT_MOTOR_GEAR_RATIO,
): DcMotorDriveResult {
  if (supplyVoltage < 1.5 || Math.abs(cmd) < 1e-4) {
    return { targetOmega: 0, dampingFactor: 0, stallTorqueNm: 0 };
  }
  const vScale = Math.min(1.8, Math.max(0, (supplyVoltage - MOTOR_V_DROP) / (MOTOR_V_NOM - MOTOR_V_DROP)));
  const massScale = BASE_ROBOT_MASS_KG / Math.max(BASE_ROBOT_MASS_KG, totalMassKg);
  const dragScale = Math.max(0.4, rollingDragFactor);
  const safeRatio = Math.max(10, Math.min(200, Number.isFinite(gearRatio) ? gearRatio : DEFAULT_MOTOR_GEAR_RATIO));
  const ratioScale = safeRatio / DEFAULT_MOTOR_GEAR_RATIO;
  return {
    targetOmega: (cmd * BASE_MAX_OMEGA * vScale * dragScale) / ratioScale,
    dampingFactor: BASE_MOTOR_DAMPING * Math.min(1.5, vScale) * massScale * Math.min(2.5, Math.sqrt(ratioScale)),
    stallTorqueNm: NOMINAL_STALL_TORQUE_NM * vScale * Math.abs(cmd) * ratioScale,
  };
}

/**
 * Estimates normalized electromechanical load/stall factor [0..1] from commanded
 * target wheel angular velocity vs measured Rapier wheel angular velocity.
 */
export function computeMotorLoadFactor(targetOmega: number, actualOmega: number): number {
  if (!Number.isFinite(targetOmega) || !Number.isFinite(actualOmega) || Math.abs(targetOmega) < 0.2) {
    return 0;
  }
  const alignedOmega = actualOmega * Math.sign(targetOmega);
  return clamp01(1 - alignedOmega / Math.abs(targetOmega));
}

/**
 * Computes DC motor current draw (A) interpolating between no-load current and
 * stall current proportional to PWM duty, effective voltage, and mechanical load.
 */
export function computeDcMotorCurrentA(
  cmd: number,
  supplyVoltage: number,
  loadFactor = 0,
): number {
  if (!Number.isFinite(supplyVoltage) || supplyVoltage < 1.5 || Math.abs(cmd) < 1e-4) {
    return 0;
  }
  const vScale = Math.min(2.0, Math.max(0, (supplyVoltage - MOTOR_V_DROP) / (MOTOR_V_NOM - MOTOR_V_DROP)));
  const duty = clamp01(Math.abs(cmd));
  const slip = clamp01(loadFactor);
  return duty * vScale * (DC_MOTOR_NO_LOAD_CURRENT_A + slip * (DC_MOTOR_STALL_CURRENT_A - DC_MOTOR_NO_LOAD_CURRENT_A));
}

export interface BatterySagResult {
  effectiveVoltage: number;
  sagV: number;
  brownout: boolean;
}

/**
 * Models battery terminal voltage sag under heavy current load (e.g. motor stall peaks):
 * V_eff = max(0, V_nom - I_load * R_int). Triggers brownout when V_eff drops below thresholdV.
 */
export function computeBatteryLoadedVoltage(
  nominalVoltage: number,
  loadMa: number,
  internalResistanceOhm = 0.65,
  brownoutThresholdV = nominalVoltage >= 6.5 ? 5.6 : 4.2,
): BatterySagResult {
  const safeNom = Math.max(0, Number.isFinite(nominalVoltage) ? nominalVoltage : 0);
  const safeMa = Math.max(0, Number.isFinite(loadMa) ? loadMa : 0);
  const safeR = Math.max(0, Number.isFinite(internalResistanceOhm) ? internalResistanceOhm : 0);
  const sagV = (safeMa / 1000) * safeR;
  const effectiveVoltage = Math.max(0, safeNom - sagV);
  return {
    effectiveVoltage,
    sagV,
    brownout: safeNom > 0 && effectiveVoltage < brownoutThresholdV,
  };
}
