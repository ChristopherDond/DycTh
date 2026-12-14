import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { SimBridge } from '../sim/simBridge';
import type { ArenaGrabbable } from './arenaConfig';
import { isWorldAlive } from './PhysicsWorld';
import {
  applyInterpolatedPose,
  type BodyPose,
  captureBodyPose,
  stepSlewAngleDeg,
} from './actuatorMotion';
import { clampJointAngleDeg } from './robotAssembly';

export interface ArmTargetAngles {
  baseDeg: number;
  shoulderDeg: number;
  elbowDeg: number;
  gripDeg: number;
}

export interface ArticulatedArmHandles {
  base: RAPIER.RigidBody;
  ownsBase: boolean;
  turret: RAPIER.RigidBody;
  upperArm: RAPIER.RigidBody;
  forearm: RAPIER.RigidBody;
  leftFinger: RAPIER.RigidBody;
  rightFinger: RAPIER.RigidBody;
  gripSensor: RAPIER.Collider;
  ownColliderHandles: Set<number>;
  baseJoint: RAPIER.RevoluteImpulseJoint;
  shoulderJoint: RAPIER.RevoluteImpulseJoint;
  elbowJoint: RAPIER.RevoluteImpulseJoint;
  leftGripJoint: RAPIER.PrismaticImpulseJoint;
  rightGripJoint: RAPIER.PrismaticImpulseJoint;
  scale: number;
  jointLimitsDeg?: [number, number];
}

export interface ArticulatedArmCreateOpts {
  parentBody?: RAPIER.RigidBody | null;
  mountOffset?: [number, number, number];
  jointLimitsDeg?: [number, number];
}

/**
 * Creates a 3-DOF articulated robotic arm + parallel prismatic gripper in Rapier3D
 * using RevoluteImpulseJoint (base, shoulder, elbow) and PrismaticImpulseJoint (fingers).
 * When opts.parentBody is provided, bolts the arm onto that dynamic body (e.g. rover chassis).
 */
