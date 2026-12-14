export type AssemblyLinkShape = 'box' | 'cylinder' | 'sphere';
export type AssemblyJointKind = 'fixed' | 'revolute' | 'prismatic';
export type AssemblyActuatorKind = 'none' | 'servo' | 'stepper' | 'motor_left' | 'motor_right';
export type AssemblySnapFace = 'top' | 'front' | 'rear' | 'left' | 'right';

export interface AssemblyLinkSpec {
  id: string;
  label: string;
  shape: AssemblyLinkShape;
  /** Half-extents [hx, hy, hz] for box; [radius, halfHeight, radius] for cylinder; [radius, radius, radius] for sphere */
  halfExtents: [number, number, number];
  mass: number;
  friction?: number;
  color: string;
  fixed?: boolean;
}

export interface AssemblyJointSpec {
  id: string;
  label: string;
  kind: AssemblyJointKind;
  parentLinkId: string;
  childLinkId: string;
  parentAnchor: [number, number, number];
  childAnchor: [number, number, number];
  axis: [number, number, number];
  limits?: [number, number];
  actuatorKind?: AssemblyActuatorKind;
  actuatorComponentId?: string;
  maxSpeed?: number;
  /** Optional gearbox reduction ratio N:1 for DC motor joints (normalized at 48:1). */
  gearRatio?: number;
  travelM?: number;
  stiffness?: number;
  damping?: number;
}

export interface RobotAssemblySpec {
  id: string;
  name: string;
  origin: [number, number, number];
  links: AssemblyLinkSpec[];
  joints: AssemblyJointSpec[];
}

export interface AssemblyValidationResult {
  ok: boolean;
  errors: string[];
}

