import * as THREE from 'three';
import type { ComponentDefinition, ComponentType } from '../catalog/components';

export const INSPECTION_TOLERANCE_MM = 0.5;

export interface PinInspectionResult {
  pinId: string;
  label: string;
  localPos: [number, number, number];
  contactDistanceMm: number;
  outsideBoxMm: number;
  nearestPoint: [number, number, number];
  exceedsTolerance: boolean;
}

export type DeviationKind = 'size_x' | 'size_y' | 'size_z' | 'center_xz' | 'base_y' | 'pin';

export interface InspectionDeviation {
  kind: DeviationKind;
  label: string;
  measuredMm: number;
  expectedMm: number;
  deltaMm: number;
}

export interface ComponentInspectionReport {
  type: ComponentType;
  name: string;
  meshCount: number;
  triangleCount: number;
  actualSizeMm: [number, number, number];
  expectedSizeMm: [number, number, number];
  sizeDeltaMm: [number, number, number];
  bboxMinMm: [number, number, number];
  bboxMaxMm: [number, number, number];
  centerOffsetMm: [number, number, number];
  centerXzDeviationMm: number;
  baseYDeviationMm: number;
  pinResults: PinInspectionResult[];
  outOfTolerancePins: PinInspectionResult[];
  deviations: InspectionDeviation[];
  maxPinDeviationMm: number;
  maxBodyDeviationMm: number;
  maxOverallDeviationMm: number;
  withinTolerance: boolean;
}

interface MeshEntry {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  invMatrix: THREE.Matrix4;
  rootBox: THREE.Box3;
  triangleCount: number;
}

const _tri = new THREE.Triangle();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _localPin = new THREE.Vector3();
const _rayHit = new THREE.Vector3();
const _rayX = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(1, 0, 0));
const _rayY = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));

function collectMeshEntries(bodyRoot: THREE.Object3D): MeshEntry[] {
  bodyRoot.updateWorldMatrix(true, true);
  const rootInverse = bodyRoot.matrixWorld.clone().invert();
  const entries: MeshEntry[] = [];
  const instanceMatrix = new THREE.Matrix4();

  bodyRoot.traverse((obj) => {
    if (!obj.visible) return;
    if (obj.userData?.isPinTarget || obj.userData?.ignoreInspection) return;
    if (!(obj instanceof THREE.Mesh)) return;

    const geometry = obj.geometry;
    if (!geometry || !geometry.attributes?.position) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const geomBox = geometry.boundingBox;
    if (!geomBox) return;

    const indexCount = geometry.index ? geometry.index.count : geometry.attributes.position.count;
    const triangleCount = Math.floor(indexCount / 3);
    if (triangleCount <= 0) return;

    const relMatrix = new THREE.Matrix4().multiplyMatrices(rootInverse, obj.matrixWorld);

    if (obj instanceof THREE.InstancedMesh) {
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, instanceMatrix);
        const mat = new THREE.Matrix4().multiplyMatrices(relMatrix, instanceMatrix);
        const rootBox = geomBox.clone().applyMatrix4(mat);
        entries.push({
          geometry,
          matrix: mat,
          invMatrix: mat.clone().invert(),
          rootBox,
          triangleCount,
        });
      }
      return;
    }

    const rootBox = geomBox.clone().applyMatrix4(relMatrix);
    entries.push({
      geometry,
      matrix: relMatrix,
      invMatrix: relMatrix.clone().invert(),
      rootBox,
      triangleCount,
    });
  });

  return entries;
}

function forEachTriangle(
  geometry: THREE.BufferGeometry,
  cb: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => void,
) {
  const pos = geometry.attributes.position;
  const idx = geometry.index;
  if (idx) {
    for (let i = 0; i + 2 < idx.count; i += 3) {
      _vA.fromBufferAttribute(pos, idx.getX(i));
      _vB.fromBufferAttribute(pos, idx.getX(i + 1));
      _vC.fromBufferAttribute(pos, idx.getX(i + 2));
      cb(_vA, _vB, _vC);
    }
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) {
      _vA.fromBufferAttribute(pos, i);
      _vB.fromBufferAttribute(pos, i + 1);
      _vC.fromBufferAttribute(pos, i + 2);
      cb(_vA, _vB, _vC);
    }
  }
}