export function createArticulatedArmBodies(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  origin: [number, number, number] = [0, 0, 0],
  scale = 1.0,
  opts: ArticulatedArmCreateOpts = {},
): ArticulatedArmHandles {
  const s = scale;
  const baseH = 0.04 * s;
  const turretH = 0.03 * s;
  const upperLen = 0.14 * s;
  const foreLen = 0.12 * s;
  const linkThick = 0.024 * s;
  const fingerLen = 0.055 * s;

  const parentBody = opts.parentBody ?? null;
  const mountOffset = opts.mountOffset ?? [0, 0.025, -0.02];
  const massScale = parentBody ? 0.35 : 1.0;

  let ox: number;
  let oy: number;
  let oz: number;
  let base: RAPIER.RigidBody;
  let ownsBase: boolean;
  let baseAnchorY: number;
  let baseAnchorX = 0;
  let baseAnchorZ = 0;
  const ownColliderHandles = new Set<number>();

  if (parentBody) {
    const p = parentBody.translation();
    ox = p.x + mountOffset[0];
    oy = p.y + mountOffset[1];
    oz = p.z + mountOffset[2];
    base = parentBody;
    ownsBase = false;
    baseAnchorX = mountOffset[0];
    baseAnchorY = mountOffset[1] + turretH / 2;
    baseAnchorZ = mountOffset[2];
    for (let i = 0; i < parentBody.numColliders(); i++) {
      ownColliderHandles.add(parentBody.collider(i).handle);
    }
  } else {
    [ox, oy, oz] = origin;
    base = world.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(ox, oy + baseH / 2, oz),
    );
    const baseCol = world.createCollider(
      rapier.ColliderDesc.cylinder(baseH / 2, 0.05 * s).setFriction(0.8),
      base,
    );
    ownColliderHandles.add(baseCol.handle);
    ownsBase = true;
    baseAnchorY = baseH / 2 + turretH / 2;
  }

  const turretY = parentBody ? oy + turretH / 2 : oy + baseH + turretH / 2;
  const turret = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(ox, turretY, oz)
      .setAngularDamping(4.0)
      .setLinearDamping(2.0),
  );
  const turretCol = world.createCollider(
    rapier.ColliderDesc.cylinder(turretH / 2, 0.038 * s).setMass(0.35 * s * massScale).setFriction(0.6),
    turret,
  );
  ownColliderHandles.add(turretCol.handle);

  const baseJoint = world.createImpulseJoint(
    rapier.JointData.revolute(
      { x: baseAnchorX, y: baseAnchorY, z: baseAnchorZ },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    ),
    base,
    turret,
    true,
  ) as RAPIER.RevoluteImpulseJoint;
  baseJoint.setContactsEnabled(false);

  const upperY = turretY + turretH / 2 + upperLen / 2;
  const upperArm = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(ox, upperY, oz)
      .setAngularDamping(4.0)
      .setLinearDamping(2.0),
  );
  const upperCol = world.createCollider(
    rapier.ColliderDesc.cuboid(linkThick / 2, upperLen / 2, linkThick / 2)
      .setMass(0.18 * s * massScale)
      .setFriction(0.6),
    upperArm,
  );
  ownColliderHandles.add(upperCol.handle);

  const shoulderJoint = world.createImpulseJoint(
    rapier.JointData.revolute(
      { x: 0, y: turretH / 2, z: 0 },
      { x: 0, y: -upperLen / 2, z: 0 },
      { x: 1, y: 0, z: 0 },
    ),
    turret,
    upperArm,
    true,
  ) as RAPIER.RevoluteImpulseJoint;
  shoulderJoint.setContactsEnabled(false);

  const foreY = upperY + upperLen / 2 + foreLen / 2;
  const forearm = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(ox, foreY, oz)
      .setAngularDamping(4.0)
      .setLinearDamping(2.0),
  );
  const foreCol = world.createCollider(
    rapier.ColliderDesc.cuboid(linkThick * 0.45, foreLen / 2, linkThick * 0.45)
      .setMass(0.12 * s * massScale)
      .setFriction(0.8),
    forearm,
  );
  ownColliderHandles.add(foreCol.handle);

  // Gripper touch sensor pocket centered between the two jaws at the forearm tip
  const gripSensor = world.createCollider(
    rapier.ColliderDesc.cuboid(0.018 * s, fingerLen * 0.42, 0.016 * s)
      .setTranslation(0, foreLen / 2 + fingerLen / 2, 0)
      .setSensor(true),
    forearm,
  );
  ownColliderHandles.add(gripSensor.handle);

  const elbowJoint = world.createImpulseJoint(
    rapier.JointData.revolute(
      { x: 0, y: upperLen / 2, z: 0 },
      { x: 0, y: -foreLen / 2, z: 0 },
      { x: 1, y: 0, z: 0 },
    ),
    upperArm,
    forearm,
    true,
  ) as RAPIER.RevoluteImpulseJoint;
  elbowJoint.setContactsEnabled(false);

  // Parallel prismatic gripper jaws attached to tip of forearm
  const tipY = foreY + foreLen / 2 + fingerLen / 2;
  const leftFinger = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(ox - 0.03 * s, tipY, oz)
      .setLinearDamping(3.0)
      .setAngularDamping(3.0),
  );
  const leftFingerCol = world.createCollider(
    rapier.ColliderDesc.cuboid(0.008 * s, fingerLen / 2, 0.014 * s)
      .setMass(0.04 * s * massScale)
      .setFriction(2.2),
    leftFinger,
  );
  ownColliderHandles.add(leftFingerCol.handle);
  const leftGripJoint = world.createImpulseJoint(
    rapier.JointData.prismatic(
      { x: -0.012 * s, y: foreLen / 2 + fingerLen / 2, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: -1, y: 0, z: 0 },
    ),
    forearm,
    leftFinger,
    true,
  ) as RAPIER.PrismaticImpulseJoint;
  leftGripJoint.setContactsEnabled(false);
  leftGripJoint.setLimits(0, 0.045 * s);

  const rightFinger = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(ox + 0.03 * s, tipY, oz)
      .setLinearDamping(3.0)
      .setAngularDamping(3.0),
  );
  const rightFingerCol = world.createCollider(
    rapier.ColliderDesc.cuboid(0.008 * s, fingerLen / 2, 0.014 * s)
      .setMass(0.04 * s * massScale)
      .setFriction(2.2),
    rightFinger,
  );
  ownColliderHandles.add(rightFingerCol.handle);
  const rightGripJoint = world.createImpulseJoint(
    rapier.JointData.prismatic(
      { x: 0.012 * s, y: foreLen / 2 + fingerLen / 2, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
    ),
    forearm,
    rightFinger,
    true,
  ) as RAPIER.PrismaticImpulseJoint;
  rightGripJoint.setContactsEnabled(false);
  rightGripJoint.setLimits(0, 0.045 * s);

  if (opts.jointLimitsDeg) {
    const loRad = ((Math.min(opts.jointLimitsDeg[0], opts.jointLimitsDeg[1]) - 90) * Math.PI) / 180;
    const hiRad = ((Math.max(opts.jointLimitsDeg[0], opts.jointLimitsDeg[1]) - 90) * Math.PI) / 180;
    baseJoint.setLimits(loRad, hiRad);
    shoulderJoint.setLimits(loRad, hiRad);
    elbowJoint.setLimits(loRad, hiRad);
  }

  return {
    base,
    ownsBase,
    turret,
    upperArm,
    forearm,
    leftFinger,
    rightFinger,
    gripSensor,
    ownColliderHandles,
    baseJoint,
    shoulderJoint,
    elbowJoint,
    leftGripJoint,
    rightGripJoint,
    scale: s,
    jointLimitsDeg: opts.jointLimitsDeg,
  };
}