/** Validates link/joint ID uniqueness, valid references, and acyclicity. */
export function validateAssemblyGraph(spec: RobotAssemblySpec): AssemblyValidationResult {
  const errors: string[] = [];
  const linkIds = new Set<string>();
  for (const l of spec.links) {
    if (linkIds.has(l.id)) errors.push(`Duplicate link id "${l.id}"`);
    linkIds.add(l.id);
  }
  const childCount = new Map<string, number>();
  const childrenByParent = new Map<string, string[]>();
  const jointIds = new Set<string>();

  for (const j of spec.joints) {
    if (jointIds.has(j.id)) errors.push(`Duplicate joint id "${j.id}"`);
    jointIds.add(j.id);
    if (!linkIds.has(j.parentLinkId)) errors.push(`Joint "${j.id}" references missing parent "${j.parentLinkId}"`);
    if (!linkIds.has(j.childLinkId)) errors.push(`Joint "${j.id}" references missing child "${j.childLinkId}"`);
    if (j.parentLinkId === j.childLinkId) errors.push(`Joint "${j.id}" cannot connect "${j.parentLinkId}" to itself`);
    childCount.set(j.childLinkId, (childCount.get(j.childLinkId) ?? 0) + 1);
    const list = childrenByParent.get(j.parentLinkId) ?? [];
    list.push(j.childLinkId);
    childrenByParent.set(j.parentLinkId, list);
  }

  for (const [cid, count] of childCount.entries()) {
    if (count > 1) errors.push(`Link "${cid}" has multiple parent joints`);
  }

  // Detect cycles via Kahn's topological traversal
  const inDeg = new Map<string, number>();
  for (const id of linkIds) inDeg.set(id, childCount.get(id) ?? 0);
  const queue = Array.from(linkIds).filter((id) => (inDeg.get(id) ?? 0) === 0);
  let visited = 0;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    visited++;
    for (const nxt of childrenByParent.get(cur) ?? []) {
      const nextDeg = (inDeg.get(nxt) ?? 1) - 1;
      inDeg.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }
  if (visited < linkIds.size) {
    errors.push('Assembly joint graph contains a cycle');
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Computes zero-stress initial world positions for every link in the assembly tree
 * starting from root links placed at `spec.origin`.
 */
export function computeAssemblyLinkPositions(
  spec: RobotAssemblySpec,
): Map<string, [number, number, number]> {
  const positions = new Map<string, [number, number, number]>();
  const childIds = new Set(spec.joints.map((j) => j.childLinkId));
  const jointsByParent = new Map<string, AssemblyJointSpec[]>();
  for (const j of spec.joints) {
    const list = jointsByParent.get(j.parentLinkId) ?? [];
    list.push(j);
    jointsByParent.set(j.parentLinkId, list);
  }

  const queue: string[] = [];
  for (const link of spec.links) {
    if (!childIds.has(link.id)) {
      positions.set(link.id, [
        spec.origin[0],
        spec.origin[1] + link.halfExtents[1],
        spec.origin[2],
      ]);
      queue.push(link.id);
    }
  }

  while (queue.length > 0) {
    const pid = queue.shift()!;
    const pPos = positions.get(pid);
    if (!pPos) continue;
    for (const j of jointsByParent.get(pid) ?? []) {
      if (positions.has(j.childLinkId)) continue;
      positions.set(j.childLinkId, [
        pPos[0] + j.parentAnchor[0] - j.childAnchor[0],
        pPos[1] + j.parentAnchor[1] - j.childAnchor[1],
        pPos[2] + j.parentAnchor[2] - j.childAnchor[2],
      ]);
      queue.push(j.childLinkId);
    }
  }

  // Fallback for any disconnected/cyclic link
  for (const link of spec.links) {
    if (!positions.has(link.id)) {
      positions.set(link.id, [spec.origin[0], spec.origin[1] + link.halfExtents[1], spec.origin[2]]);
    }
  }
  return positions;
}

/** Slot-snap helper: attaches a new child link onto a face of an existing parent link. */
export function addChildLinkToAssembly(
  spec: RobotAssemblySpec,
  parentLinkId: string,
  face: AssemblySnapFace,
  jointKind: AssemblyJointKind,
  opts: {
    linkId?: string;
    jointId?: string;
    label?: string;
    color?: string;
    actuatorKind?: AssemblyActuatorKind;
    actuatorComponentId?: string;
  } = {},
): RobotAssemblySpec {
  const parent = spec.links.find((l) => l.id === parentLinkId);
  if (!parent) return spec;

  const idx = spec.links.length + 1;
  const linkId = opts.linkId ?? `link-${idx}`;
  const jointId = opts.jointId ?? `joint-${idx}`;
  const half: [number, number, number] =
    face === 'top' ? [0.018, 0.055, 0.018] : [0.02, 0.018, 0.055];

  const [phx, phy, phz] = parent.halfExtents;
  const [chx, chy, chz] = half;

  let parentAnchor: [number, number, number];
  let childAnchor: [number, number, number];
  let axis: [number, number, number];

  switch (face) {
    case 'top':
      parentAnchor = [0, phy, 0];
      childAnchor = [0, -chy, 0];
      axis = jointKind === 'prismatic' ? [0, 1, 0] : [1, 0, 0];
      break;
    case 'front':
      parentAnchor = [0, 0, phz];
      childAnchor = [0, 0, -chz];
      axis = jointKind === 'prismatic' ? [0, 0, 1] : [1, 0, 0];
      break;
    case 'rear':
      parentAnchor = [0, 0, -phz];
      childAnchor = [0, 0, chz];
      axis = jointKind === 'prismatic' ? [0, 0, -1] : [1, 0, 0];
      break;
    case 'left':
      parentAnchor = [-phx, 0, 0];
      childAnchor = [chx, 0, 0];
      axis = jointKind === 'prismatic' ? [-1, 0, 0] : [0, 0, 1];
      break;
    case 'right':
      parentAnchor = [phx, 0, 0];
      childAnchor = [-chx, 0, 0];
      axis = jointKind === 'prismatic' ? [1, 0, 0] : [0, 0, 1];
      break;
  }

  const newLink: AssemblyLinkSpec = {
    id: linkId,
    label: opts.label ?? `Elo ${idx}`,
    shape: 'box',
    halfExtents: half,
    mass: 0.12,
    friction: 0.9,
    color: opts.color ?? '#38bdf8',
  };

  const newJoint: AssemblyJointSpec = {
    id: jointId,
    label: `${parent.label} → ${newLink.label}`,
    kind: jointKind,
    parentLinkId,
    childLinkId: linkId,
    parentAnchor,
    childAnchor,
    axis,
    ...(jointKind === 'prismatic'
      ? { limits: [0, 0.14], travelM: 0.12 }
      : jointKind === 'revolute'
        ? { limits: [-Math.PI * 0.75, Math.PI * 0.75] }
        : {}),
    actuatorKind: opts.actuatorKind ?? (jointKind === 'fixed' ? 'none' : 'servo'),
    ...(opts.actuatorComponentId ? { actuatorComponentId: opts.actuatorComponentId } : {}),
  };

  return {
    ...spec,
    links: [...spec.links, newLink],
    joints: [...spec.joints, newJoint],
  };
}

/** Removes a link and any descendant links/joints from the assembly tree. */
export function removeLinkFromAssembly(
  spec: RobotAssemblySpec,
  linkId: string,
): RobotAssemblySpec {
  const toRemove = new Set<string>([linkId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const j of spec.joints) {
      if (toRemove.has(j.parentLinkId) && !toRemove.has(j.childLinkId)) {
        toRemove.add(j.childLinkId);
        expanded = true;
      }
    }
  }
  return {
    ...spec,
    links: spec.links.filter((l) => !toRemove.has(l.id)),
    joints: spec.joints.filter((j) => !toRemove.has(j.parentLinkId) && !toRemove.has(j.childLinkId)),
  };
}

/** Clamps a servo/joint angle (degrees) to optional [minDeg, maxDeg] limits. */
export function clampJointAngleDeg(angleDeg: number, limitsDeg?: [number, number]): number {
  const safe = Number.isFinite(angleDeg) ? angleDeg : 90;
  if (!limitsDeg) return Math.max(0, Math.min(180, safe));
  const lo = Math.min(limitsDeg[0], limitsDeg[1]);
  const hi = Math.max(limitsDeg[0], limitsDeg[1]);
  return Math.max(lo, Math.min(hi, safe));
}

/** Updates physical parameters (mass, wheel radius, friction, fixed) on a single assembly link. */
export function updateAssemblyLink(
  spec: RobotAssemblySpec,
  linkId: string,
  patch: {
    mass?: number;
    wheelRadiusM?: number;
    friction?: number;
    fixed?: boolean;
  },
): RobotAssemblySpec {
  return {
    ...spec,
    links: spec.links.map((link) => {
      if (link.id !== linkId) return link;
      let nextHalfExtents = link.halfExtents;
      if (patch.wheelRadiusM !== undefined && Number.isFinite(patch.wheelRadiusM)) {
        const r = Math.max(0.012, Math.min(0.25, patch.wheelRadiusM));
        nextHalfExtents =
          link.shape === 'sphere'
            ? [r, r, r]
            : link.shape === 'cylinder'
              ? [r, link.halfExtents[1], r]
              : [r, link.halfExtents[1], link.halfExtents[2]];
      }
      const nextMass =
        patch.mass !== undefined && Number.isFinite(patch.mass)
          ? Math.max(0.02, Math.min(20, patch.mass))
          : link.mass;
      const nextFriction =
        patch.friction !== undefined && Number.isFinite(patch.friction)
          ? Math.max(0, Math.min(10, patch.friction))
          : link.friction;
      return {
        ...link,
        mass: nextMass,
        halfExtents: nextHalfExtents,
        ...(nextFriction !== undefined ? { friction: nextFriction } : {}),
        ...(patch.fixed !== undefined ? { fixed: patch.fixed } : {}),
      };
    }),
  };
}

/** Updates physical parameters (limits, gear ratio, speed, actuator) on a single assembly joint. */
export function updateAssemblyJoint(
  spec: RobotAssemblySpec,
  jointId: string,
  patch: {
    limits?: [number, number] | undefined;
    gearRatio?: number;
    maxSpeed?: number;
    actuatorKind?: AssemblyActuatorKind;
    actuatorComponentId?: string;
  },
): RobotAssemblySpec {
  return {
    ...spec,
    joints: spec.joints.map((joint) => {
      if (joint.id !== jointId) return joint;
      const next: AssemblyJointSpec = { ...joint };
      if ('limits' in patch) {
        if (patch.limits) {
          const lo = Math.min(patch.limits[0], patch.limits[1]);
          const hi = Math.max(patch.limits[0], patch.limits[1]);
          next.limits = [lo, hi];
        } else {
          delete next.limits;
        }
      }
      if (patch.gearRatio !== undefined && Number.isFinite(patch.gearRatio)) {
        next.gearRatio = Math.max(1, Math.min(300, patch.gearRatio));
      }
      if (patch.maxSpeed !== undefined && Number.isFinite(patch.maxSpeed)) {
        next.maxSpeed = Math.max(0.5, Math.min(100, patch.maxSpeed));
      }
      if (patch.actuatorKind !== undefined) {
        next.actuatorKind = patch.actuatorKind;
      }
      if ('actuatorComponentId' in patch) {
        next.actuatorComponentId = patch.actuatorComponentId;
      }
      return next;
    }),
  };
}

export type AssemblyTemplateId =
  | 'empty-base'
  | 'linear-elevator'
  | 'arm-4dof'
  | 'quadruped-4servo'
  | 'pan-tilt-turret'
  | 'scissor-gripper'
  | 'rover-4wd-modular';

export function createAssemblyTemplate(
  template: AssemblyTemplateId,
  servoIds: string[] = [],
): RobotAssemblySpec {
  const s0 = servoIds[0];
  const s1 = servoIds[1] ?? s0;
  const s2 = servoIds[2] ?? s0;
  const s3 = servoIds[3] ?? s0;

  if (template === 'empty-base') {
    return {
      id: 'asm-base',
      name: 'Base Modular',
      origin: [0, 0, 0],
      links: [
        {
          id: 'base',
          label: 'Base',
          shape: 'box',
          halfExtents: [0.08, 0.02, 0.08],
          mass: 0.5,
          friction: 1.0,
          color: '#1e293b',
          fixed: true,
        },
      ],
      joints: [],
    };
  }

  if (template === 'linear-elevator') {
    return {
      id: 'asm-elevator',
      name: 'Elevador Linear',
      origin: [0.35, 0, 0.35],
      links: [
        {
          id: 'tower',
          label: 'Torre Fixa',
          shape: 'box',
          halfExtents: [0.035, 0.14, 0.035],
          mass: 1.0,
          friction: 0.9,
          color: '#334155',
          fixed: true,
        },
        {
          id: 'carriage',
          label: 'Plataforma Elevadora',
          shape: 'box',
          halfExtents: [0.075, 0.012, 0.075],
          mass: 0.18,
          friction: 1.2,
          color: '#f59e0b',
        },
      ],
      joints: [
        {
          id: 'j-lift',
          label: 'Elevação (Prismática)',
          kind: 'prismatic',
          parentLinkId: 'tower',
          childLinkId: 'carriage',
          parentAnchor: [0, -0.09, 0.08],
          childAnchor: [0, 0, -0.04],
          axis: [0, 1, 0],
          limits: [0, 0.22],
          travelM: 0.2,
          actuatorKind: 'servo',
          ...(s0 ? { actuatorComponentId: s0 } : {}),
          stiffness: 450,
          damping: 40,
        },
      ],
    };
  }

  if (template === 'arm-4dof') {
    return {
      id: 'asm-arm-4dof',
      name: 'Braço 4-DOF Modular',
      origin: [0.35, 0, 0.35],
      links: [
        { id: 'base', label: 'Base', shape: 'cylinder', halfExtents: [0.055, 0.02, 0.055], mass: 1.0, color: '#1e293b', fixed: true },
        { id: 'turret', label: 'Torre', shape: 'cylinder', halfExtents: [0.04, 0.018, 0.04], mass: 0.28, color: '#0284c7' },
        { id: 'upper', label: 'Ombro', shape: 'box', halfExtents: [0.014, 0.07, 0.014], mass: 0.16, color: '#f59e0b' },
        { id: 'fore', label: 'Antebraço', shape: 'box', halfExtents: [0.012, 0.06, 0.012], mass: 0.12, color: '#38bdf8' },
        { id: 'wrist', label: 'Punho', shape: 'box', halfExtents: [0.022, 0.025, 0.014], mass: 0.07, color: '#22c55e' },
      ],
      joints: [
        {
          id: 'j-base',
          label: 'Base (Yaw)',
          kind: 'revolute',
          parentLinkId: 'base',
          childLinkId: 'turret',
          parentAnchor: [0, 0.02, 0],
          childAnchor: [0, -0.018, 0],
          axis: [0, 1, 0],
          limits: [-Math.PI / 2, Math.PI / 2],
          actuatorKind: 'servo',
          ...(s0 ? { actuatorComponentId: s0 } : {}),
        },
        {
          id: 'j-shoulder',
          label: 'Ombro (Pitch)',
          kind: 'revolute',
          parentLinkId: 'turret',
          childLinkId: 'upper',
          parentAnchor: [0, 0.018, 0],
          childAnchor: [0, -0.07, 0],
          axis: [1, 0, 0],
          limits: [-Math.PI / 2, Math.PI / 2],
          actuatorKind: 'servo',
          ...(s1 ? { actuatorComponentId: s1 } : {}),
        },
        {
          id: 'j-elbow',
          label: 'Cotovelo (Pitch)',
          kind: 'revolute',
          parentLinkId: 'upper',
          childLinkId: 'fore',
          parentAnchor: [0, 0.07, 0],
          childAnchor: [0, -0.06, 0],
          axis: [1, 0, 0],
          limits: [-Math.PI / 2, Math.PI / 2],
          actuatorKind: 'servo',
          ...(s2 ? { actuatorComponentId: s2 } : {}),
        },
        {
          id: 'j-wrist',
          label: 'Punho (Pitch)',
          kind: 'revolute',
          parentLinkId: 'fore',
          childLinkId: 'wrist',
          parentAnchor: [0, 0.06, 0],
          childAnchor: [0, -0.025, 0],
          axis: [1, 0, 0],
          limits: [-Math.PI / 2, Math.PI / 2],
          actuatorKind: 'servo',
          ...(s3 ? { actuatorComponentId: s3 } : {}),
        },
      ],
    };
  }

  if (template === 'pan-tilt-turret') {
    return {
      id: 'asm-pan-tilt',
      name: 'Torre Pan-Tilt 2× Servo',
      origin: [0.35, 0, 0.35],
      links: [
        { id: 'base', label: 'Base Fixa', shape: 'cylinder', halfExtents: [0.055, 0.025, 0.055], mass: 1.0, color: '#1e293b', fixed: true },
        { id: 'pan', label: 'Giro (Pan)', shape: 'cylinder', halfExtents: [0.038, 0.02, 0.038], mass: 0.18, color: '#0284c7' },
        { id: 'tilt', label: 'Suporte (Tilt)', shape: 'box', halfExtents: [0.035, 0.022, 0.048], mass: 0.12, color: '#38bdf8' },
      ],
      joints: [
        {
          id: 'j-pan',
          label: 'Pan (Yaw)',
          kind: 'revolute',
          parentLinkId: 'base',
          childLinkId: 'pan',
          parentAnchor: [0, 0.025, 0],
          childAnchor: [0, -0.02, 0],
          axis: [0, 1, 0],
          limits: [-Math.PI / 2, Math.PI / 2],
          actuatorKind: 'servo',
          ...(s0 ? { actuatorComponentId: s0 } : {}),
        },
        {
          id: 'j-tilt',
          label: 'Tilt (Pitch)',
          kind: 'revolute',
          parentLinkId: 'pan',
          childLinkId: 'tilt',
          parentAnchor: [0, 0.02, 0],
          childAnchor: [0, -0.022, 0],
          axis: [1, 0, 0],
          limits: [-Math.PI / 3, Math.PI / 3],
          actuatorKind: 'servo',
          ...(s1 ? { actuatorComponentId: s1 } : {}),
        },
      ],
    };
  }

  if (template === 'scissor-gripper') {
    return {
      id: 'asm-gripper',
      name: 'Garra Paralela Modular',
      origin: [0.35, 0, 0.35],
      links: [
        { id: 'palm', label: 'Palma Fixa', shape: 'box', halfExtents: [0.06, 0.02, 0.03], mass: 0.8, color: '#1e293b', fixed: true },
        { id: 'jaw-l', label: 'Dedo Esq', shape: 'box', halfExtents: [0.012, 0.02, 0.055], mass: 0.08, friction: 2.0, color: '#22c55e' },
        { id: 'jaw-r', label: 'Dedo Dir', shape: 'box', halfExtents: [0.012, 0.02, 0.055], mass: 0.08, friction: 2.0, color: '#22c55e' },
      ],
      joints: [
        {
          id: 'j-jaw-l',
          label: 'Garra Esq',
          kind: 'prismatic',
          parentLinkId: 'palm',
          childLinkId: 'jaw-l',
          parentAnchor: [-0.018, 0, 0.055],
          childAnchor: [0, 0, -0.02],
          axis: [-1, 0, 0],
          limits: [0, 0.055],
          travelM: 0.05,
          actuatorKind: 'servo',
          ...(s0 ? { actuatorComponentId: s0 } : {}),
          stiffness: 200,
          damping: 25,
        },
        {
          id: 'j-jaw-r',
          label: 'Garra Dir',
          kind: 'prismatic',
          parentLinkId: 'palm',
          childLinkId: 'jaw-r',
          parentAnchor: [0.018, 0, 0.055],
          childAnchor: [0, 0, -0.02],
          axis: [1, 0, 0],
          limits: [0, 0.055],
          travelM: 0.05,
          actuatorKind: 'servo',
          ...(s0 ? { actuatorComponentId: s0 } : {}),
          stiffness: 200,
          damping: 25,
        },
      ],
    };
  }

  if (template === 'rover-4wd-modular') {
    return {
      id: 'asm-rover-4wd',
      name: 'Rover 4WD Modular',
      origin: [0, 0.04, 0],
      links: [
        { id: 'chassis', label: 'Chassi', shape: 'box', halfExtents: [0.09, 0.022, 0.12], mass: 0.65, friction: 0.3, color: '#1e293b' },
        { id: 'w-fl', label: 'Roda FE', shape: 'sphere', halfExtents: [0.042, 0.042, 0.042], mass: 0.14, friction: 1.6, color: '#eab308' },
        { id: 'w-fr', label: 'Roda FD', shape: 'sphere', halfExtents: [0.042, 0.042, 0.042], mass: 0.14, friction: 1.6, color: '#eab308' },
        { id: 'w-rl', label: 'Roda TE', shape: 'sphere', halfExtents: [0.042, 0.042, 0.042], mass: 0.14, friction: 1.6, color: '#eab308' },
        { id: 'w-rr', label: 'Roda TD', shape: 'sphere', halfExtents: [0.042, 0.042, 0.042], mass: 0.14, friction: 1.6, color: '#eab308' },
      ],
      joints: [
        { id: 'j-wfl', label: 'Eixo FE', kind: 'revolute', parentLinkId: 'chassis', childLinkId: 'w-fl', parentAnchor: [-0.115, -0.008, 0.075], childAnchor: [0, 0, 0], axis: [1, 0, 0], actuatorKind: 'motor_left', maxSpeed: 10, damping: 14 },
        { id: 'j-wrl', label: 'Eixo TE', kind: 'revolute', parentLinkId: 'chassis', childLinkId: 'w-rl', parentAnchor: [-0.115, -0.008, -0.075], childAnchor: [0, 0, 0], axis: [1, 0, 0], actuatorKind: 'motor_left', maxSpeed: 10, damping: 14 },
        { id: 'j-wfr', label: 'Eixo FD', kind: 'revolute', parentLinkId: 'chassis', childLinkId: 'w-fr', parentAnchor: [0.115, -0.008, 0.075], childAnchor: [0, 0, 0], axis: [1, 0, 0], actuatorKind: 'motor_right', maxSpeed: 10, damping: 14 },
        { id: 'j-wrr', label: 'Eixo TD', kind: 'revolute', parentLinkId: 'chassis', childLinkId: 'w-rr', parentAnchor: [0.115, -0.008, -0.075], childAnchor: [0, 0, 0], axis: [1, 0, 0], actuatorKind: 'motor_right', maxSpeed: 10, damping: 14 },
      ],
    };
  }

  // quadruped-4servo: dynamic torso + 4 servo-driven legs
  return {
    id: 'asm-quadruped',
    name: 'Quadrúpede 4× Servo',
    origin: [0, 0.09, 0],
    links: [
      { id: 'torso', label: 'Corpo', shape: 'box', halfExtents: [0.075, 0.022, 0.1], mass: 0.55, friction: 0.8, color: '#1e293b' },
      { id: 'leg-fl', label: 'Perna FE', shape: 'box', halfExtents: [0.014, 0.055, 0.014], mass: 0.09, friction: 1.6, color: '#38bdf8' },
      { id: 'leg-fr', label: 'Perna FD', shape: 'box', halfExtents: [0.014, 0.055, 0.014], mass: 0.09, friction: 1.6, color: '#38bdf8' },
      { id: 'leg-rl', label: 'Perna TE', shape: 'box', halfExtents: [0.014, 0.055, 0.014], mass: 0.09, friction: 1.6, color: '#f59e0b' },
      { id: 'leg-rr', label: 'Perna TD', shape: 'box', halfExtents: [0.014, 0.055, 0.014], mass: 0.09, friction: 1.6, color: '#f59e0b' },
    ],
    joints: [
      {
        id: 'j-fl',
        label: 'Quadril FE',
        kind: 'revolute',
        parentLinkId: 'torso',
        childLinkId: 'leg-fl',
        parentAnchor: [-0.088, -0.005, 0.075],
        childAnchor: [0, 0.045, 0],
        axis: [1, 0, 0],
        limits: [-0.9, 0.9],
        actuatorKind: 'servo',
        ...(s0 ? { actuatorComponentId: s0 } : {}),
      },
      {
        id: 'j-fr',
        label: 'Quadril FD',
        kind: 'revolute',
        parentLinkId: 'torso',
        childLinkId: 'leg-fr',
        parentAnchor: [0.088, -0.005, 0.075],
        childAnchor: [0, 0.045, 0],
        axis: [1, 0, 0],
        limits: [-0.9, 0.9],
        actuatorKind: 'servo',
        ...(s1 ? { actuatorComponentId: s1 } : {}),
      },
      {
        id: 'j-rl',
        label: 'Quadril TE',
        kind: 'revolute',
        parentLinkId: 'torso',
        childLinkId: 'leg-rl',
        parentAnchor: [-0.088, -0.005, -0.075],
        childAnchor: [0, 0.045, 0],
        axis: [1, 0, 0],
        limits: [-0.9, 0.9],
        actuatorKind: 'servo',
        ...(s2 ? { actuatorComponentId: s2 } : {}),
      },
      {
        id: 'j-rr',
        label: 'Quadril TD',
        kind: 'revolute',
        parentLinkId: 'torso',
        childLinkId: 'leg-rr',
        parentAnchor: [0.088, -0.005, -0.075],
        childAnchor: [0, 0.045, 0],
        axis: [1, 0, 0],
        limits: [-0.9, 0.9],
        actuatorKind: 'servo',
        ...(s3 ? { actuatorComponentId: s3 } : {}),
      },
    ],
  };
}
