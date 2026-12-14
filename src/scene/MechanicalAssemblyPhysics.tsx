import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { SimBridge, SimTelemetry } from '../sim/simBridge';
import { isWorldAlive } from './PhysicsWorld';
import {
  applyInterpolatedPose,
  type BodyPose,
  captureBodyPose,
  stepSlewAngleDeg,
} from './actuatorMotion';
import {
  type AssemblyJointSpec,
  computeAssemblyLinkPositions,
  type RobotAssemblySpec,
} from './robotAssembly';

export interface AssemblyActuatorInputs {
  servoAngles: Record<string, number>;
  stepperAngles: Record<string, number>;
  motors: { left: number; right: number };
}

export interface MechanicalAssemblyHandles {
  spec: RobotAssemblySpec;
  bodies: Map<string, RAPIER.RigidBody>;
  joints: Map<string, { spec: AssemblyJointSpec; joint: RAPIER.ImpulseJoint }>;
}

function normalizeAxis(axis: [number, number, number]): { x: number; y: number; z: number } {
  const len = Math.hypot(axis[0], axis[1], axis[2]);
  if (len < 1e-6) return { x: 0, y: 1, z: 0 };
  return { x: axis[0] / len, y: axis[1] / len, z: axis[2] / len };
}

/**
 * Instantiates an arbitrary modular link+joint tree (`RobotAssemblySpec`) in Rapier3D.
 */
export function createMechanicalAssemblyBodies(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  spec: RobotAssemblySpec,
): MechanicalAssemblyHandles {
  const positions = computeAssemblyLinkPositions(spec);
  const bodies = new Map<string, RAPIER.RigidBody>();
  const joints = new Map<string, { spec: AssemblyJointSpec; joint: RAPIER.ImpulseJoint }>();

  for (const link of spec.links) {
    const pos = positions.get(link.id) ?? [spec.origin[0], spec.origin[1] + link.halfExtents[1], spec.origin[2]];
    const desc = link.fixed
      ? rapier.RigidBodyDesc.fixed().setTranslation(pos[0], pos[1], pos[2])
      : rapier.RigidBodyDesc.dynamic()
          .setTranslation(pos[0], pos[1], pos[2])
          .setLinearDamping(1.8)
          .setAngularDamping(3.0);
    const body = world.createRigidBody(desc);

    const [hx, hy, hz] = link.halfExtents;
    let colDesc: RAPIER.ColliderDesc;
    if (link.shape === 'cylinder') {
      colDesc = rapier.ColliderDesc.cylinder(hy, hx);
    } else if (link.shape === 'sphere') {
      colDesc = rapier.ColliderDesc.ball(hx);
    } else {
      colDesc = rapier.ColliderDesc.cuboid(hx, hy, hz);
    }

    const safeMass = Math.max(0.02, Math.min(20, Number.isFinite(link.mass) ? link.mass : 0.2));
    if (!link.fixed) {
      colDesc.setMass(safeMass);
    }
    colDesc.setFriction(link.friction ?? 0.85).setRestitution(0.05);
    world.createCollider(colDesc, body);
    bodies.set(link.id, body);
  }

  for (const jSpec of spec.joints) {
    const parent = bodies.get(jSpec.parentLinkId);
    const child = bodies.get(jSpec.childLinkId);
    if (!parent || !child) continue;

    const pAnchor = { x: jSpec.parentAnchor[0], y: jSpec.parentAnchor[1], z: jSpec.parentAnchor[2] };
    const cAnchor = { x: jSpec.childAnchor[0], y: jSpec.childAnchor[1], z: jSpec.childAnchor[2] };
    const axis = normalizeAxis(jSpec.axis);

    let joint: RAPIER.ImpulseJoint;
    if (jSpec.kind === 'fixed') {
      const idQ = { x: 0, y: 0, z: 0, w: 1 };
      joint = world.createImpulseJoint(
        rapier.JointData.fixed(pAnchor, idQ, cAnchor, idQ),
        parent,
        child,
        true,
      );
    } else if (jSpec.kind === 'prismatic') {
      const pj = world.createImpulseJoint(
        rapier.JointData.prismatic(pAnchor, cAnchor, axis),
        parent,
        child,
        true,
      ) as RAPIER.PrismaticImpulseJoint;
      if (jSpec.limits) {
        pj.setLimits(jSpec.limits[0], jSpec.limits[1]);
      }
      joint = pj;
    } else {
      const rj = world.createImpulseJoint(
        rapier.JointData.revolute(pAnchor, cAnchor, axis),
        parent,
        child,
        true,
      ) as RAPIER.RevoluteImpulseJoint;
      if (jSpec.limits) {
        rj.setLimits(jSpec.limits[0], jSpec.limits[1]);
      }
      joint = rj;
    }

    joint.setContactsEnabled(false);
    joints.set(jSpec.id, { spec: jSpec, joint });
  }

  return { spec, bodies, joints };
}

