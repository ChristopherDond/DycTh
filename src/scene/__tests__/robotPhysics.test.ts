import { describe, expect, it } from 'vitest';
import { STARTER_PROJECTS } from '../../projects/projectStore';
import { solveCircuit } from '../../sim/circuitSolver';
import { computeDcMotorDrive } from '../../sim/hbridge';
import { sampleQuadratureEncoder } from '../../sim/stepper';
import {
  ARENA_RAMPS,
  createArenaWorld,
  createDefaultArenaConfig,
  getTerrainZoneAt,
  initRapier,
} from '../PhysicsWorld';
import { computeRadarRayLocal, createChassisPhysics, resolveMountedRobotHardware } from '../RobotChassis';

describe('Rapier3D differential robot physics', () => {
  it('rolls forward smoothly without jumping when both wheels are driven forward', async () => {
    const rapier = await initRapier();
    const world = createArenaWorld(rapier, 'line-track');

    const startY = 0.052;
    const chassis = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(0, startY, 0)
        .setLinearDamping(0.3)
        .setAngularDamping(0.6),
    );
    world.createCollider(
      rapier.ColliderDesc.cuboid(0.10, 0.025, 0.13)
        .setMass(0.6)
        .setFriction(0.2)
        .setRestitution(0),
      chassis,
    );
    world.createCollider(
      rapier.ColliderDesc.ball(0.022)
        .setTranslation(0, -0.028, -0.10)
        .setMass(0.05)
        .setFriction(0.01)
        .setRestitution(0),
      chassis,
    );

    const makeWheel = (xOffset: number) => {
      const wheel = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic().setTranslation(xOffset, startY - 0.005, 0.03),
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
      ) as any;
      joint.setContactsEnabled(false);
      return { wheel, joint };
    };

    const left = makeWheel(-0.12);
    const right = makeWheel(0.12);

    let maxY = 0;
    left.joint.configureMotorModel(rapier.MotorModel.AccelerationBased);
    right.joint.configureMotorModel(rapier.MotorModel.AccelerationBased);
    for (let i = 0; i < 60; i++) {
      left.joint.configureMotorVelocity(10, 200);
      right.joint.configureMotorVelocity(10, 200);
      world.step();
      maxY = Math.max(maxY, chassis.translation().y);
    }

    const pos = chassis.translation();
    console.log('After 60 steps:', {
      pos,
      maxY,
      chassisRot: chassis.rotation(),
      wheelAngVel: left.wheel.angvel(),
      wheelRot: left.wheel.rotation(),
    });
    expect(pos.z).toBeGreaterThan(0.15);
    expect(maxY).toBeLessThan(0.07);
    world.free();
  });
});

