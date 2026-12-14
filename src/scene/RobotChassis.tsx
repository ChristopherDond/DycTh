import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PlacedComponent } from '../catalog/components';
import type { SolvedCircuit } from '../sim/circuitSolver';
import {
  computeDcMotorDrive,
  computeMotorLoadFactor,
  DEFAULT_MOTOR_GEAR_RATIO,
  type MotorLoadSample,
} from '../sim/hbridge';
import type { SimBridge, SimTelemetry } from '../sim/simBridge';
import type { DockContactSample, ImuMotionSample, WheelEncoderSample } from '../sim/simWorker';
import { sampleQuadratureEncoder } from '../sim/stepper';
import {
  type ArenaMode,
  type ArenaRealismConfig,
  type CustomLineTrackSpec,
  getTerrainZoneAt,
  type TerrainZone,
} from './arenaConfig';
import {
  applyHcsr04Realism,
  computeWheelMotorGains,
  createSeededRng,
  getChassisWheelFriction,
  resolveArenaRealism,
} from './arenaRealism';
import {
  applyInterpolatedPose,
  type BodyPose,
  captureBodyPose,
  stepSlewAngleDeg,
} from './actuatorMotion';
import {
  type DockingContactState,
  type DockingPhysicsRig,
  isPointInDockSmoothZone,
  isWorldAlive,
  sampleDockingContacts,
} from './PhysicsWorld';
import { sampleTrackReflectance } from './lineTrack';
import { clampJointAngleDeg } from './robotAssembly';
import { CHASSIS_MOUNT_POINTS, computeChassisMountTransform, getDefaultIrOffsetsMm } from './robotMounts';
import {
  ArduinoMegaMesh,
  ArduinoNanoMesh,
  ArduinoUnoMesh,
  Esp32DevkitMesh,
  Esp32S3Mesh,
  RpiPicoMesh,
  RpiPicoWMesh,
  RpiSbcMesh,
} from './parts/McuMeshes';
import { Mpu6050Mesh, NeoPixelMesh, OledSsd1306Mesh } from './parts/ModulesE3Meshes';
import { Hcsr04Mesh, ServoMesh } from './parts/SensorActuatorMeshes';

export interface RobotHardwareBindings {
  robotBindings: SolvedCircuit['robotBindings'];
  hcsr04Bindings: SolvedCircuit['hcsr04Bindings'];
  irBindings: SolvedCircuit['irBindings'];
  servoBindings: SolvedCircuit['servoBindings'];
  i2cBindings?: SolvedCircuit['i2cBindings'];
  neopixelBindings?: SolvedCircuit['neopixelBindings'];
}

export function computeRadarRayLocal(angleDeg: number): [number, number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [Math.sin(rad), 0, Math.cos(rad)];
}

export function resolveMountedRobotHardware(
  components: PlacedComponent[],
  bindings: RobotHardwareBindings,
) {
  const compMap = new Map(components.map((c) => [c.id, c]));
  const mcu = bindings.robotBindings.mcuId ? compMap.get(bindings.robotBindings.mcuId) : undefined;
  const sonars = bindings.hcsr04Bindings.filter((b) => b.powered);
  const servos = bindings.servoBindings.filter((b) => b.powered);
  const irs = bindings.irBindings
    .filter((b) => b.powered)
    .slice()
    .sort((a, b) => (compMap.get(a.sensorId)?.position[0] ?? 0) - (compMap.get(b.sensorId)?.position[0] ?? 0));
  const i2cActive = (bindings.i2cBindings ?? []).filter((b) => b.powered);
  const oleds = i2cActive.filter((b) => b.deviceType === 'oled_ssd1306');
  const imus = i2cActive.filter((b) => b.deviceType === 'mpu6050');
  const neopixels = (bindings.neopixelBindings ?? []).filter((b) => b.powered);
  const bumpers = components.filter((c) => c.type === 'button' && Boolean(c.props?.mountSlot));
  return {
    mcu,
    sonars,
    servos,
    irs,
    oleds,
    imus,
    neopixels,
    bumpers,
    compMap,
    radarMode: servos.length > 0 && sonars.length > 0,
  };
}

export interface ChassisBumperHandle {
  componentId: string;
  collider: RAPIER.Collider;
}

export function attachChassisBumpers(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  chassis: RAPIER.RigidBody,
  bumpers: PlacedComponent[],
): ChassisBumperHandle[] {
  const out: ChassisBumperHandle[] = [];
  for (const b of bumpers) {
    const slot = b.props?.mountSlot;
    if (!slot) continue;
    const tf = computeChassisMountTransform(slot, 'bumper', b.props?.mountOffsetMm ?? 0, 0);
    const col = world.createCollider(
      rapier.ColliderDesc.cuboid(...tf.bumperHalfExtents)
        .setTranslation(...tf.localPos)
        .setSensor(true),
      chassis,
    );
    out.push({ componentId: b.id, collider: col });
  }
  return out;
}

