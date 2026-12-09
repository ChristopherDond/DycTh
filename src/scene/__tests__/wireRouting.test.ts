import { describe, expect, it } from 'vitest';
import type { PlacedComponent } from '../../catalog/components';
import {
  computeComponentAABBs,
  computeRouteLengthMm,
  computeWireRoute,
  segmentIntersectsRectXZ,
} from '../wireRouting';

describe('3D smart wire routing (E8)', () => {
  it('elevates curved wire routes cleanly above intermediate tall component AABBs', () => {
    const tallArm: PlacedComponent = {
      id: 'arm1',
      type: 'robot_arm_3dof', // height = 0.085m
      label: 'Arm',
      position: [0, 0, 0],
      rotationY: 0,
    };
    const obstacles = computeComponentAABBs([tallArm]);
    expect(segmentIntersectsRectXZ(-0.1, 0, 0.1, 0, obstacles[0])).toBe(true);

    const route = computeWireRoute([-0.1, 0.01, 0], [0.1, 0.01, 0], obstacles, 'curved');
    const peakY = Math.max(...route.map((p) => p[1]));
    expect(peakY).toBeGreaterThan(obstacles[0].maxY + 0.01);
    expect(computeRouteLengthMm(route)).toBeGreaterThan(200);
  });

  it('generates orthogonal 90-degree Manhattan segments in XZ and clears obstacles', () => {
    const stepper: PlacedComponent = {
      id: 'nema1',
      type: 'stepper_nema17', // height = 0.042m
      label: 'NEMA 17',
      position: [0, 0, 0],
      rotationY: Math.PI / 4,
    };
    const obstacles = computeComponentAABBs([stepper]);
    const route = computeWireRoute([-0.08, 0.008, -0.05], [0.08, 0.008, 0.05], obstacles, 'orthogonal');
    expect(route).toHaveLength(6);

    // Every horizontal segment (indices 1->2, 2->3, 3->4) must be axis-aligned in XZ (dx=0 or dz=0)
    for (let i = 1; i <= 3; i++) {
      const dx = Math.abs(route[i + 1][0] - route[i][0]);
      const dz = Math.abs(route[i + 1][2] - route[i][2]);
      expect(dx < 1e-6 || dz < 1e-6).toBe(true);
    }
    expect(computeRouteLengthMm(route)).toBeGreaterThan(150);
  });
});