function countRayHits(geometry: THREE.BufferGeometry, ray: THREE.Ray): number {
  const distances: number[] = [];
  forEachTriangle(geometry, (a, b, c) => {
    const hit = ray.intersectTriangle(a, b, c, false, _rayHit);
    if (!hit) return;
    const d = ray.origin.distanceTo(hit);
    if (d <= 1e-7) return;
    // Deduplicate hits on shared triangle edges/vertices
    if (!distances.some((prev) => Math.abs(prev - d) < 1e-5)) {
      distances.push(d);
    }
  });
  return distances.length;
}

function isPointInsideMesh(entry: MeshEntry, pinPos: THREE.Vector3): boolean {
  _localPin.copy(pinPos).applyMatrix4(entry.invMatrix);
  _rayX.origin.copy(_localPin);
  if (countRayHits(entry.geometry, _rayX) % 2 === 1) return true;
  _rayY.origin.copy(_localPin);
  return countRayHits(entry.geometry, _rayY) % 2 === 1;
}

function measurePinAgainstEntries(
  pinPos: THREE.Vector3,
  entries: MeshEntry[],
): { distanceMeters: number; nearestPoint: [number, number, number] } {
  if (entries.length === 0) {
    return { distanceMeters: Infinity, nearestPoint: [pinPos.x, pinPos.y, pinPos.z] };
  }

  let bestDistSq = Infinity;
  let bestNearest: [number, number, number] = [pinPos.x, pinPos.y, pinPos.z];

  // Check containment first in bounding-box hits so pins seated inside headers/leads report 0 mm
  for (const entry of entries) {
    if (entry.rootBox.distanceToPoint(pinPos) <= 1e-5 && isPointInsideMesh(entry, pinPos)) {
      return { distanceMeters: 0, nearestPoint: [pinPos.x, pinPos.y, pinPos.z] };
    }
  }

  for (const entry of entries) {
    const boxDist = entry.rootBox.distanceToPoint(pinPos);
    if (boxDist * boxDist >= bestDistSq) continue;

    forEachTriangle(entry.geometry, (a, b, c) => {
      _tri.a.copy(a).applyMatrix4(entry.matrix);
      _tri.b.copy(b).applyMatrix4(entry.matrix);
      _tri.c.copy(c).applyMatrix4(entry.matrix);
      _tri.closestPointToPoint(pinPos, _closest);
      const dSq = pinPos.distanceToSquared(_closest);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestNearest = [_closest.x, _closest.y, _closest.z];
      }
    });
  }

  return {
    distanceMeters: Math.sqrt(bestDistSq),
    nearestPoint: bestNearest,
  };
}

/**
 * Measures the rendered 3D body (GLB or procedural fallback) against the
 * catalog footprint, pivot seating (y = 0, centered XZ), and pin coordinates,
 * flagging any deviation above 0.5 mm.
 */