/** Returns true when any external collider (e.g. grabbable cube/sphere or obstacle) touches the gripper pocket. */
export function sampleGripperContact(world: RAPIER.World, arm: ArticulatedArmHandles): boolean {
  let hit = false;
  world.intersectionPairsWith(arm.gripSensor, (other) => {
    if (!arm.ownColliderHandles.has(other.handle)) {
      hit = true;
    }
  });
  return hit;
}

export function applyArmTargetAngles(arm: ArticulatedArmHandles, angles: ArmTargetAngles) {
  const clampDeg = (d: number) => clampJointAngleDeg(d, arm.jointLimitsDeg);
  const clampGrip = (d: number) => Math.max(0, Math.min(180, Number.isFinite(d) ? d : 90));
  const baseRad = ((clampDeg(angles.baseDeg) - 90) * Math.PI) / 180;
  const shoulderRad = ((clampDeg(angles.shoulderDeg) - 90) * Math.PI) / 180;
  const elbowRad = ((clampDeg(angles.elbowDeg) - 90) * Math.PI) / 180;
  const gripOpenM = (clampGrip(angles.gripDeg) / 180) * 0.042 * arm.scale;

  arm.baseJoint.configureMotorPosition(baseRad, 120, 18);
  arm.shoulderJoint.configureMotorPosition(shoulderRad, 140, 22);
  arm.elbowJoint.configureMotorPosition(elbowRad, 120, 18);
  arm.leftGripJoint.configureMotorPosition(gripOpenM, 150, 24);
  arm.rightGripJoint.configureMotorPosition(gripOpenM, 150, 24);
}

export function removeArticulatedArmBodies(world: RAPIER.World, arm: ArticulatedArmHandles) {
  if (!isWorldAlive(world)) return;
  world.removeImpulseJoint(arm.leftGripJoint, true);
  world.removeImpulseJoint(arm.rightGripJoint, true);
  world.removeImpulseJoint(arm.elbowJoint, true);
  world.removeImpulseJoint(arm.shoulderJoint, true);
  world.removeImpulseJoint(arm.baseJoint, true);
  world.removeRigidBody(arm.leftFinger);
  world.removeRigidBody(arm.rightFinger);
  world.removeRigidBody(arm.forearm);
  world.removeRigidBody(arm.upperArm);
  world.removeRigidBody(arm.turret);
  if (arm.ownsBase) {
    world.removeRigidBody(arm.base);
  }
}

export function spawnGrabbableBody(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  spec: ArenaGrabbable,
): RAPIER.RigidBody {
  const body = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(...spec.position)
      .setLinearDamping(0.5)
      .setAngularDamping(0.8),
  );
  const col =
    spec.shape === 'sphere'
      ? rapier.ColliderDesc.ball(spec.radius)
      : rapier.ColliderDesc.cuboid(spec.radius, spec.radius, spec.radius);
  col.setMass(spec.mass).setFriction(spec.friction ?? 1.2).setRestitution(0.1);
  world.createCollider(col, body);
  return body;
}