/** Applies live servo, stepper, or DC motor commands from the solved circuit to assembly joints. */
export function applyAssemblyActuators(
  handles: MechanicalAssemblyHandles,
  inputs: AssemblyActuatorInputs,
) {
  for (const { spec, joint } of handles.joints.values()) {
    if (spec.kind === 'fixed') continue;
    const actuator = spec.actuatorKind ?? 'none';
    if (actuator === 'none') continue;

    const stiffness = spec.stiffness ?? 120;
    const damping = spec.damping ?? 18;
    const travelM = spec.travelM ?? 0.12;
    const maxSpeed = spec.maxSpeed ?? 10;
    const gearRatio = Math.max(1, Math.min(300, Number.isFinite(spec.gearRatio) ? spec.gearRatio! : 48));
    const ratioScale = gearRatio / 48;

    if (spec.kind === 'revolute') {
      const rj = joint as RAPIER.RevoluteImpulseJoint;
      if (actuator === 'servo') {
        const deg = spec.actuatorComponentId ? (inputs.servoAngles[spec.actuatorComponentId] ?? 90) : 90;
        const clampedDeg = Math.max(0, Math.min(180, Number.isFinite(deg) ? deg : 90));
        let targetRad = ((clampedDeg - 90) * Math.PI) / 180;
        if (spec.limits) {
          targetRad = Math.max(spec.limits[0], Math.min(spec.limits[1], targetRad));
        }
        rj.configureMotorPosition(targetRad, stiffness, damping);
      } else if (actuator === 'stepper') {
        const deg = spec.actuatorComponentId ? (inputs.stepperAngles[spec.actuatorComponentId] ?? 0) : 0;
        let targetRad = ((Number.isFinite(deg) ? deg : 0) * Math.PI) / 180;
        if (spec.limits) {
          targetRad = Math.max(spec.limits[0], Math.min(spec.limits[1], targetRad));
        }
        rj.configureMotorPosition(targetRad, stiffness, damping);
      } else if (actuator === 'motor_left' || actuator === 'motor_right') {
        const cmd = actuator === 'motor_left' ? inputs.motors.left : inputs.motors.right;
        rj.configureMotorVelocity((cmd * maxSpeed) / ratioScale, damping * Math.min(2.5, ratioScale));
      }
    } else if (spec.kind === 'prismatic') {
      const pj = joint as RAPIER.PrismaticImpulseJoint;
      if (actuator === 'servo') {
        const deg = spec.actuatorComponentId ? (inputs.servoAngles[spec.actuatorComponentId] ?? 0) : 0;
        const frac = Math.max(0, Math.min(1, (Number.isFinite(deg) ? deg : 0) / 180));
        let targetM = frac * travelM;
        if (spec.limits) {
          targetM = Math.max(spec.limits[0], Math.min(spec.limits[1], targetM));
        }
        pj.configureMotorPosition(targetM, stiffness, damping);
      } else if (actuator === 'stepper') {
        const deg = spec.actuatorComponentId ? (inputs.stepperAngles[spec.actuatorComponentId] ?? 0) : 0;
        const frac = Math.max(0, Math.min(1, (Number.isFinite(deg) ? deg : 0) / 360));
        let targetM = frac * travelM;
        if (spec.limits) {
          targetM = Math.max(spec.limits[0], Math.min(spec.limits[1], targetM));
        }
        pj.configureMotorPosition(targetM, stiffness, damping);
      } else if (actuator === 'motor_left' || actuator === 'motor_right') {
        const cmd = actuator === 'motor_left' ? inputs.motors.left : inputs.motors.right;
        pj.configureMotorVelocity(cmd * travelM, damping);
      }
    }
  }
}

export function removeMechanicalAssemblyBodies(
  world: RAPIER.World,
  handles: MechanicalAssemblyHandles,
) {
  if (!isWorldAlive(world)) return;
  for (const { joint } of handles.joints.values()) {
    world.removeImpulseJoint(joint, true);
  }
  for (const body of handles.bodies.values()) {
    world.removeRigidBody(body);
  }
}

interface MechanicalAssemblyPhysicsProps {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  spec: RobotAssemblySpec;
  telemetry: SimTelemetry;
  bridge: SimBridge;
  resetCounter: number;
  stepWorldSelf?: boolean;
}