export function sampleChassisBumpers(
  world: RAPIER.World,
  bodies: ChassisPhysicsBodies,
  bumperHandles: ChassisBumperHandle[],
): Record<string, boolean> {
  const ownHandles = new Set<number>([bodies.chassisCollider.handle]);
  for (let i = 0; i < bodies.chassis.numColliders(); i++) {
    ownHandles.add(bodies.chassis.collider(i).handle);
  }
  for (const w of bodies.leftWheels) {
    for (let i = 0; i < w.numColliders(); i++) ownHandles.add(w.collider(i).handle);
  }
  for (const w of bodies.rightWheels) {
    for (let i = 0; i < w.numColliders(); i++) ownHandles.add(w.collider(i).handle);
  }
  const pressed: Record<string, boolean> = {};
  for (const b of bumperHandles) {
    let hit = false;
    world.intersectionPairsWith(b.collider, (other) => {
      if (!ownHandles.has(other.handle) && !other.isSensor()) {
        hit = true;
      }
    });
    pressed[b.componentId] = hit;
  }
  return pressed;
}

export type ChassisDriveMode = '2wd' | '4wd' | 'tracked';
export const DEFAULT_CHASSIS_MASS_KG = 0.6;
export const DEFAULT_WHEEL_RADIUS_M = 0.045;

export interface ChassisPhysicsBodies {
  chassis: RAPIER.RigidBody;
  chassisCollider: RAPIER.Collider;
  leftWheels: RAPIER.RigidBody[];
  rightWheels: RAPIER.RigidBody[];
  leftJoints: RAPIER.RevoluteImpulseJoint[];
  rightJoints: RAPIER.RevoluteImpulseJoint[];
  wheelRadiusM: number;
}

export function createChassisPhysics(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  opts: {
    drive?: ChassisDriveMode;
    chassisMassKg?: number;
    payloadMassKg?: number;
    wheelRadiusM?: number;
    startX?: number;
    startZ?: number;
    startYawRad?: number;
    realism?: ArenaRealismConfig;
  } = {},
): ChassisPhysicsBodies {
  const drive = opts.drive ?? '2wd';
  const baseMassKg = Math.max(0.1, Math.min(20, Number.isFinite(opts.chassisMassKg) ? opts.chassisMassKg! : DEFAULT_CHASSIS_MASS_KG));
  const payloadMassKg = Math.max(0, opts.payloadMassKg ?? 0);
  const wheelRadiusM = Math.max(0.015, Math.min(0.12, Number.isFinite(opts.wheelRadiusM) ? opts.wheelRadiusM! : DEFAULT_WHEEL_RADIUS_M));
  const startX = opts.startX ?? 0;
  const startZ = opts.startZ ?? 0;
  const startYaw = opts.startYawRad ?? 0;
  const wheelYOffset = -0.005;
  const startY = Math.max(0.03, wheelRadiusM + 0.007);
  const cosY = Math.cos(startYaw);
  const sinY = Math.sin(startYaw);
  const chassisQuat = { x: 0, y: Math.sin(startYaw / 2), z: 0, w: Math.cos(startYaw / 2) };

  const chassis = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(startX, startY, startZ)
      .setRotation(chassisQuat)
      .setLinearDamping(0.6)
      .setAngularDamping(1.2),
  );
  const chassisCollider = world.createCollider(
    rapier.ColliderDesc.cuboid(0.10, 0.025, 0.13)
      .setMass(baseMassKg + payloadMassKg)
      .setFriction(0.2)
      .setRestitution(0),
    chassis,
  );

  const casterRadius = Math.min(0.022, wheelRadiusM * 0.65);
  const casterY = wheelYOffset - (wheelRadiusM - casterRadius);
  if (drive === '2wd') {
    world.createCollider(
      rapier.ColliderDesc.ball(casterRadius)
        .setTranslation(0, casterY, -0.10)
        .setMass(0.05)
        .setFriction(0.01)
        .setRestitution(0),
      chassis,
    );
  }

  const wheelFriction = getChassisWheelFriction(drive, opts.realism);
  const wheelZPositions = drive === '2wd' ? [0.03] : [0.075, -0.075];

  const makeWheel = (xOffset: number, zOffset: number) => {
    const wx = startX + xOffset * cosY + zOffset * sinY;
    const wz = startZ - xOffset * sinY + zOffset * cosY;
    const wheel = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(wx, startY + wheelYOffset, wz)
        .setRotation(chassisQuat)
        .setAngularDamping(0.5),
    );
    world.createCollider(
      rapier.ColliderDesc.cylinder(0.014, wheelRadiusM)
        .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
        .setMass(0.15)
        .setFriction(wheelFriction)
        .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
        .setRestitution(0),
      wheel,
    );
    const joint = world.createImpulseJoint(
      rapier.JointData.revolute(
        { x: xOffset, y: wheelYOffset, z: zOffset },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
      ),
      chassis,
      wheel,
      true,
    ) as RAPIER.RevoluteImpulseJoint;
    joint.setContactsEnabled(false);
    joint.configureMotorModel(rapier.MotorModel.AccelerationBased);
    return { wheel, joint };
  };

  const leftWheels: RAPIER.RigidBody[] = [];
  const rightWheels: RAPIER.RigidBody[] = [];
  const leftJoints: RAPIER.RevoluteImpulseJoint[] = [];
  const rightJoints: RAPIER.RevoluteImpulseJoint[] = [];

  for (const zOff of wheelZPositions) {
    const l = makeWheel(-0.12, zOff);
    const r = makeWheel(0.12, zOff);
    leftWheels.push(l.wheel);
    leftJoints.push(l.joint);
    rightWheels.push(r.wheel);
    rightJoints.push(r.joint);
  }

  return { chassis, chassisCollider, leftWheels, rightWheels, leftJoints, rightJoints, wheelRadiusM };
}