export function measureComponentGeometry(
  bodyRoot: THREE.Object3D,
  def: ComponentDefinition,
  toleranceMm = INSPECTION_TOLERANCE_MM,
): ComponentInspectionReport {
  const entries = collectMeshEntries(bodyRoot);
  const totalBox = new THREE.Box3();
  let triangleCount = 0;

  for (const entry of entries) {
    totalBox.union(entry.rootBox);
    triangleCount += entry.triangleCount;
  }

  const sizeVec = new THREE.Vector3();
  const centerVec = new THREE.Vector3();
  if (!totalBox.isEmpty()) {
    totalBox.getSize(sizeVec);
    totalBox.getCenter(centerVec);
  }

  const actualSizeMm: [number, number, number] = [
    sizeVec.x * 1000,
    sizeVec.y * 1000,
    sizeVec.z * 1000,
  ];
  const expectedSizeMm: [number, number, number] = [
    def.size[0] * 1000,
    def.size[1] * 1000,
    def.size[2] * 1000,
  ];
  const sizeDeltaMm: [number, number, number] = [
    actualSizeMm[0] - expectedSizeMm[0],
    actualSizeMm[1] - expectedSizeMm[1],
    actualSizeMm[2] - expectedSizeMm[2],
  ];
  const bboxMinMm: [number, number, number] = totalBox.isEmpty()
    ? [0, 0, 0]
    : [totalBox.min.x * 1000, totalBox.min.y * 1000, totalBox.min.z * 1000];
  const bboxMaxMm: [number, number, number] = totalBox.isEmpty()
    ? [0, 0, 0]
    : [totalBox.max.x * 1000, totalBox.max.y * 1000, totalBox.max.z * 1000];
  const centerOffsetMm: [number, number, number] = [
    centerVec.x * 1000,
    centerVec.y * 1000,
    centerVec.z * 1000,
  ];
  const centerXzDeviationMm = Math.hypot(centerVec.x, centerVec.z) * 1000;
  const baseYDeviationMm = totalBox.isEmpty() ? 0 : Math.abs(totalBox.min.y) * 1000;

  const deviations: InspectionDeviation[] = [];
  const axisMeta: Array<{ kind: DeviationKind; label: string; idx: 0 | 1 | 2 }> = [
    { kind: 'size_x', label: 'Largura (X)', idx: 0 },
    { kind: 'size_y', label: 'Altura (Y)', idx: 1 },
    { kind: 'size_z', label: 'Profundidade (Z)', idx: 2 },
  ];
  for (const ax of axisMeta) {
    const delta = Math.abs(sizeDeltaMm[ax.idx]);
    if (delta > toleranceMm) {
      deviations.push({
        kind: ax.kind,
        label: ax.label,
        measuredMm: actualSizeMm[ax.idx],
        expectedMm: expectedSizeMm[ax.idx],
        deltaMm: sizeDeltaMm[ax.idx],
      });
    }
  }
  if (centerXzDeviationMm > toleranceMm) {
    deviations.push({
      kind: 'center_xz',
      label: 'Centralização XZ',
      measuredMm: centerXzDeviationMm,
      expectedMm: 0,
      deltaMm: centerXzDeviationMm,
    });
  }
  if (baseYDeviationMm > toleranceMm) {
    deviations.push({
      kind: 'base_y',
      label: 'Apoio da base (Y=0)',
      measuredMm: bboxMinMm[1],
      expectedMm: 0,
      deltaMm: bboxMinMm[1],
    });
  }

  const pinVec = new THREE.Vector3();
  const pinResults: PinInspectionResult[] = def.pins.map((pin) => {
    pinVec.set(...pin.localPos);
    const { distanceMeters, nearestPoint } = measurePinAgainstEntries(pinVec, entries);
    const contactDistanceMm = Number.isFinite(distanceMeters) ? distanceMeters * 1000 : 999;
    const outsideBoxMm = totalBox.isEmpty() ? 999 : totalBox.distanceToPoint(pinVec) * 1000;
    const exceedsTolerance = contactDistanceMm > toleranceMm;

    if (exceedsTolerance) {
      deviations.push({
        kind: 'pin',
        label: `Pino ${pin.label} (${pin.id})`,
        measuredMm: contactDistanceMm,
        expectedMm: 0,
        deltaMm: contactDistanceMm,
      });
    }

    return {
      pinId: pin.id,
      label: pin.label,
      localPos: pin.localPos,
      contactDistanceMm,
      outsideBoxMm,
      nearestPoint,
      exceedsTolerance,
    };
  });

  const outOfTolerancePins = pinResults.filter((p) => p.exceedsTolerance);
  const maxPinDeviationMm = pinResults.reduce((m, p) => Math.max(m, p.contactDistanceMm), 0);
  const maxBodyDeviationMm = Math.max(
    Math.abs(sizeDeltaMm[0]),
    Math.abs(sizeDeltaMm[1]),
    Math.abs(sizeDeltaMm[2]),
    centerXzDeviationMm,
    baseYDeviationMm,
  );
  const maxOverallDeviationMm = Math.max(maxPinDeviationMm, maxBodyDeviationMm);

  return {
    type: def.type,
    name: def.name,
    meshCount: entries.length,
    triangleCount,
    actualSizeMm,
    expectedSizeMm,
    sizeDeltaMm,
    bboxMinMm,
    bboxMaxMm,
    centerOffsetMm,
    centerXzDeviationMm,
    baseYDeviationMm,
    pinResults,
    outOfTolerancePins,
    deviations,
    maxPinDeviationMm,
    maxBodyDeviationMm,
    maxOverallDeviationMm,
    withinTolerance: deviations.length === 0,
  };
}
