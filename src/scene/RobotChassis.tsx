import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PlacedComponent } from '../catalog/components';
import type { SimBridge } from '../sim/simBridge';
import { ArenaMode, isWorldAlive } from './PhysicsWorld';
import { sampleTrackReflectance } from './lineTrack';
import { getHcsr04Texture, getUnoSilkTexture } from './parts/pcbTextures';

interface RobotChassisProps {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  bridge: SimBridge;
  components: PlacedComponent[];
  resetCounter: number;
  arenaMode: ArenaMode;
}

const MAX_WHEEL_OMEGA = 10; // rad/s (~0.45 m/s with 0.045m wheel radius)
const MOTOR_DAMPING = 200; // AccelerationBased velocity gain
const RAY_MAX_M = 4.0;

export function RobotChassis({
  rapier,
  world,
  bridge,
  components,
  resetCounter,
  arenaMode,
}: RobotChassisProps) {
  const chassisMeshRef = useRef<THREE.Group>(null);
  const leftWheelMeshRef = useRef<THREE.Group>(null);
  const rightWheelMeshRef = useRef<THREE.Group>(null);
  const led13MeshRef = useRef<THREE.MeshStandardMaterial>(null);
  const irLeftMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const irRightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const rayLineRef = useRef<THREE.Line>(null);

  const bodiesRef = useRef<{
    chassis: RAPIER.RigidBody;
    leftWheel: RAPIER.RigidBody;
    rightWheel: RAPIER.RigidBody;
    leftJoint: RAPIER.RevoluteImpulseJoint;
    rightJoint: RAPIER.RevoluteImpulseJoint;
  } | null>(null);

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
        const { chassis, leftWheel, rightWheel, leftJoint, rightJoint } = bodiesRef.current;
        world.removeImpulseJoint(leftJoint, true);
        world.removeImpulseJoint(rightJoint, true);
        world.removeRigidBody(leftWheel);
        world.removeRigidBody(rightWheel);
        world.removeRigidBody(chassis);
      }
      bodiesRef.current = null;
    };

    cleanup();

    const startY = 0.052;
    const chassis = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(0, startY, 0)
        .setLinearDamping(0.6)
        .setAngularDamping(1.2),
    );
    world.createCollider(
      rapier.ColliderDesc.cuboid(0.10, 0.025, 0.13)
        .setMass(0.6)
        .setFriction(0.2)
        .setRestitution(0),
      chassis,
    );
    // Low-friction rear caster ball aligned level with wheel bottoms (y - 0.050)
    world.createCollider(
      rapier.ColliderDesc.ball(0.022)
        .setTranslation(0, -0.028, -0.10)
        .setMass(0.05)
        .setFriction(0.01)
        .setRestitution(0),
      chassis,
    );

    const makeWheel = (xOffset: number) => {
      // Keep wheel RigidBody unrotated so joint local axis {1,0,0} matches chassis {1,0,0}
      const wheel = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(xOffset, startY - 0.005, 0.03)
          .setAngularDamping(0.5),
      );
      world.createCollider(
        rapier.ColliderDesc.cylinder(0.014, 0.045)
          .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
          .setMass(0.15)
          .setFriction(1.5)
          .setRestitution(0),
        wheel,
      );
      const joint = world.createImpulseJoint(
        rapier.JointData.revolute(
          { x: xOffset, y: -0.005, z: 0.03 },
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

    const left = makeWheel(-0.12);
    const right = makeWheel(0.12);

    bodiesRef.current = {
      chassis,
      leftWheel: left.wheel,
      rightWheel: right.wheel,
      leftJoint: left.joint,
      rightJoint: right.joint,
    };

    return cleanup;
  }, [rapier, world, resetCounter]);

  const tmpPos = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpForward = useMemo(() => new THREE.Vector3(), []);
  const tmpOrigin = useMemo(() => new THREE.Vector3(), []);
  const tmpIrLeft = useMemo(() => new THREE.Vector3(), []);
  const tmpIrRight = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const bodies = bodiesRef.current;
    if (!bodies || !isWorldAlive(world)) return;

    const { chassis, leftWheel, rightWheel, leftJoint, rightJoint } = bodies;

    // 1. Apply motor targets from latest solved H-bridge state
    if (bridge.running && !bridge.latestSnapshot.halted) {
      const cmd = bridge.latestSnapshot.motors;
      leftJoint.configureMotorVelocity(cmd.left * MAX_WHEEL_OMEGA, MOTOR_DAMPING);
      rightJoint.configureMotorVelocity(cmd.right * MAX_WHEEL_OMEGA, MOTOR_DAMPING);
      world.timestep = (1 / 60) * bridge.timeScale;
      world.step();
    } else {
      leftJoint.configureMotorVelocity(0, 0);
      rightJoint.configureMotorVelocity(0, 0);
    }

    // 2. Sync Three.js meshes from Rapier transforms
    const cPos = chassis.translation();
    const cRot = chassis.rotation();
    tmpPos.set(cPos.x, cPos.y, cPos.z);
    tmpQuat.set(cRot.x, cRot.y, cRot.z, cRot.w);

    if (chassisMeshRef.current) {
      chassisMeshRef.current.position.copy(tmpPos);
      chassisMeshRef.current.quaternion.copy(tmpQuat);
    }

    if (leftWheelMeshRef.current) {
      const p = leftWheel.translation();
      const r = leftWheel.rotation();
      leftWheelMeshRef.current.position.set(p.x, p.y, p.z);
      leftWheelMeshRef.current.quaternion.set(r.x, r.y, r.z, r.w);
    }

    if (rightWheelMeshRef.current) {
      const p = rightWheel.translation();
      const r = rightWheel.rotation();
      rightWheelMeshRef.current.position.set(p.x, p.y, p.z);
      rightWheelMeshRef.current.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // 3. Cast HC-SR04 ultrasonic ray from front of chassis (+Z local)
    tmpForward.set(0, 0, 1).applyQuaternion(tmpQuat).normalize();
    tmpOrigin.set(0, 0.02, 0.145).applyQuaternion(tmpQuat).add(tmpPos);

    const ray = new rapier.Ray(
      { x: tmpOrigin.x, y: tmpOrigin.y, z: tmpOrigin.z },
      { x: tmpForward.x, y: tmpForward.y, z: tmpForward.z },
    );
    const hit = world.castRay(ray, RAY_MAX_M, true, undefined, undefined, undefined, chassis);
    const distanceM = hit ? hit.timeOfImpact : null;
    const visualDist = distanceM ?? RAY_MAX_M;

    // Update debug ray line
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

    // Update LED D13 / GP25 / G2 visual on the robot board
    if (led13MeshRef.current) {
      const mcuOut = Object.values(bridge.latestSnapshot.mcuOutputs)[0];
      const on = Boolean(mcuOut?.D13?.high || mcuOut?.GP25?.high || mcuOut?.G2?.high);
      led13MeshRef.current.emissive.setHex(on ? 0xf59e0b : 0x000000);
      led13MeshRef.current.color.setHex(on ? 0xfbbf24 : 0x78350f);
    }

    // 4. Sample front IR sensors (only active on line-track arena)
    let irLeft = 1.0;
    let irRight = 1.0;
    if (arenaMode === 'line-track') {
      tmpIrLeft.set(-0.048, 0, 0.135).applyQuaternion(tmpQuat).add(tmpPos);
      tmpIrRight.set(0.048, 0, 0.135).applyQuaternion(tmpQuat).add(tmpPos);
      irLeft = sampleTrackReflectance(tmpIrLeft.x, tmpIrLeft.z);
      irRight = sampleTrackReflectance(tmpIrRight.x, tmpIrRight.z);
    }

    if (irLeftMatRef.current) {
      irLeftMatRef.current.emissive.setHex(irLeft < 0.5 ? 0xef4444 : 0x000000);
    }
    if (irRightMatRef.current) {
      irRightMatRef.current.emissive.setHex(irRight < 0.5 ? 0xef4444 : 0x000000);
    }

    // 5. Map physical readings to dynamic sensor IDs & advance MCUs in Web Worker
    const distancesBySensorId: Record<string, number | null> = {};
    for (const c of components) {
      if (c.type === 'hcsr04') distancesBySensorId[c.id] = distanceM;
    }

    const irSensors = components.filter((c) => c.type === 'ir_sensor');
    const irBlackBySensorId: Record<string, boolean> = {};
    if (irSensors[0]) irBlackBySensorId[irSensors[0].id] = irLeft < 0.5;
    if (irSensors[1]) irBlackBySensorId[irSensors[1].id] = irRight < 0.5;

    bridge.stepFrame(delta, distancesBySensorId, irBlackBySensorId);
  });

  return (
    <group>
      {/* Chassis */}
      <group ref={chassisMeshRef}>
        <RoundedBox args={[0.20, 0.044, 0.26]} radius={0.006} smoothness={3} castShadow receiveShadow>
          <meshPhysicalMaterial color="#1e293b" roughness={0.28} clearcoat={0.75} metalness={0.15} />
        </RoundedBox>
        {/* Virtual Arduino Uno board on top */}
        <RoundedBox args={[0.072, 0.010, 0.095]} radius={0.002} smoothness={2} position={[0, 0.028, -0.02]} castShadow>
          <meshStandardMaterial map={getUnoSilkTexture()} roughness={0.35} />
        </RoundedBox>
        {/* L298N Red Driver Heatsink */}
        <mesh position={[0, 0.029, -0.085]} castShadow>
          <boxGeometry args={[0.045, 0.014, 0.036]} />
          <meshStandardMaterial color="#dc2626" roughness={0.35} />
        </mesh>
        {/* LED D13 */}
        <mesh position={[0.02, 0.036, 0.0]}>
          <sphereGeometry args={[0.007, 12, 12]} />
          <meshStandardMaterial ref={led13MeshRef} color="#78350f" emissive="#000000" />
        </mesh>
        {/* HC-SR04 front ultrasonic module */}
        <RoundedBox args={[0.092, 0.036, 0.014]} radius={0.002} smoothness={2} position={[0, 0.02, 0.135]} castShadow>
          <meshStandardMaterial map={getHcsr04Texture()} roughness={0.35} />
        </RoundedBox>
        {[-0.022, 0.022].map((tx, i) => (
          <group key={i} position={[tx, 0.02, 0.145]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.014, 0.014, 0.014, 20]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
            </mesh>
            <mesh position={[0, 0, 0.0075]}>
              <circleGeometry args={[0.0105, 16]} />
              <meshStandardMaterial color="#1e293b" roughness={0.7} />
            </mesh>
          </group>
        ))}
        {/* Rear caster ball */}
        <mesh position={[0, -0.028, -0.10]}>
          <sphereGeometry args={[0.022, 12, 12]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
        </mesh>
        {/* Front IR sensors (A0 / A1) */}
        <mesh position={[-0.048, -0.015, 0.135]}>
          <boxGeometry args={[0.016, 0.012, 0.018]} />
          <meshStandardMaterial ref={irLeftMatRef} color="#334155" emissive="#000000" />
        </mesh>
        <mesh position={[0.048, -0.015, 0.135]}>
          <boxGeometry args={[0.016, 0.012, 0.018]} />
          <meshStandardMaterial ref={irRightMatRef} color="#334155" emissive="#000000" />
        </mesh>
      </group>

      {/* Left Wheel */}
      <group ref={leftWheelMeshRef}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 0.028, 28]} />
          <meshStandardMaterial color="#0f172a" roughness={0.85} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.026, 0.026, 0.029, 20]} />
          <meshStandardMaterial color="#eab308" roughness={0.35} />
        </mesh>
        <mesh position={[-0.015, 0.020, 0]} rotation={[0, 0, Math.PI / 2]}>
          <boxGeometry args={[0.016, 0.002, 0.006]} />
          <meshBasicMaterial color="#0f172a" />
        </mesh>
      </group>

      {/* Right Wheel */}
      <group ref={rightWheelMeshRef}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 0.028, 28]} />
          <meshStandardMaterial color="#0f172a" roughness={0.85} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.026, 0.026, 0.029, 20]} />
          <meshStandardMaterial color="#eab308" roughness={0.35} />
        </mesh>
        <mesh position={[0.015, 0.020, 0]} rotation={[0, 0, Math.PI / 2]}>
          <boxGeometry args={[0.016, 0.002, 0.006]} />
          <meshBasicMaterial color="#0f172a" />
        </mesh>
      </group>

      {/* Ultrasonic Debug Ray */}
      <primitive object={rayLine} ref={rayLineRef} />
    </group>
  );
}
