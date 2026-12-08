import { describe, expect, it } from 'vitest';
import { createArenaWorld, initRapier } from '../PhysicsWorld';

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