describe('dynamic robot chassis hardware resolution', () => {
  it('mounts only powered sensors/servos wired in the project and enables radar when servo+hcsr04 coexist', () => {
    const obsProj = STARTER_PROJECTS.find((p) => p.id === 'uno-obstacle-robot')!;
    const obsSolved = solveCircuit(obsProj.components, obsProj.wires);
    const obsHw = resolveMountedRobotHardware(obsProj.components, obsSolved);
    expect(obsHw.mcu?.type).toBe('arduino_uno');
    expect(obsHw.sonars).toHaveLength(1);
    expect(obsHw.irs).toHaveLength(0);
    expect(obsHw.servos).toHaveLength(0);
    expect(obsHw.radarMode).toBe(false);

    const lineProj = STARTER_PROJECTS.find((p) => p.id === 'uno-line-robot')!;
    const lineSolved = solveCircuit(lineProj.components, lineProj.wires);
    const lineHw = resolveMountedRobotHardware(lineProj.components, lineSolved);
    expect(lineHw.sonars).toHaveLength(0);
    expect(lineHw.irs.map((i) => i.sensorId)).toEqual(['ir_l', 'ir_r']);

    const radarComps = [
      ...obsProj.components,
      { id: 'srv', type: 'servo' as const, label: 'Servo', position: [0, 0, 0] as [number, number, number], rotationY: 0 },
    ];
    const radarWires = [
      ...obsProj.wires,
      { id: 'ws1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'srv', toPinId: 'VCC', color: '#ef4444' },
      { id: 'ws2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'srv', toPinId: 'GND', color: '#111827' },
      { id: 'ws3', fromComponentId: 'uno', fromPinId: 'D11', toComponentId: 'srv', toPinId: 'SIG', color: '#eab308' },
    ];
    const radarSolved = solveCircuit(radarComps, radarWires);
    const radarHw = resolveMountedRobotHardware(radarComps, radarSolved);
    expect(radarHw.radarMode).toBe(true);

    const dir0 = computeRadarRayLocal(0);
    const dir90 = computeRadarRayLocal(90);
    const dir180 = computeRadarRayLocal(180);
    expect(dir0[0]).toBeCloseTo(-1, 5);
    expect(dir0[2]).toBeCloseTo(0, 5);
    expect(dir90[0]).toBeCloseTo(0, 5);
    expect(dir90[2]).toBeCloseTo(1, 5);
    expect(dir180[0]).toBeCloseTo(1, 5);
    expect(dir180[2]).toBeCloseTo(0, 5);
  });
});

describe('arena terrains, 3D ramps & DC voltage/load torque curve', () => {
  it('resolves asphalt, grass, and ice terrain zones cleanly', () => {
    expect(getTerrainZoneAt(0, 0.2)?.kind).toBe('asphalt');
    expect(getTerrainZoneAt(1.55, -0.95)?.kind).toBe('grass');
    expect(getTerrainZoneAt(-1.45, -1.45)?.kind).toBe('ice');
    expect(getTerrainZoneAt(2.4, 2.4)).toBeNull();
  });

  it('climbs the 10-degree 3D ramp in obstacles mode and slows down under 3.3V / heavy load', async () => {
    const rapier = await initRapier();
    expect(ARENA_RAMPS.length).toBeGreaterThanOrEqual(2);

    const runRampTest = (supplyVoltage: number, payloadMassKg: number) => {
      const world = createArenaWorld(rapier, 'obstacles');
      const startY = 0.052;
      const startX = -1.45;
      const startZ = -0.10;
      const chassis = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(startX, startY, startZ)
          .setLinearDamping(0.6)
          .setAngularDamping(1.2),
      );
      world.createCollider(
        rapier.ColliderDesc.cuboid(0.10, 0.025, 0.13)
          .setMass(0.6 + payloadMassKg)
          .setFriction(0.2)
          .setRestitution(0),
        chassis,
      );
      world.createCollider(
        rapier.ColliderDesc.ball(0.022)
          .setTranslation(0, -0.028, -0.10)
          .setMass(0.05)
          .setFriction(0.01)
          .setRestitution(0),
        chassis,
      );
      const makeWheel = (xOff: number) => {
        const wheel = world.createRigidBody(
          rapier.RigidBodyDesc.dynamic().setTranslation(startX + xOff, startY - 0.005, startZ + 0.03),
        );
        world.createCollider(
          rapier.ColliderDesc.cylinder(0.014, 0.045)
            .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
            .setMass(0.15)
            .setFriction(1.5)
            .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
            .setRestitution(0),
          wheel,
        );
        const joint = world.createImpulseJoint(
          rapier.JointData.revolute({ x: xOff, y: -0.005, z: 0.03 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
          chassis,
          wheel,
          true,
        ) as any;
        joint.setContactsEnabled(false);
        joint.configureMotorModel(rapier.MotorModel.AccelerationBased);
        return joint;
      };
      const lj = makeWheel(-0.12);
      const rj = makeWheel(0.12);

      const drive = computeDcMotorDrive(1.0, supplyVoltage, 0.95 + payloadMassKg, 1.0);
      let maxY = 0;
      for (let i = 0; i < 150; i++) {
        lj.configureMotorVelocity(drive.targetOmega, drive.dampingFactor);
        rj.configureMotorVelocity(drive.targetOmega, drive.dampingFactor);
        world.step();
        maxY = Math.max(maxY, chassis.translation().y);
      }
      const endZ = chassis.translation().z;
      world.free();
      return { maxY, endZ };
    };

    const nominal = runRampTest(5.0, 0);
    const loaded33 = runRampTest(3.3, 1.0);

    // On 5V, robot climbs onto ~0.104m plateau (chassis center y ~ 0.15m)
    expect(nominal.maxY).toBeGreaterThan(0.13);
    // At 3.3V with 1kg payload, robot covers noticeably less distance up the ramp
    expect(loaded33.endZ).toBeLessThan(nominal.endZ * 0.75);
  });

  it('produces lower traction / longer slide on ice than on asphalt', async () => {
    const rapier = await initRapier();

    const coastOnZone = (x: number, z: number) => {
      const world = createArenaWorld(rapier, 'obstacles');
      const zone = getTerrainZoneAt(x, z)!;
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic().setTranslation(x, 0.052, z).setLinearDamping(zone.linearDamping),
      );
      world.createCollider(
        rapier.ColliderDesc.cuboid(0.08, 0.05, 0.08)
          .setMass(0.8)
          .setFriction(1.0)
          .setFrictionCombineRule(rapier.CoefficientCombineRule.Min),
        body,
      );
      body.setLinvel({ x: 0, y: 0, z: 0.6 }, true);
      for (let i = 0; i < 60; i++) world.step();
      const dz = body.translation().z - z;
      world.free();
      return dz;
    };

    const iceSlide = coastOnZone(-1.45, -1.45);
    const asphaltSlide = coastOnZone(0, 0.0);
    expect(iceSlide).toBeGreaterThan(asphaltSlide * 2.5);
  });

  it('drives 4WD and tracked chassis smoothly without NaN, generates wheel encoder ticks, and supports custom arenaConfig (E7)', async () => {
    const rapier = await initRapier();
    const customArena = createDefaultArenaConfig();
    customArena.obstacles = customArena.obstacles.filter((o) => o.id.startsWith('wall-'));

    for (const driveMode of ['4wd', 'tracked'] as const) {
      const world = createArenaWorld(rapier, 'obstacles', customArena);
      const bodies = createChassisPhysics(rapier, world, { drive: driveMode });
      expect(bodies.leftWheels).toHaveLength(2);
      expect(bodies.rightWheels).toHaveLength(2);

      let leftAngle = 0;
      const dt = 1 / 60;
      for (let i = 0; i < 60; i++) {
        for (const lj of bodies.leftJoints) lj.configureMotorVelocity(10, 200);
        for (const rj of bodies.rightJoints) rj.configureMotorVelocity(10, 200);
        world.step();
        leftAngle += bodies.leftWheels[0].angvel().x * dt;
      }

      const pos = bodies.chassis.translation();
      expect(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)).toBe(true);
      expect(pos.z).toBeGreaterThan(0.15);

      const enc = sampleQuadratureEncoder(leftAngle);
      expect(Math.abs(enc.ticks)).toBeGreaterThan(5);
      world.free();
    }
  });
});