interface DynamicGrabbablesProps {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  grabbables: ArenaGrabbable[];
  resetCounter: number;
  stepWorldSelf?: boolean;
  running: boolean;
  bridge?: SimBridge;
}

export function DynamicGrabbables({
  rapier,
  world,
  grabbables,
  resetCounter,
  stepWorldSelf = false,
  running,
  bridge,
}: DynamicGrabbablesProps) {
  const bodiesRef = useRef<RAPIER.RigidBody[]>([]);
  const meshRefs = useRef<Array<THREE.Mesh | null>>([]);

  useEffect(() => {
    const cleanup = () => {
      if (isWorldAlive(world)) {
        for (const b of bodiesRef.current) world.removeRigidBody(b);
      }
      bodiesRef.current = [];
    };
    cleanup();
    bodiesRef.current = grabbables.map((g) => spawnGrabbableBody(rapier, world, g));
    return cleanup;
  }, [rapier, world, grabbables, resetCounter]);

  useFrame(() => {
    if (!isWorldAlive(world)) return;
    if (stepWorldSelf && running) {
      if (bridge) {
        const plan = bridge.consumePhysicsSubsteps();
        if (plan.steps > 0) {
          world.timestep = plan.stepDt;
          for (let s = 0; s < plan.steps; s++) {
            world.step();
          }
        }
      } else {
        world.step();
      }
    }
    bodiesRef.current.forEach((b, idx) => {
      const m = meshRefs.current[idx];
      if (!m) return;
      const p = b.translation();
      const r = b.rotation();
      m.position.set(p.x, p.y, p.z);
      m.quaternion.set(r.x, r.y, r.z, r.w);
    });
  });

  return (
    <group>
      {grabbables.map((g, idx) => (
        <mesh
          key={g.id}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          position={g.position}
          castShadow
          receiveShadow
        >
          {g.shape === 'sphere' ? (
            <sphereGeometry args={[g.radius, 18, 18]} />
          ) : (
            <boxGeometry args={[g.radius * 2, g.radius * 2, g.radius * 2]} />
          )}
          <meshStandardMaterial color={g.color} roughness={0.4} metalness={0.1} />
        </mesh>
      ))}
    </group>
  );
}

interface ArticulatedArmPhysicsProps {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  origin: [number, number, number];
  scale?: number;
  angles: ArmTargetAngles;
  bridge?: SimBridge;
  armId?: string;
  resetCounter: number;
  parentBody?: RAPIER.RigidBody | null;
  mountOffset?: [number, number, number];
  jointLimitsDeg?: [number, number];
  onGripTouchChange?: (touched: boolean) => void;
}