interface RobotChassisProps {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  bridge: SimBridge;
  telemetry: SimTelemetry;
  components: PlacedComponent[];
  resetCounter: number;
  arenaMode: ArenaMode;
  arenaTerrains?: TerrainZone[];
  arenaRealism?: ArenaRealismConfig;
  customLineTrack?: CustomLineTrackSpec | null;
  dockRig?: DockingPhysicsRig | null;
  onDockStateChange?: (state: DockingContactState) => void;
  onChassisBodyReady?: (chassis: RAPIER.RigidBody | null) => void;
  armTouchRef?: React.MutableRefObject<Record<string, boolean>>;
}

const RAY_MAX_M = 4.0;

export function RobotChassis({
  rapier,
  world,
  bridge,
  telemetry,
  components,
  resetCounter,
  arenaMode,
  arenaTerrains,
  arenaRealism,
  customLineTrack = null,
  dockRig = null,
  onDockStateChange,
  onChassisBodyReady,
  armTouchRef,
}: RobotChassisProps) {
  const chassisMeshRef = useRef<THREE.Group>(null);
  const leftWheelMeshRefs = useRef<Array<THREE.Group | null>>([]);
  const rightWheelMeshRefs = useRef<Array<THREE.Group | null>>([]);
  const radarTurretRef = useRef<THREE.Group>(null);
  const irMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const bumperMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const bumperHandlesRef = useRef<ChassisBumperHandle[]>([]);
  const rayLineRef = useRef<THREE.Line>(null);
  const leftAngleRef = useRef(0);
  const rightAngleRef = useRef(0);
  const motorLoadRef = useRef<MotorLoadSample>({ left: 0, right: 0 });
  const radarAngleDegRef = useRef(90);
  const chassisPrevPoseRef = useRef<BodyPose | undefined>(undefined);
  const chassisCurrPoseRef = useRef<BodyPose | undefined>(undefined);
  const leftWheelPrevPosesRef = useRef<BodyPose[]>([]);
  const leftWheelCurrPosesRef = useRef<BodyPose[]>([]);
  const rightWheelPrevPosesRef = useRef<BodyPose[]>([]);
  const rightWheelCurrPosesRef = useRef<BodyPose[]>([]);
  const tmpQuatPrev = useRef(new THREE.Quaternion()).current;
  const tmpQuatCurr = useRef(new THREE.Quaternion()).current;

  const hw = useMemo(
    () => resolveMountedRobotHardware(components, telemetry),
    [components, telemetry],
  );
  const defaultIrOffsetsMm = useMemo(() => getDefaultIrOffsetsMm(hw.irs.length), [hw.irs.length]);
  const bumperKey = useMemo(
    () => hw.bumpers.map((b) => `${b.id}:${b.props?.mountSlot ?? ''}:${b.props?.mountOffsetMm ?? 0}`).join('|'),
    [hw.bumpers],
  );
  const activeServoId = hw.servos[0]?.servoId;
  const activeServoAngle = activeServoId ? (telemetry.servoAngles[activeServoId] ?? 90) : 90;
  const activeMcuDrive = hw.mcu ? telemetry.mcuOutputs[hw.mcu.id] : undefined;
  const chassisComp = useMemo(
    () => components.find((c) => c.type === 'robot_chassis'),
    [components],
  );
  const chassisMassKg = Math.max(0.1, chassisComp?.props?.chassisMassKg ?? DEFAULT_CHASSIS_MASS_KG);
  const payloadMassKg = Math.max(0, chassisComp?.props?.payloadMassKg ?? 0);
  const wheelRadiusM = Math.max(
    0.015,
    Math.min(0.12, (chassisComp?.props?.wheelRadiusMm ?? DEFAULT_WHEEL_RADIUS_M * 1000) / 1000),
  );
  const motorGearRatio = chassisComp?.props?.motorGearRatio ?? DEFAULT_MOTOR_GEAR_RATIO;
  const chassisDrive: ChassisDriveMode = chassisComp?.props?.chassisDrive ?? '2wd';
  const casterRadius = Math.min(0.022, wheelRadiusM * 0.65);
  const casterY = -0.005 - (wheelRadiusM - casterRadius);

  const bodiesRef = useRef<ChassisPhysicsBodies | null>(null);
  const resolvedRealism = useMemo(() => resolveArenaRealism(arenaRealism), [arenaRealism]);
  const motorGains = useMemo(() => computeWheelMotorGains(arenaRealism), [arenaRealism]);
  const rngRef = useRef<() => number>(createSeededRng(resolvedRealism.seed));
  const wheelSlipActive = resolvedRealism.enabled && resolvedRealism.wheelSlip;

  const rayGeom = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    return geom;
  }, []);

  const rayMat = useMemo(
    () => new THREE.LineBasicMaterial({ color: 0x22c55e }),
    [],
  );

  const rayLine = useMemo(() => new THREE.Line(rayGeom, rayMat), [rayGeom, rayMat]);

  // Spawn or respawn robot rigid bodies and revolute wheel joints
  useEffect(() => {
    const cleanup = () => {
      if (!bodiesRef.current) return;
      if (isWorldAlive(world)) {
        const { chassis, leftWheels, rightWheels, leftJoints, rightJoints } = bodiesRef.current;
        for (const j of leftJoints) world.removeImpulseJoint(j, true);
        for (const j of rightJoints) world.removeImpulseJoint(j, true);
        for (const w of leftWheels) world.removeRigidBody(w);
        for (const w of rightWheels) world.removeRigidBody(w);
        world.removeRigidBody(chassis);
      }
      bodiesRef.current = null;
      bumperHandlesRef.current = [];
      onChassisBodyReady?.(null);
    };

    cleanup();
    leftAngleRef.current = 0;
    rightAngleRef.current = 0;
    motorLoadRef.current = { left: 0, right: 0 };
    lastDockKeyRef.current = '';
    chassisPrevPoseRef.current = undefined;
    chassisCurrPoseRef.current = undefined;
    leftWheelPrevPosesRef.current = [];
    leftWheelCurrPosesRef.current = [];
    rightWheelPrevPosesRef.current = [];
    rightWheelCurrPosesRef.current = [];
    rngRef.current = createSeededRng(resolvedRealism.seed);
    bridge.clearPendingPhysics();
    const created = createChassisPhysics(rapier, world, {
      drive: chassisDrive,
      chassisMassKg,
      payloadMassKg,
      wheelRadiusM,
      realism: arenaRealism,
    });
    bodiesRef.current = created;
    onChassisBodyReady?.(created.chassis);

    return cleanup;
  }, [rapier, world, resetCounter, chassisDrive, wheelRadiusM, wheelSlipActive, resolvedRealism.seed]);

  // Attach/refresh mounted bumper sensor colliders whenever bumper configuration changes
  useEffect(() => {
    const bodies = bodiesRef.current;
    if (!bodies || !isWorldAlive(world)) return;
    for (const prev of bumperHandlesRef.current) {
      world.removeCollider(prev.collider, true);
    }
    bumperHandlesRef.current = attachChassisBumpers(rapier, world, bodies.chassis, hw.bumpers);
    return () => {
      if (isWorldAlive(world)) {
        for (const prev of bumperHandlesRef.current) {
          world.removeCollider(prev.collider, true);
        }
      }
      bumperHandlesRef.current = [];
    };
  }, [rapier, world, resetCounter, chassisDrive, wheelRadiusM, wheelSlipActive, resolvedRealism.seed, bumperKey]);

  useEffect(() => {
    const bodies = bodiesRef.current;
    if (!bodies || !isWorldAlive(world)) return;
    bodies.chassisCollider.setMass(chassisMassKg + payloadMassKg);
  }, [world, chassisMassKg, payloadMassKg]);

  const tmpPos = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpLocalDir = useMemo(() => new THREE.Vector3(), []);
  const tmpForward = useMemo(() => new THREE.Vector3(), []);
  const tmpOrigin = useMemo(() => new THREE.Vector3(), []);
  const tmpIr = useMemo(() => new THREE.Vector3(), []);
  const tmpVel = useMemo(() => new THREE.Vector3(), []);
  const tmpAng = useMemo(() => new THREE.Vector3(), []);
  const tmpInvQuat = useMemo(() => new THREE.Quaternion(), []);
  const prevVelRef = useRef(new THREE.Vector3());
  const lastDockKeyRef = useRef('');

  useFrame((_, delta) => {
    const bodies = bodiesRef.current;
    if (!bodies || !isWorldAlive(world)) return;

    const { chassis, chassisCollider, leftWheels, rightWheels, leftJoints, rightJoints } = bodies;
    const snap = bridge.latestSnapshot;
    const curPos = chassis.translation();
    const inSmoothDock = Boolean(dockRig && isPointInDockSmoothZone(curPos.x, curPos.z, dockRig.spec));
    const zone = inSmoothDock
      ? null
      : arenaMode === 'obstacles'
        ? getTerrainZoneAt(curPos.x, curPos.z, arenaTerrains)
        : null;
    chassis.setLinearDamping(inSmoothDock ? 0.15 : (zone?.linearDamping ?? 0.6));

    // 1. Apply DC voltage/load torque curve and step Rapier in lockstep with completed MCU time
    let physicsAdvancedSec = 0;
    if (bridge.running && !snap.halted) {
      const cmd = snap.motors;
      const supplyVoltage = snap.robotBindings?.supplyVoltage ?? 0;
      const wheelMassOverhead = chassisDrive === '2wd' ? 0.35 : 0.65;
      const totalMassKg = chassisMassKg + wheelMassOverhead + payloadMassKg;
      const tractionBoost = chassisDrive === 'tracked' ? 1.15 : 1.0;
      const leftDrive = computeDcMotorDrive(
        Math.max(-1, Math.min(1, cmd.left * motorGains.leftGain)),
        supplyVoltage,
        totalMassKg,
        zone?.rollingDragFactor,
        motorGearRatio,
      );
      const rightDrive = computeDcMotorDrive(
        Math.max(-1, Math.min(1, cmd.right * motorGains.rightGain)),
        supplyVoltage,
        totalMassKg,
        zone?.rollingDragFactor,
        motorGearRatio,
      );
      for (const lj of leftJoints) {
        lj.configureMotorVelocity(leftDrive.targetOmega, leftDrive.dampingFactor * tractionBoost);
      }
      for (const rj of rightJoints) {
        rj.configureMotorVelocity(rightDrive.targetOmega, rightDrive.dampingFactor * tractionBoost);
      }

      const plan = bridge.consumePhysicsSubsteps();
      if (plan.steps > 0) {
        world.timestep = plan.stepDt;
        for (let s = 0; s < plan.steps; s++) {
          world.step();
          // Integrate wheel rotation per substep for quadrature A/B encoders
          if (leftWheels[0]) leftAngleRef.current += leftWheels[0].angvel().x * plan.stepDt;
          if (rightWheels[0]) rightAngleRef.current += rightWheels[0].angvel().x * plan.stepDt;
        }
        physicsAdvancedSec = plan.advancedSec;
        // Smooth electromechanical slip/stall factor from commanded vs actual wheel angular speed
        const rawLeftLoad = leftWheels[0]
          ? computeMotorLoadFactor(leftDrive.targetOmega, leftWheels[0].angvel().x)
          : 0;
        const rawRightLoad = rightWheels[0]
          ? computeMotorLoadFactor(rightDrive.targetOmega, rightWheels[0].angvel().x)
          : 0;
        motorLoadRef.current = {
          left: motorLoadRef.current.left * 0.65 + rawLeftLoad * 0.35,
          right: motorLoadRef.current.right * 0.65 + rawRightLoad * 0.35,
        };
      }
    } else {
      for (const lj of leftJoints) lj.configureMotorVelocity(0, 0);
      for (const rj of rightJoints) rj.configureMotorVelocity(0, 0);
      motorLoadRef.current = { left: 0, right: 0 };
    }

    let dockContacts: DockContactSample | undefined;
    if (dockRig) {
      const dockState = sampleDockingContacts(world, dockRig, chassis, chassisCollider);
      dockContacts = { left: dockState.left, right: dockState.right };
      if (onDockStateChange) {
        const key = `${dockState.left ? 1 : 0}${dockState.right ? 1 : 0}:${dockState.yawErrorDeg.toFixed(1)}`;
        if (key !== lastDockKeyRef.current) {
          lastDockKeyRef.current = key;
          onDockStateChange(dockState);
        }
      }
    }

    // 2. Sync Three.js meshes from Rapier transforms (visually interpolated between substeps)
    const cPos = chassis.translation();
    const cRot = chassis.rotation();
    tmpPos.set(cPos.x, cPos.y, cPos.z);
    tmpQuat.set(cRot.x, cRot.y, cRot.z, cRot.w);

    const alpha = bridge.getPhysicsAlpha();
    if (chassisCurrPoseRef.current) {
      chassisPrevPoseRef.current = { ...chassisCurrPoseRef.current };
    }
    chassisCurrPoseRef.current = captureBodyPose(chassis, chassisCurrPoseRef.current);
    applyInterpolatedPose(
      chassisPrevPoseRef.current,
      chassisCurrPoseRef.current,
      alpha,
      chassisMeshRef.current,
      tmpQuatPrev,
      tmpQuatCurr,
    );

    leftWheels.forEach((w, idx) => {
      const m = leftWheelMeshRefs.current[idx];
      if (!m) return;
      const prev = leftWheelCurrPosesRef.current[idx];
      if (prev) leftWheelPrevPosesRef.current[idx] = { ...prev };
      const curr = captureBodyPose(w, leftWheelCurrPosesRef.current[idx]);
      leftWheelCurrPosesRef.current[idx] = curr;
      applyInterpolatedPose(
        leftWheelPrevPosesRef.current[idx],
        curr,
        alpha,
        m,
        tmpQuatPrev,
        tmpQuatCurr,
      );
    });

    rightWheels.forEach((w, idx) => {
      const m = rightWheelMeshRefs.current[idx];
      if (!m) return;
      const prev = rightWheelCurrPosesRef.current[idx];
      if (prev) rightWheelPrevPosesRef.current[idx] = { ...prev };
      const curr = captureBodyPose(w, rightWheelCurrPosesRef.current[idx]);
      rightWheelCurrPosesRef.current[idx] = curr;
      applyInterpolatedPose(
        rightWheelPrevPosesRef.current[idx],
        curr,
        alpha,
        m,
        tmpQuatPrev,
        tmpQuatCurr,
      );
    });

    // 3. Dynamically read wired/powered sensors & radar turret (each sonar casts its own mounted ray)
    const liveHw = resolveMountedRobotHardware(components, snap);
    const distancesBySensorId: Record<string, number | null> = {};

    if (liveHw.sonars.length > 0) {
      liveHw.sonars.forEach((sonar, idx) => {
        const useRadar = liveHw.radarMode && idx === 0;
        if (useRadar) {
          const servoComp = liveHw.compMap.get(liveHw.servos[0].servoId);
          const rawTargetDeg = snap.servoAngles[liveHw.servos[0].servoId] ?? 90;
          const targetDeg = clampJointAngleDeg(rawTargetDeg, servoComp?.props?.jointLimitsDeg);
          const angleDeg = stepSlewAngleDeg(
            radarAngleDegRef.current,
            targetDeg,
            Math.min(Math.max(delta, 0), 0.1),
          );
          radarAngleDegRef.current = angleDeg;
          const rad = ((angleDeg - 90) * Math.PI) / 180;
          if (radarTurretRef.current) {
            radarTurretRef.current.rotation.y = rad;
          }
          const [lx, ly, lz] = computeRadarRayLocal(angleDeg);
          tmpLocalDir.set(lx, ly, lz);
          tmpForward.copy(tmpLocalDir).applyQuaternion(tmpQuat).normalize();
          tmpOrigin.set(0, 0.06, 0.11).addScaledVector(tmpLocalDir, 0.028).applyQuaternion(tmpQuat).add(tmpPos);
        } else {
          const comp = liveHw.compMap.get(sonar.sensorId);
          const tf = computeChassisMountTransform(
            comp?.props?.mountSlot ?? 'front',
            'sonar',
            comp?.props?.mountOffsetMm ?? 0,
            comp?.props?.mountYawDeg ?? 0,
          );
          tmpLocalDir.set(...tf.rayDirLocal);
          tmpForward.copy(tmpLocalDir).applyQuaternion(tmpQuat).normalize();
          tmpOrigin
            .set(tf.localPos[0], tf.localPos[1] + 0.014, tf.localPos[2])
            .addScaledVector(tmpLocalDir, 0.012)
            .applyQuaternion(tmpQuat)
            .add(tmpPos);
        }

        const ray = new rapier.Ray(
          { x: tmpOrigin.x, y: tmpOrigin.y, z: tmpOrigin.z },
          { x: tmpForward.x, y: tmpForward.y, z: tmpForward.z },
        );
        let rawDistanceM: number | null = null;
        let incidenceCosAbs: number | null = null;
        if (resolvedRealism.enabled && resolvedRealism.hcsr04Noise) {
          const hitNormal = world.castRayAndGetNormal(ray, RAY_MAX_M, true, undefined, undefined, undefined, chassis);
          if (hitNormal) {
            rawDistanceM = hitNormal.timeOfImpact;
            const n = hitNormal.normal;
            incidenceCosAbs = Math.abs(n.x * tmpForward.x + n.y * tmpForward.y + n.z * tmpForward.z);
          }
        } else {
          const hit = world.castRay(ray, RAY_MAX_M, true, undefined, undefined, undefined, chassis);
          rawDistanceM = hit ? hit.timeOfImpact : null;
        }
        const distanceM = applyHcsr04Realism(rawDistanceM, incidenceCosAbs, rngRef.current, arenaRealism);
        distancesBySensorId[sonar.sensorId] = distanceM;

        if (idx === 0) {
          const visualDist = distanceM ?? RAY_MAX_M;
          const posAttr = rayGeom.getAttribute('position') as THREE.BufferAttribute;
          posAttr.setXYZ(0, tmpOrigin.x, tmpOrigin.y, tmpOrigin.z);
          posAttr.setXYZ(
            1,
            tmpOrigin.x + tmpForward.x * visualDist,
            tmpOrigin.y + tmpForward.y * visualDist,
            tmpOrigin.z + tmpForward.z * visualDist,
          );
          posAttr.needsUpdate = true;
          rayMat.color.setHex(distanceM !== null && distanceM < 0.45 ? 0xef4444 : 0x22c55e);
          rayLine.visible = true;
        }
      });
    } else {
      rayLine.visible = false;
    }

    // 4. Sample mounted IR sensors (only active on line-track arena)
    const irBlackBySensorId: Record<string, boolean> = {};
    const liveDefaultOffsetsMm = getDefaultIrOffsetsMm(liveHw.irs.length);
    liveHw.irs.forEach((ir, idx) => {
      let reflectance = 1.0;
      if (arenaMode === 'line-track') {
        const comp = liveHw.compMap.get(ir.sensorId);
        const tf = computeChassisMountTransform(
          comp?.props?.mountSlot ?? 'front',
          'ir',
          comp?.props?.mountOffsetMm ?? liveDefaultOffsetsMm[idx],
          0,
        );
        tmpIr.set(tf.localPos[0], 0, tf.localPos[2]).applyQuaternion(tmpQuat).add(tmpPos);
        reflectance = sampleTrackReflectance(tmpIr.x, tmpIr.z, customLineTrack);
      }
      const black = reflectance < 0.5;
      irBlackBySensorId[ir.sensorId] = black;
      const mat = irMatRefs.current[idx];
      if (mat) {
        mat.emissive.setHex(black ? 0xef4444 : 0x000000);
      }
    });

    // 4b. Sample mounted physical bumper switches
    let bumperPressedById: Record<string, boolean> | undefined;
    if (bumperHandlesRef.current.length > 0) {
      bumperPressedById = sampleChassisBumpers(world, bodies, bumperHandlesRef.current);
      bumperHandlesRef.current.forEach((b, idx) => {
        const mat = bumperMatRefs.current[idx];
        if (mat) {
          const hit = Boolean(bumperPressedById?.[b.componentId]);
          mat.color.setHex(hit ? 0x22c55e : 0xf97316);
          mat.emissive.setHex(hit ? 0x16a34a : 0x000000);
        }
      });
    }

    // 5. Compute body-frame IMU acceleration/gyro from Rapier3D physics
    const imuMotionBySensorId: Record<string, ImuMotionSample> = {};
    if (liveHw.imus.length > 0) {
      const lv = chassis.linvel();
      const av = chassis.angvel();
      tmpVel.set(lv.x, lv.y, lv.z);
      tmpInvQuat.copy(tmpQuat).invert();
      // World proper acceleration = (dv/dt) - g_world = (dv/dt) + (0, +9.81, 0)
      let worldAx = 0;
      let worldAy = 9.81;
      let worldAz = 0;
      if (physicsAdvancedSec > 0) {
        worldAx = (tmpVel.x - prevVelRef.current.x) / physicsAdvancedSec;
        worldAy = (tmpVel.y - prevVelRef.current.y) / physicsAdvancedSec + 9.81;
        worldAz = (tmpVel.z - prevVelRef.current.z) / physicsAdvancedSec;
        prevVelRef.current.copy(tmpVel);
      }

      tmpVel.set(worldAx, worldAy, worldAz).applyQuaternion(tmpInvQuat).divideScalar(9.81);
      tmpAng.set(av.x, av.y, av.z).applyQuaternion(tmpInvQuat).multiplyScalar(180 / Math.PI);
      const sample: ImuMotionSample = {
        axG: tmpVel.x,
        ayG: tmpVel.z,
        azG: tmpVel.y,
        gxDegS: tmpAng.x,
        gyDegS: tmpAng.z,
        gzDegS: tmpAng.y,
      };
      for (const imu of liveHw.imus) imuMotionBySensorId[imu.deviceId] = sample;
    }

    const lEnc = sampleQuadratureEncoder(leftAngleRef.current);
    const rEnc = sampleQuadratureEncoder(rightAngleRef.current);
    const wheelEncoders: WheelEncoderSample = {
      leftA: lEnc.a,
      leftB: lEnc.b,
      rightA: rEnc.a,
      rightB: rEnc.b,
    };

    const armTouchById =
      armTouchRef && Object.keys(armTouchRef.current).length > 0 ? { ...armTouchRef.current } : undefined;

    bridge.stepFrame(
      delta,
      distancesBySensorId,
      irBlackBySensorId,
      imuMotionBySensorId,
      wheelEncoders,
      dockContacts,
      motorLoadRef.current,
      bumperPressedById,
      armTouchById,
    );
  });

  return (
    <group>
      {/* Chassis */}
      <group ref={chassisMeshRef}>
        <RoundedBox args={[0.20, 0.044, 0.26]} radius={0.006} smoothness={3} castShadow receiveShadow>
          <meshPhysicalMaterial color="#1e293b" roughness={0.28} clearcoat={0.75} metalness={0.15} />
        </RoundedBox>
        {/* Dynamic MCU board wired to chassis */}
        {hw.mcu?.type === 'arduino_uno' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={1.15}>
            <ArduinoUnoMesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {hw.mcu?.type === 'arduino_nano' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={1.2}>
            <ArduinoNanoMesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {hw.mcu?.type === 'arduino_mega' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={0.95}>
            <ArduinoMegaMesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {hw.mcu?.type === 'rpi_pico' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={1.25}>
            <RpiPicoMesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {hw.mcu?.type === 'rpi_pico_w' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={1.25}>
            <RpiPicoWMesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {hw.mcu?.type === 'esp32_devkit' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={1.25}>
            <Esp32DevkitMesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {hw.mcu?.type === 'esp32_s3' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={1.2}>
            <Esp32S3Mesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {hw.mcu?.type === 'rpi_sbc' && (
          <group position={[0, 0.021, -0.005]} rotation={[0, Math.PI / 2, 0]} scale={1.0}>
            <RpiSbcMesh mcuDrive={activeMcuDrive} />
          </group>
        )}
        {/* L298N Red Driver Heatsink */}
        <mesh position={[0, 0.029, -0.092]} castShadow>
          <boxGeometry args={[0.045, 0.014, 0.036]} />
          <meshStandardMaterial color="#dc2626" roughness={0.35} />
        </mesh>
        {/* Mounted Servo (standalone or radar base) */}
        {hw.servos.length > 0 && (
          <group position={[0, 0.022, 0.104]} rotation={[0, -Math.PI / 2, 0]}>
            <ServoMesh angleDeg={activeServoAngle} bridge={bridge} componentId={activeServoId} />
          </group>
        )}
        {/* Mounted OLED SSD1306 */}
        {hw.oleds.length > 0 && (
          <group position={[-0.062, 0.022, 0.078]} scale={1.15}>
            <OledSsd1306Mesh
              buffer={telemetry.oledBuffers[hw.oleds[0].deviceId]}
              bridge={bridge}
              deviceId={hw.oleds[0].deviceId}
            />
          </group>
        )}
        {/* Mounted MPU6050 IMU */}
        {hw.imus.length > 0 && (
          <group position={[0.064, 0.022, 0.072]} scale={1.15}>
            <Mpu6050Mesh />
          </group>
        )}
        {/* Mounted NeoPixel ring */}
        {hw.neopixels.length > 0 && (
          <group position={[0.065, 0.022, -0.085]} scale={1.2}>
            <NeoPixelMesh colors={telemetry.neopixelColors[hw.neopixels[0].stripId]} />
          </group>
        )}
        {/* Mounted HC-SR04 (rotating radar turret if paired with servo, plus any modularly mounted sonars) */}
        {hw.radarMode && (
          <group ref={radarTurretRef} position={[0, 0.045, 0.110]}>
            <group rotation={[0, Math.PI, 0]} scale={1.35}>
              <Hcsr04Mesh />
            </group>
          </group>
        )}
        {hw.sonars.map((sonar, idx) => {
          if (hw.radarMode && idx === 0) return null;
          const comp = hw.compMap.get(sonar.sensorId);
          const tf = computeChassisMountTransform(
            comp?.props?.mountSlot ?? 'front',
            'sonar',
            comp?.props?.mountOffsetMm ?? 0,
            comp?.props?.mountYawDeg ?? 0,
          );
          return (
            <group
              key={sonar.sensorId}
              position={tf.localPos}
              rotation={[0, tf.localYawRad + Math.PI, 0]}
              scale={1.45}
            >
              <Hcsr04Mesh />
            </group>
          );
        })}
        {/* Guided chassis mount socket indicators */}
        {CHASSIS_MOUNT_POINTS.map((pt) => {
          const tf = computeChassisMountTransform(pt.slot, 'sonar', pt.offsetMm, pt.yawDeg);
          return (
            <mesh key={pt.id} position={[tf.localPos[0], 0.023, tf.localPos[2] * 0.92]}>
              <cylinderGeometry args={[0.004, 0.004, 0.003, 10]} />
              <meshStandardMaterial color="#38bdf8" metalness={0.5} roughness={0.35} />
            </mesh>
          );
        })}
        {/* Rear caster ball (2WD only) */}
        {chassisDrive === '2wd' && (
          <mesh position={[0, casterY, -0.10]}>
            <sphereGeometry args={[casterRadius, 12, 12]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
          </mesh>
        )}
        {/* Tank tread shrouds for tracked drivetrain */}
        {chassisDrive === 'tracked' && (
          <>
            <mesh position={[-0.12, -0.005, 0]} castShadow>
              <boxGeometry args={[0.032, 0.068, 0.215]} />
              <meshStandardMaterial color="#18181b" roughness={0.92} wireframe={false} />
            </mesh>
            <mesh position={[0.12, -0.005, 0]} castShadow>
              <boxGeometry args={[0.032, 0.068, 0.215]} />
              <meshStandardMaterial color="#18181b" roughness={0.92} />
            </mesh>
          </>
        )}
        {/* Mounted modular IR sensors */}
        {hw.irs.map((ir, idx) => {
          const comp = hw.compMap.get(ir.sensorId);
          const tf = computeChassisMountTransform(
            comp?.props?.mountSlot ?? 'front',
            'ir',
            comp?.props?.mountOffsetMm ?? defaultIrOffsetsMm[idx],
            0,
          );
          return (
            <mesh key={ir.sensorId} position={tf.localPos} rotation={[0, tf.localYawRad, 0]}>
              <boxGeometry args={[0.016, 0.012, 0.018]} />
              <meshStandardMaterial
                ref={(m) => {
                  irMatRefs.current[idx] = m;
                }}
                color="#334155"
                emissive="#000000"
              />
            </mesh>
          );
        })}
        {/* Mounted physical bumper / limit switches */}
        {hw.bumpers.map((b, idx) => {
          const tf = computeChassisMountTransform(
            b.props?.mountSlot ?? 'front',
            'bumper',
            b.props?.mountOffsetMm ?? 0,
            0,
          );
          return (
            <mesh key={b.id} position={tf.localPos} castShadow>
              <boxGeometry
                args={[
                  tf.bumperHalfExtents[0] * 2,
                  tf.bumperHalfExtents[1] * 2,
                  tf.bumperHalfExtents[2] * 2,
                ]}
              />
              <meshStandardMaterial
                ref={(m) => {
                  bumperMatRefs.current[idx] = m;
                }}
                color="#f97316"
                emissive="#000000"
                roughness={0.35}
              />
            </mesh>
          );
        })}
      </group>

      {/* Left Wheel(s) */}
      {(chassisDrive === '2wd' ? [0] : [0, 1]).map((idx) => (
        <group
          key={`lw-${idx}`}
          ref={(el) => {
            leftWheelMeshRefs.current[idx] = el;
          }}
        >
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[wheelRadiusM, wheelRadiusM, 0.028, 28]} />
            <meshStandardMaterial color="#0f172a" roughness={0.85} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[wheelRadiusM * 0.58, wheelRadiusM * 0.58, 0.029, 20]} />
            <meshStandardMaterial color={chassisDrive === 'tracked' ? '#94a3b8' : '#eab308'} roughness={0.35} />
          </mesh>
          <mesh position={[-0.015, wheelRadiusM * 0.44, 0]} rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[wheelRadiusM * 0.35, 0.002, 0.006]} />
            <meshBasicMaterial color="#0f172a" />
          </mesh>
        </group>
      ))}

      {/* Right Wheel(s) */}
      {(chassisDrive === '2wd' ? [0] : [0, 1]).map((idx) => (
        <group
          key={`rw-${idx}`}
          ref={(el) => {
            rightWheelMeshRefs.current[idx] = el;
          }}
        >
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[wheelRadiusM, wheelRadiusM, 0.028, 28]} />
            <meshStandardMaterial color="#0f172a" roughness={0.85} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[wheelRadiusM * 0.58, wheelRadiusM * 0.58, 0.029, 20]} />
            <meshStandardMaterial color={chassisDrive === 'tracked' ? '#94a3b8' : '#eab308'} roughness={0.35} />
          </mesh>
          <mesh position={[0.015, wheelRadiusM * 0.44, 0]} rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[wheelRadiusM * 0.35, 0.002, 0.006]} />
            <meshBasicMaterial color="#0f172a" />
          </mesh>
        </group>
      ))}

      {/* Ultrasonic Debug Ray */}
      <primitive object={rayLine} ref={rayLineRef} />
    </group>
  );
}
