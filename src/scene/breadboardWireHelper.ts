import * as THREE from 'three';
import { COMPONENT_CATALOG } from '../catalog/components';
import { getBreadboardBusKey } from '../sim/solver/graph';

export const PIN_DRAG_THRESHOLD_PX = 4;
export const WIRE_PREVIEW_PLANE_Y = 0.01;
export const WIRE_PREVIEW_MAX_ARCH = 0.036;

export interface PinTarget {
  componentId: string;
  pinId: string;
}

export interface PinPressState {
  origin: PinTarget;
  startX: number;
  startY: number;
  moved: boolean;
  startedWireDuringDrag: boolean;
}

export interface PinMoveResult {
  nextState: PinPressState;
  startWireFrom: PinTarget | null;
}

export interface PinReleaseResult {
  action: 'none' | 'click' | 'connect' | 'cancel';
  target?: PinTarget;
}

const wireHorizontalPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WIRE_PREVIEW_PLANE_Y);
const tmpNdc = new THREE.Vector2();
const tmpRaycaster = new THREE.Raycaster();
const tmpHit = new THREE.Vector3();

/**
 * Projects screen pointer coordinates onto the horizontal workbench wiring plane (`y = 0.01 m`)
 * so the live preview wire stays low over the table instead of climbing background/helper rays.
 */
export function projectPointerToWirePlane(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  camera: THREE.Camera,
): [number, number, number] | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  tmpNdc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -(((clientY - rect.top) / rect.height) * 2 - 1),
  );
  tmpRaycaster.setFromCamera(tmpNdc, camera);
  const hit = tmpRaycaster.ray.intersectPlane(wireHorizontalPlane, tmpHit);
  if (!hit) return null;
  const clampedX = Math.max(-0.34, Math.min(0.34, hit.x));
  const clampedZ = Math.max(-0.26, Math.min(0.26, hit.z));
  return [clampedX, WIRE_PREVIEW_PLANE_Y, clampedZ];
}

const noopRaycast: THREE.Object3D['raycast'] = () => {};

/**
 * Returns a valid Three.js `Mesh.raycast` function without ever returning `undefined`
 * (returning `undefined` in R3F overwrites the instance `mesh.raycast` property and crashes `Raycaster`).
 */
export function resolveMeshRaycast(interactive: boolean): THREE.Object3D['raycast'] {
  return interactive ? THREE.Mesh.prototype.raycast : noopRaycast;
}

/** Computes a low, natural jumper arch height in meters (capped so long drags never fly upward). */
export function computePreviewWireArch(distanceMeters: number): number {
  return Math.min(WIRE_PREVIEW_MAX_ARCH, Math.max(0.01, distanceMeters * 0.25));
}

const breadboardConnectedIdsCache = new Map<string, string[]>();
const breadboardConnectedIndicesCache = new Map<string, number[]>();

function ensureBreadboardCache(): void {
  if (breadboardConnectedIdsCache.size > 0) return;
  const pins = COMPONENT_CATALOG.breadboard.pins;
  const byBus = new Map<string, Array<{ id: string; idx: number }>>();
  pins.forEach((pin, idx) => {
    const key = getBreadboardBusKey('bb', pin.id);
    if (!key) return;
    let bucket = byBus.get(key);
    if (!bucket) {
      bucket = [];
      byBus.set(key, bucket);
    }
    bucket.push({ id: pin.id, idx });
  });
  pins.forEach((pin) => {
    const key = getBreadboardBusKey('bb', pin.id);
    if (!key) {
      breadboardConnectedIdsCache.set(pin.id, []);
      breadboardConnectedIndicesCache.set(pin.id, []);
      return;
    }
    const siblings = (byBus.get(key) ?? []).filter((entry) => entry.id !== pin.id);
    breadboardConnectedIdsCache.set(
      pin.id,
      siblings.map((entry) => entry.id),
    );
    breadboardConnectedIndicesCache.set(
      pin.id,
      siblings.map((entry) => entry.idx),
    );
  });
}

/**
 * Returns the sibling breadboard pin IDs electrically connected to `pinId`
 * (same 5-hole terminal strip or 30-hole power rail).
 */
export function getConnectedBreadboardPinIds(pinId: string): string[] {
  ensureBreadboardCache();
  return breadboardConnectedIdsCache.get(pinId) ?? [];
}

/**
 * Returns the `COMPONENT_CATALOG.breadboard.pins` indices of sibling holes
 * electrically connected to `pinId` for O(1) instanced highlight rendering.
 */
export function getConnectedBreadboardPinIndices(pinId: string): number[] {
  ensureBreadboardCache();
  return breadboardConnectedIndicesCache.get(pinId) ?? [];
}

export function isSamePinTarget(a: PinTarget, b: PinTarget): boolean {
  return a.componentId === b.componentId && a.pinId === b.pinId;
}

/** Starts tracking a pointer press on a component pin or breadboard hole. */
export function beginPinPress(origin: PinTarget, clientX: number, clientY: number): PinPressState {
  return {
    origin,
    startX: clientX,
    startY: clientY,
    moved: false,
    startedWireDuringDrag: false,
  };
}

/**
 * Advances a pin press on pointer move; once movement crosses `PIN_DRAG_THRESHOLD_PX`,
 * promotes the gesture into a live drag-to-wire when no wire start is active yet.
 */
export function movePinPress(
  state: PinPressState,
  clientX: number,
  clientY: number,
  hasPendingWire: boolean,
): PinMoveResult {
  if (state.moved) {
    return { nextState: state, startWireFrom: null };
  }
  const dist = Math.hypot(clientX - state.startX, clientY - state.startY);
  if (dist <= PIN_DRAG_THRESHOLD_PX) {
    return { nextState: state, startWireFrom: null };
  }
  const startedWireDuringDrag = !hasPendingWire;
  return {
    nextState: {
      ...state,
      moved: true,
      startedWireDuringDrag,
    },
    startWireFrom: startedWireDuringDrag ? state.origin : null,
  };
}

/** Resolves pointer release for both click-to-click and drag-to-wire flows. */
export function endPinPress(
  state: PinPressState | null,
  releaseTarget: PinTarget | null,
  hasPendingWire: boolean,
): PinReleaseResult {
  if (!state) {
    if (hasPendingWire && releaseTarget) {
      return { action: 'connect', target: releaseTarget };
    }
    return { action: 'none' };
  }
  if (!state.moved) {
    return {
      action: 'click',
      target: releaseTarget ?? state.origin,
    };
  }
  if (!releaseTarget) {
    return { action: 'none' };
  }
  if (state.startedWireDuringDrag && isSamePinTarget(state.origin, releaseTarget)) {
    return {
      action: 'cancel',
      target: releaseTarget,
    };
  }
  if (state.startedWireDuringDrag || hasPendingWire) {
    return {
      action: 'connect',
      target: releaseTarget,
    };
  }
  return { action: 'none' };
}