export function ArticulatedArmPhysics({
  rapier,
  world,
  origin,
  scale = 1.0,
  angles,
  bridge,
  armId,
  resetCounter,
  parentBody = null,
  mountOffset = [0, 0.025, -0.02],
  jointLimitsDeg,
  onGripTouchChange,
}: ArticulatedArmPhysicsProps) {
  const armRef = useRef<ArticulatedArmHandles | null>(null);
  const turretMeshRef = useRef<THREE.Mesh>(null);
  const upperMeshRef = useRef<THREE.Mesh>(null);
  const foreMeshRef = useRef<THREE.Mesh>(null);
  const leftFingerMeshRef = useRef<THREE.Mesh>(null);
  const rightFingerMeshRef = useRef<THREE.Mesh>(null);
  const touchLedMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lastTouchRef = useRef<boolean | null>(null);
  const anglesRef = useRef(angles);
  anglesRef.current = angles;
  const slewedAnglesRef = useRef<ArmTargetAngles>({ ...angles });
  const prevPosesRef = useRef<BodyPose[]>([]);
  const currPosesRef = useRef<BodyPose[]>([]);
  const tmpQuatPrev = useRef(new THREE.Quaternion()).current;
  const tmpQuatCurr = useRef(new THREE.Quaternion()).current;

  useEffect(() => {
    const arm = createArticulatedArmBodies(rapier, world, origin, scale, {
      parentBody,
      mountOffset,
      jointLimitsDeg,
    });
    armRef.current = arm;
    lastTouchRef.current = null;
    prevPosesRef.current = [];
    currPosesRef.current = [];
    return () => {
      removeArticulatedArmBodies(world, arm);
      armRef.current = null;
    };
  }, [
    rapier,
    world,
    origin[0],
    origin[1],
    origin[2],
    scale,
    resetCounter,
    parentBody,
    mountOffset[0],
    mountOffset[1],
    mountOffset[2],
    jointLimitsDeg?.[0],
    jointLimitsDeg?.[1],
  ]);

  useFrame((_, delta) => {
    const arm = armRef.current;
    if (!arm || !isWorldAlive(world)) return;

    const liveTarget =
      (bridge && armId ? bridge.latestSnapshot.armAngles[armId] : undefined) ?? anglesRef.current;
    const prevSlew = slewedAnglesRef.current;
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const slewed: ArmTargetAngles = {
      baseDeg: stepSlewAngleDeg(prevSlew.baseDeg, liveTarget.baseDeg, dt),
      shoulderDeg: stepSlewAngleDeg(prevSlew.shoulderDeg, liveTarget.shoulderDeg, dt),
      elbowDeg: stepSlewAngleDeg(prevSlew.elbowDeg, liveTarget.elbowDeg, dt),
      gripDeg: stepSlewAngleDeg(prevSlew.gripDeg, liveTarget.gripDeg, dt),
    };
    slewedAnglesRef.current = slewed;
    applyArmTargetAngles(arm, slewed);

    const touched = sampleGripperContact(world, arm);
    if (touchLedMatRef.current) {
      touchLedMatRef.current.color.setHex(touched ? 0x22c55e : 0x475569);
      touchLedMatRef.current.emissive.setHex(touched ? 0x16a34a : 0x000000);
    }
    if (touched !== lastTouchRef.current) {
      lastTouchRef.current = touched;
      onGripTouchChange?.(touched);
    }

    const bodies = [arm.turret, arm.upperArm, arm.forearm, arm.leftFinger, arm.rightFinger];
    const meshes = [
      turretMeshRef.current,
      upperMeshRef.current,
      foreMeshRef.current,
      leftFingerMeshRef.current,
      rightFingerMeshRef.current,
    ];
    const alpha = bridge ? bridge.getPhysicsAlpha() : 1;
    for (let i = 0; i < bodies.length; i++) {
      const prev = currPosesRef.current[i];
      if (prev) {
        prevPosesRef.current[i] = { ...prev };
      }
      const curr = captureBodyPose(bodies[i], currPosesRef.current[i]);
      currPosesRef.current[i] = curr;
      applyInterpolatedPose(
        prevPosesRef.current[i],
        curr,
        alpha,
        meshes[i],
        tmpQuatPrev,
        tmpQuatCurr,
      );
    }
  });

  const s = scale;
  return (
    <group>
      {!parentBody && (
        <mesh position={[origin[0], origin[1] + 0.02 * s, origin[2]]} castShadow>
          <cylinderGeometry args={[0.05 * s, 0.052 * s, 0.04 * s, 20]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.3} />
        </mesh>
      )}
      <mesh ref={turretMeshRef} castShadow>
        <cylinderGeometry args={[0.038 * s, 0.038 * s, 0.03 * s, 18]} />
        <meshStandardMaterial color="#0284c7" roughness={0.35} />
      </mesh>
      <mesh ref={upperMeshRef} castShadow>
        <boxGeometry args={[0.024 * s, 0.14 * s, 0.024 * s]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.35} />
      </mesh>
      <mesh ref={foreMeshRef} castShadow>
        <boxGeometry args={[0.0216 * s, 0.12 * s, 0.0216 * s]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.35} />
        <mesh position={[0, 0.062 * s, 0]}>
          <sphereGeometry args={[0.009 * s, 10, 10]} />
          <meshStandardMaterial ref={touchLedMatRef} color="#475569" emissive="#000000" />
        </mesh>
      </mesh>
      <mesh ref={leftFingerMeshRef} castShadow>
        <boxGeometry args={[0.016 * s, 0.055 * s, 0.028 * s]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh ref={rightFingerMeshRef} castShadow>
        <boxGeometry args={[0.016 * s, 0.055 * s, 0.028 * s]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
}
