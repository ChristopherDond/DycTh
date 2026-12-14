import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { SimBridge } from '../sim/simBridge';
import type { ArenaGrabbable } from './arenaConfig';
import { isWorldAlive } from './PhysicsWorld';

export interface ArmTargetAngles {
  baseDeg: number;
  shoulderDeg: number;
  elbowDeg: number;
  gripDeg: number;
}

export interface ArticulatedArmHandles {
  base: RAPIER.RigidBody;
  turret: RAPIER.RigidBody;
  upperArm: RAPIER.RigidBody;
  forearm: RAPIER.RigidBody;
  leftFinger: RAPIER.RigidBody;
  rightFinger: RAPIER.RigidBody;
  baseJoint: RAPIER.RevoluteImpulseJoint;
  shoulderJoint: RAPIER.RevoluteImpulseJoint;
  elbowJoint: RAPIER.RevoluteImpulseJoint;
  leftGripJoint: RAPIER.PrismaticImpulseJoint;
  rightGripJoint: RAPIER.PrismaticImpulseJoint;
  scale: number;
}

/**
 * Creates a 3-DOF articulated robotic arm + parallel prismatic gripper in Rapier3D
 * using RevoluteImpulseJoint (base, shoulder, elbow) and PrismaticImpulseJoint (fingers).
 */
export function createArticulatedArmBodies(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  origin: [number, number, number] = [0, 0, 0],
  scale = 1.0,
): ArticulatedArmHandles {
  const [ox, oy, oz] = origin;
  const s = scale;
  const baseH = 0.04 * s;
  const turretH = 0.03 * s;
  const upperLen = 0.14 * s;
  const foreLen = 0.12 * s;
  const linkThick = 0.024 * s;
  const fingerLen = 0.055 * s;

  const base = world.createRigidBody(
    rapier.RigidBodyDesc.fixed().setTranslation(ox, oy + baseH / 2, oz),
  );
  world.createCollider(
    rapier.ColliderDesc.cylinder(baseH / 2, 0.05 * s).setFriction(0.8),
    base,
  );

  const turretY = oy + baseH + turretH / 2;
  const turret = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(ox, turretY, oz)
      .setAngularDamping(4.0)
      .setLinearDamping(2.0),
  );
  world.createCollider(
    rapier.ColliderDesc.cylinder(turretH / 2, 0.038 * s).setMass(0.35 * s).setFriction(0.6),
    turret,
  );

  const baseJoint = world.createImpulseJoint(
    rapier.JointData.revolute(
      { x: 0, y: baseH / 2 + turretH / 2, z: 0 },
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
  world.createCollider(
    rapier.ColliderDesc.cuboid(linkThick / 2, upperLen / 2, linkThick / 2)
      .setMass(0.18 * s)
      .setFriction(0.6),
    upperArm,
  );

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
  world.createCollider(
    rapier.ColliderDesc.cuboid(linkThick * 0.45, foreLen / 2, linkThick * 0.45)
      .setMass(0.12 * s)
      .setFriction(0.8),
    forearm,
  );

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
  world.createCollider(
    rapier.ColliderDesc.cuboid(0.008 * s, fingerLen / 2, 0.014 * s)
      .setMass(0.04 * s)
      .setFriction(2.2),
    leftFinger,
  );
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
  world.createCollider(
    rapier.ColliderDesc.cuboid(0.008 * s, fingerLen / 2, 0.014 * s)
      .setMass(0.04 * s)
      .setFriction(2.2),
    rightFinger,
  );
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

  return {
    base,
    turret,
    upperArm,
    forearm,
    leftFinger,
    rightFinger,
    baseJoint,
    shoulderJoint,
    elbowJoint,
    leftGripJoint,
    rightGripJoint,
    scale: s,
  };
}

export function applyArmTargetAngles(arm: ArticulatedArmHandles, angles: ArmTargetAngles) {
  const clampDeg = (d: number) => Math.max(0, Math.min(180, Number.isFinite(d) ? d : 90));
  const baseRad = ((clampDeg(angles.baseDeg) - 90) * Math.PI) / 180;
  const shoulderRad = ((clampDeg(angles.shoulderDeg) - 90) * Math.PI) / 180;
  const elbowRad = ((clampDeg(angles.elbowDeg) - 90) * Math.PI) / 180;
  const gripOpenM = (clampDeg(angles.gripDeg) / 180) * 0.042 * arm.scale;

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
  world.removeRigidBody(arm.base);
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
  col.setMass(spec.mass).setFriction(1.2).setRestitution(0.1);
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
  resetCounter: number;
}

export function ArticulatedArmPhysics({
  rapier,
  world,
  origin,
  scale = 1.0,
  angles,
  resetCounter,
}: ArticulatedArmPhysicsProps) {
  const armRef = useRef<ArticulatedArmHandles | null>(null);
  const turretMeshRef = useRef<THREE.Mesh>(null);
  const upperMeshRef = useRef<THREE.Mesh>(null);
  const foreMeshRef = useRef<THREE.Mesh>(null);
  const leftFingerMeshRef = useRef<THREE.Mesh>(null);
  const rightFingerMeshRef = useRef<THREE.Mesh>(null);
  const anglesRef = useRef(angles);
  anglesRef.current = angles;

  useEffect(() => {
    const arm = createArticulatedArmBodies(rapier, world, origin, scale);
    armRef.current = arm;
    return () => {
      removeArticulatedArmBodies(world, arm);
      armRef.current = null;
    };
  }, [rapier, world, origin[0], origin[1], origin[2], scale, resetCounter]);

  useFrame(() => {
    const arm = armRef.current;
    if (!arm || !isWorldAlive(world)) return;
    applyArmTargetAngles(arm, anglesRef.current);

    const sync = (body: RAPIER.RigidBody, mesh: THREE.Mesh | null) => {
      if (!mesh) return;
      const p = body.translation();
      const r = body.rotation();
      mesh.position.set(p.x, p.y, p.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
    };
    sync(arm.turret, turretMeshRef.current);
    sync(arm.upperArm, upperMeshRef.current);
    sync(arm.forearm, foreMeshRef.current);
    sync(arm.leftFinger, leftFingerMeshRef.current);
    sync(arm.rightFinger, rightFingerMeshRef.current);
  });

  const s = scale;
  return (
    <group>
      <mesh position={[origin[0], origin[1] + 0.02 * s, origin[2]]} castShadow>
        <cylinderGeometry args={[0.05 * s, 0.052 * s, 0.04 * s, 20]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.3} />
      </mesh>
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
