import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type {
  ArenaConveyorZone,
  ArenaHingedGate,
  ArenaPressurePlate,
} from './arenaConfig';
import { isWorldAlive } from './PhysicsWorld';

export interface GatePhysicsHandle {
  spec: ArenaHingedGate;
  postBody: RAPIER.RigidBody;
  leafBody: RAPIER.RigidBody;
  joint: RAPIER.RevoluteImpulseJoint;
  closedYaw: number;
}

export interface PlatePhysicsHandle {
  spec: ArenaPressurePlate;
  body: RAPIER.RigidBody;
  sensor: RAPIER.Collider;
}

export interface ArenaInteractiveHandles {
  gates: GatePhysicsHandle[];
  plates: PlatePhysicsHandle[];
  conveyors: ArenaConveyorZone[];
  conveyorBodies: RAPIER.RigidBody[];
  gateBodyHandles: Set<number>;
}

export interface ArenaInteractiveState {
  platePressed: Record<string, boolean>;
  gateAnglesRad: Record<string, number>;
}

function yawToQuat(yaw: number) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

function bodyYawRad(body: RAPIER.RigidBody): number {
  const q = body.rotation();
  const fx = 2 * (q.x * q.z + q.w * q.y);
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  return Math.atan2(fx, fz);
}

function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r <= -Math.PI) r += Math.PI * 2;
  return r;
}

export function createArenaInteractiveHandles(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  opts: {
    gates?: ArenaHingedGate[];
    plates?: ArenaPressurePlate[];
    conveyors?: ArenaConveyorZone[];
  },
): ArenaInteractiveHandles {
  const gates: GatePhysicsHandle[] = [];
  const plates: PlatePhysicsHandle[] = [];
  const conveyors = opts.conveyors ?? [];
  const conveyorBodies: RAPIER.RigidBody[] = [];
  const gateBodyHandles = new Set<number>();

  for (const g of opts.gates ?? []) {
    const closedYaw = g.rotationY ?? 0;
    const thickness = g.thickness ?? 0.03;
    const postRadius = Math.max(0.02, thickness * 0.7);
    const [px, py, pz] = g.pivot;
    const q = yawToQuat(closedYaw);

    const postBody = world.createRigidBody(
      rapier.RigidBodyDesc.fixed()
        .setTranslation(px, py + g.height / 2, pz)
        .setRotation(q),
    );
    world.createCollider(
      rapier.ColliderDesc.cylinder(g.height / 2, postRadius).setFriction(0.6),
      postBody,
    );

    // Leaf extends along +X in gate-local space from the pivot post
    const leafOffsetX = g.width / 2 + postRadius;
    const cosY = Math.cos(closedYaw);
    const sinY = Math.sin(closedYaw);
    const lx = px + leafOffsetX * cosY;
    const lz = pz - leafOffsetX * sinY;

    const leafBody = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(lx, py + g.height / 2 + 0.005, lz)
        .setRotation(q)
        .setAngularDamping(2.0)
        .setLinearDamping(0.8),
    );
    world.createCollider(
      rapier.ColliderDesc.cuboid(g.width / 2, g.height / 2, thickness / 2)
        .setMass(0.28)
        .setFriction(0.35)
        .setRestitution(0.05),
      leafBody,
    );

    const joint = world.createImpulseJoint(
      rapier.JointData.revolute(
        { x: 0, y: 0.005, z: 0 },
        { x: -leafOffsetX, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 },
      ),
      postBody,
      leafBody,
      true,
    ) as RAPIER.RevoluteImpulseJoint;
    joint.setContactsEnabled(false);

    const openAngle = g.openAngleRad ?? Math.PI / 2;
    const minLim = Math.min(-Math.PI * 0.65, openAngle);
    const maxLim = Math.max(Math.PI * 0.65, openAngle);
    joint.setLimits(minLim, maxLim);

    gateBodyHandles.add(postBody.handle);
    gateBodyHandles.add(leafBody.handle);
    gates.push({ spec: g, postBody, leafBody, joint, closedYaw });
  }

  for (const p of opts.plates ?? []) {
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(p.position[0], 0.015, p.position[1]),
    );
    const sensor = world.createCollider(
      rapier.ColliderDesc.cuboid(p.halfExtents[0], 0.015, p.halfExtents[1]).setSensor(true),
      body,
    );
    plates.push({ spec: p, body, sensor });
  }

  for (const c of conveyors) {
    // Low-friction belt pad 2mm proud of y=0 so base ground friction doesn't brake conveyed bodies
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(c.center[0], -0.008, c.center[1]),
    );
    world.createCollider(
      rapier.ColliderDesc.cuboid(c.halfExtents[0], 0.01, c.halfExtents[1])
        .setFriction(0.05)
        .setFrictionCombineRule(rapier.CoefficientCombineRule.Min),
      body,
    );
    conveyorBodies.push(body);
  }

  return { gates, plates, conveyors, conveyorBodies, gateBodyHandles };
}