export function MechanicalAssemblyPhysics({
  rapier,
  world,
  spec,
  telemetry,
  bridge,
  resetCounter,
  stepWorldSelf = false,
}: MechanicalAssemblyPhysicsProps) {
  const handlesRef = useRef<MechanicalAssemblyHandles | null>(null);
  const meshRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const slewedServosRef = useRef<Record<string, number>>({});
  const prevPosesRef = useRef<Record<string, BodyPose>>({});
  const currPosesRef = useRef<Record<string, BodyPose>>({});
  const tmpQuatPrev = useRef(new THREE.Quaternion()).current;
  const tmpQuatCurr = useRef(new THREE.Quaternion()).current;

  const structureKey = useMemo(
    () =>
      JSON.stringify({
        origin: spec.origin,
        links: spec.links,
        joints: spec.joints.map((j) => ({
          id: j.id,
          kind: j.kind,
          parentLinkId: j.parentLinkId,
          childLinkId: j.childLinkId,
          parentAnchor: j.parentAnchor,
          childAnchor: j.childAnchor,
          axis: j.axis,
          limits: j.limits,
        })),
      }),
    [spec],
  );

  // Keep latest actuator bindings synced on handles without respawning rigid bodies
  useEffect(() => {
    const h = handlesRef.current;
    if (!h) return;
    for (const jSpec of spec.joints) {
      const entry = h.joints.get(jSpec.id);
      if (entry) entry.spec = jSpec;
    }
  }, [spec]);

  useEffect(() => {
    const handles = createMechanicalAssemblyBodies(rapier, world, spec);
    handlesRef.current = handles;
    slewedServosRef.current = {};
    prevPosesRef.current = {};
    currPosesRef.current = {};
    return () => {
      removeMechanicalAssemblyBodies(world, handles);
      handlesRef.current = null;
    };
  }, [rapier, world, structureKey, resetCounter]);

  useFrame((_, delta) => {
    const handles = handlesRef.current;
    if (!handles || !isWorldAlive(world)) return;

    const snap = bridge.latestSnapshot;
    const rawServos = snap.servoAngles ?? telemetryRef.current.servoAngles;
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const slewedServos: Record<string, number> = {};
    for (const [id, targetDeg] of Object.entries(rawServos)) {
      const prevDeg = slewedServosRef.current[id] ?? targetDeg;
      slewedServos[id] = stepSlewAngleDeg(prevDeg, targetDeg, dt);
    }
    slewedServosRef.current = slewedServos;

    applyAssemblyActuators(handles, {
      servoAngles: slewedServos,
      stepperAngles: snap.stepperAngles ?? telemetryRef.current.stepperAngles,
      motors: snap.motors ?? telemetryRef.current.motors,
    });

    if (stepWorldSelf) {
      if (bridge.running && !snap.halted) {
        const plan = bridge.consumePhysicsSubsteps();
        if (plan.steps > 0) {
          world.timestep = plan.stepDt;
          for (let s = 0; s < plan.steps; s++) {
            world.step();
          }
        }
      }
      bridge.stepFrame(delta, {}, {});
    }

    const alpha = bridge.getPhysicsAlpha();
    for (const [linkId, body] of handles.bodies.entries()) {
      const mesh = meshRefs.current[linkId];
      if (!mesh) continue;
      const prev = currPosesRef.current[linkId];
      if (prev) {
        prevPosesRef.current[linkId] = { ...prev };
      }
      const curr = captureBodyPose(body, currPosesRef.current[linkId]);
      currPosesRef.current[linkId] = curr;
      applyInterpolatedPose(
        prevPosesRef.current[linkId],
        curr,
        alpha,
        mesh,
        tmpQuatPrev,
        tmpQuatCurr,
      );
    }
  });

  return (
    <group>
      {spec.links.map((link) => {
        const [hx, hy, hz] = link.halfExtents;
        return (
          <mesh
            key={link.id}
            ref={(el) => {
              meshRefs.current[link.id] = el;
            }}
            castShadow
            receiveShadow
          >
            {link.shape === 'cylinder' ? (
              <cylinderGeometry args={[hx, hx, hy * 2, 20]} />
            ) : link.shape === 'sphere' ? (
              <sphereGeometry args={[hx, 18, 18]} />
            ) : (
              <boxGeometry args={[hx * 2, hy * 2, hz * 2]} />
            )}
            <meshStandardMaterial color={link.color} roughness={0.42} metalness={0.22} />
          </mesh>
        );
      })}
    </group>
  );
}