/**
 * Evaluates pressure plates, drives linked/spring hinged gates, and applies conveyor belt drift
 * to dynamic bodies resting inside conveyor zones. Call once per physics tick.
 */
export function stepArenaInteractiveProps(
  world: RAPIER.World,
  handles: ArenaInteractiveHandles,
): ArenaInteractiveState {
  const platePressed: Record<string, boolean> = {};
  const openGateIds = new Set<string>();

  for (const plate of handles.plates) {
    let hit = false;
    world.intersectionPairsWith(plate.sensor, (other) => {
      if (other.isSensor()) return;
      const parent = other.parent();
      if (parent && parent.isDynamic() && !handles.gateBodyHandles.has(parent.handle)) {
        hit = true;
      }
    });
    platePressed[plate.spec.id] = hit;
    if (hit && plate.spec.linkedGateId) {
      openGateIds.add(plate.spec.linkedGateId);
    }
  }

  const gateAnglesRad: Record<string, number> = {};
  for (const gate of handles.gates) {
    const relAngle = wrapAngleRad(bodyYawRad(gate.leafBody) - gate.closedYaw);
    gateAnglesRad[gate.spec.id] = relAngle;

    if (openGateIds.has(gate.spec.id)) {
      const target = gate.spec.openAngleRad ?? Math.PI / 2;
      gate.joint.configureMotorPosition(target, 65, 10);
      gate.leafBody.wakeUp();
    } else if (gate.spec.springReturn) {
      gate.joint.configureMotorPosition(0, 14, 4);
    } else {
      gate.joint.configureMotorVelocity(0, 0.3);
    }
  }

  if (handles.conveyors.length > 0) {
    world.bodies.forEach((body) => {
      if (!body.isDynamic() || handles.gateBodyHandles.has(body.handle)) return;
      const p = body.translation();
      if (p.y > 0.22 || p.y < -0.02) return;
      for (const conv of handles.conveyors) {
        if (
          Math.abs(p.x - conv.center[0]) <= conv.halfExtents[0] &&
          Math.abs(p.z - conv.center[1]) <= conv.halfExtents[1]
        ) {
          const lv = body.linvel();
          const blend = 0.22;
          body.setLinvel(
            {
              x: lv.x + (conv.velocity[0] - lv.x) * blend,
              y: lv.y,
              z: lv.z + (conv.velocity[1] - lv.z) * blend,
            },
            true,
          );
          break;
        }
      }
    });
  }

  return { platePressed, gateAnglesRad };
}

export function removeArenaInteractiveHandles(
  world: RAPIER.World,
  handles: ArenaInteractiveHandles,
) {
  if (!isWorldAlive(world)) return;
  for (const g of handles.gates) {
    world.removeImpulseJoint(g.joint, true);
    world.removeRigidBody(g.leafBody);
    world.removeRigidBody(g.postBody);
  }
  for (const p of handles.plates) {
    world.removeRigidBody(p.body);
  }
  for (const cb of handles.conveyorBodies) {
    world.removeRigidBody(cb);
  }
}

interface ArenaInteractivePropsComponentProps {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  gates?: ArenaHingedGate[];
  plates?: ArenaPressurePlate[];
  conveyors?: ArenaConveyorZone[];
  resetCounter: number;
}

export function ArenaInteractiveProps({
  rapier,
  world,
  gates = [],
  plates = [],
  conveyors = [],
  resetCounter,
}: ArenaInteractivePropsComponentProps) {
  const handlesRef = useRef<ArenaInteractiveHandles | null>(null);
  const leafMeshRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const plateMeshRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const plateMatRefs = useRef<Record<string, THREE.MeshStandardMaterial | null>>({});

  const structureKey = useMemo(
    () => JSON.stringify({ gates, plates, conveyors }),
    [gates, plates, conveyors],
  );

  useEffect(() => {
    const handles = createArenaInteractiveHandles(rapier, world, { gates, plates, conveyors });
    handlesRef.current = handles;
    return () => {
      removeArenaInteractiveHandles(world, handles);
      handlesRef.current = null;
    };
  }, [rapier, world, structureKey, resetCounter]);

  useFrame(() => {
    const handles = handlesRef.current;
    if (!handles || !isWorldAlive(world)) return;

    const state = stepArenaInteractiveProps(world, handles);

    for (const g of handles.gates) {
      const mesh = leafMeshRefs.current[g.spec.id];
      if (!mesh) continue;
      const p = g.leafBody.translation();
      const r = g.leafBody.rotation();
      mesh.position.set(p.x, p.y, p.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    for (const p of handles.plates) {
      const pressed = Boolean(state.platePressed[p.spec.id]);
      const mesh = plateMeshRefs.current[p.spec.id];
      if (mesh) {
        mesh.position.y = pressed ? 0.003 : 0.01;
      }
      const mat = plateMatRefs.current[p.spec.id];
      if (mat) {
        mat.color.set(pressed ? '#22c55e' : p.spec.color);
        mat.emissive.set(pressed ? '#16a34a' : '#000000');
        mat.emissiveIntensity = pressed ? 0.85 : 0;
      }
    }
  });

  return (
    <group>
      {/* Hinged Gates */}
      {gates.map((g) => {
        const thickness = g.thickness ?? 0.03;
        const postRadius = Math.max(0.02, thickness * 0.7);
        return (
          <group key={g.id}>
            <mesh
              position={[g.pivot[0], g.pivot[1] + g.height / 2, g.pivot[2]]}
              castShadow
              receiveShadow
            >
              <cylinderGeometry args={[postRadius, postRadius * 1.1, g.height + 0.02, 16]} />
              <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.35} />
            </mesh>
            <mesh
              ref={(el) => {
                leafMeshRefs.current[g.id] = el;
              }}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[g.width, g.height, thickness]} />
              <meshStandardMaterial color={g.color} roughness={0.4} metalness={0.2} />
            </mesh>
          </group>
        );
      })}

      {/* Pressure Plates */}
      {plates.map((p) => (
        <group key={p.id}>
          <mesh position={[p.position[0], 0.002, p.position[1]]} receiveShadow>
            <boxGeometry args={[p.halfExtents[0] * 2 + 0.02, 0.004, p.halfExtents[1] * 2 + 0.02]} />
            <meshStandardMaterial color="#1e293b" roughness={0.7} />
          </mesh>
          <mesh
            ref={(el) => {
              plateMeshRefs.current[p.id] = el;
            }}
            position={[p.position[0], 0.01, p.position[1]]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[p.halfExtents[0] * 2, 0.014, p.halfExtents[1] * 2]} />
            <meshStandardMaterial
              ref={(m) => {
                plateMatRefs.current[p.id] = m;
              }}
              color={p.color}
              roughness={0.35}
            />
          </mesh>
        </group>
      ))}

      {/* Conveyor Belt Zones */}
      {conveyors.map((c) => {
        const dirYaw = Math.atan2(c.velocity[0], c.velocity[1]);
        return (
          <group key={c.id} position={[c.center[0], 0.002, c.center[1]]}>
            <mesh receiveShadow>
              <boxGeometry args={[c.halfExtents[0] * 2, 0.004, c.halfExtents[1] * 2]} />
              <meshStandardMaterial color={c.color} roughness={0.8} metalness={0.2} />
            </mesh>
            {/* Directional flow arrow */}
            <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, -dirYaw]}>
              <coneGeometry args={[Math.min(c.halfExtents[0], c.halfExtents[1]) * 0.45, Math.min(c.halfExtents[0], c.halfExtents[1]) * 0.9, 3]} />
              <meshStandardMaterial color="#facc15" emissive="#ca8a04" emissiveIntensity={0.35} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
