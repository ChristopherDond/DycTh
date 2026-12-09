import { COMPONENT_CATALOG, getPinWorldPos, PlacedComponent } from '../catalog/components';

export const BREADBOARD_SURFACE_Y = 0.006;
export const PIN_CONTACT_TOLERANCE_M = 0.0022;
export const SEAT_Y_TOLERANCE_M = 0.0025;

export interface BreadboardContact {
  componentId: string;
  pinId: string;
  breadboardId: string;
  breadboardPinId: string;
}

export interface BreadboardSnapResult {
  snapped: boolean;
  position: [number, number, number];
  contacts: BreadboardContact[];
}

interface ParsedHole {
  id: string;
  col: number;
  row: string;
  x: number;
  z: number;
}

const BREADBOARD_HOLES: ParsedHole[] = COMPONENT_CATALOG.breadboard.pins.map((p) => {
  const railMatch = /^(tp|tn|bp|bn)_(\d+)$/.exec(p.id);
  if (railMatch) {
    return { id: p.id, col: Number(railMatch[2]), row: railMatch[1], x: p.localPos[0], z: p.localPos[2] };
  }
  const stripMatch = /^(\d+)([a-j])$/.exec(p.id);
  return {
    id: p.id,
    col: stripMatch ? Number(stripMatch[1]) : 0,
    row: stripMatch ? stripMatch[2] : '',
    x: p.localPos[0],
    z: p.localPos[2],
  };
});

const HOLE_BY_ROW_COL = new Map<string, ParsedHole>(
  BREADBOARD_HOLES.map((h) => [`${h.row}:${h.col}`, h]),
);

const ALL_ROWS = ['tp', 'tn', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'bp', 'bn'];
const MAX_COLS = 30;

function worldToLocalXZ(wx: number, wz: number, bb: PlacedComponent): [number, number] {
  const dx = wx - bb.position[0];
  const dz = wz - bb.position[2];
  const c = Math.cos(bb.rotationY);
  const s = Math.sin(bb.rotationY);
  return [dx * c - dz * s, dx * s + dz * c];
}

function localToWorld(lx: number, ly: number, lz: number, bb: PlacedComponent): [number, number, number] {
  const c = Math.cos(bb.rotationY);
  const s = Math.sin(bb.rotationY);
  return [
    bb.position[0] + lx * c + lz * s,
    bb.position[1] + ly,
    bb.position[2] - lx * s + lz * c,
  ];
}

function isInsideBreadboard(lx: number, lz: number): boolean {
  const [bw, , bd] = COMPONENT_CATALOG.breadboard.size;
  return Math.abs(lx) <= bw / 2 + 0.005 && Math.abs(lz) <= bd / 2 + 0.005;
}

/**
 * Snaps a breadboard-compatible component (`led`, `resistor`, `button`) onto
 * adjacent holes when dragged over a breadboard, returning world position and pin contacts.
 */
export function snapComponentToBreadboards(
  comp: PlacedComponent,
  candidateXZ: [number, number],
  breadboards: PlacedComponent[],
): BreadboardSnapResult {
  const def = COMPONENT_CATALOG[comp.type];
  const footprint = def.breadboardFootprint;
  if (!footprint || footprint.length < 2) {
    return {
      snapped: false,
      position: [candidateXZ[0], comp.position[1], candidateXZ[1]],
      contacts: [],
    };
  }

  const p0 = def.pins.find((p) => p.id === footprint[0].pinId) ?? def.pins[0];
  const p1 = def.pins.find((p) => p.id === footprint[1].pinId) ?? def.pins[1];

  for (const bb of breadboards) {
    const [lx, lz] = worldToLocalXZ(candidateXZ[0], candidateXZ[1], bb);
    if (!isInsideBreadboard(lx, lz)) continue;

    const deltaRot = comp.rotationY - bb.rotationY;
    const cosD = Math.cos(deltaRot);
    const sinD = Math.sin(deltaRot);
    const horizontal = Math.abs(cosD) >= Math.SQRT1_2;

    if (horizontal) {
      const spanCols = Math.max(1, Math.abs(footprint[1].colOffset - footprint[0].colOffset));
      const dpx = (p1.localPos[0] - p0.localPos[0]) * cosD + (p1.localPos[2] - p0.localPos[2]) * sinD;
      const dualRowBoard = Math.abs(p0.localPos[2]) > 0.002;
      const candidateRows = dualRowBoard ? ['c'] : ALL_ROWS;

      let bestDist = Infinity;
      let bestLeft: ParsedHole | null = null;
      let bestRight: ParsedHole | null = null;

      for (const row of candidateRows) {
        for (let col = 1; col <= MAX_COLS - spanCols; col++) {
          const left = HOLE_BY_ROW_COL.get(`${row}:${col}`);
          const right = HOLE_BY_ROW_COL.get(`${row}:${col + spanCols}`);
          if (!left || !right) continue;
          const centerZ = dualRowBoard ? 0 : left.z;
          const dist = Math.hypot(lx - (left.x + right.x) / 2, lz - centerZ);
          if (dist < bestDist) {
            bestDist = dist;
            bestLeft = left;
            bestRight = right;
          }
        }
      }

      if (bestLeft && bestRight) {
        const p0Hole = dpx >= 0 ? bestLeft : bestRight;
        const p1Hole = dpx >= 0 ? bestRight : bestLeft;
        const snappedZ = dualRowBoard ? 0 : bestLeft.z;
        return {
          snapped: true,
          position: localToWorld((bestLeft.x + bestRight.x) / 2, BREADBOARD_SURFACE_Y, snappedZ, bb),
          contacts: [
            { componentId: comp.id, pinId: p0.id, breadboardId: bb.id, breadboardPinId: p0Hole.id },
            { componentId: comp.id, pinId: p1.id, breadboardId: bb.id, breadboardPinId: p1Hole.id },
          ],
        };
      }
    } else {
      const pinSpan = Math.hypot(p1.localPos[0] - p0.localPos[0], p1.localPos[2] - p0.localPos[2]);
      const dpz = -(p1.localPos[0] - p0.localPos[0]) * sinD + (p1.localPos[2] - p0.localPos[2]) * cosD;

      let bestScore = Infinity;
      let bestLow: ParsedHole | null = null;
      let bestHigh: ParsedHole | null = null;

      for (let col = 1; col <= MAX_COLS; col++) {
        for (let i = 0; i < ALL_ROWS.length; i++) {
          const low = HOLE_BY_ROW_COL.get(`${ALL_ROWS[i]}:${col}`);
          if (!low) continue;
          for (let j = i + 1; j < ALL_ROWS.length; j++) {
            const high = HOLE_BY_ROW_COL.get(`${ALL_ROWS[j]}:${col}`);
            if (!high) continue;
            const spanErr = Math.abs((high.z - low.z) - pinSpan);
            if (spanErr > 0.0028) continue;
            const score = Math.hypot(lx - low.x, lz - (low.z + high.z) / 2) + spanErr * 0.25;
            if (score < bestScore) {
              bestScore = score;
              bestLow = low;
              bestHigh = high;
            }
          }
        }
      }

      if (bestLow && bestHigh) {
        const p0Hole = dpz >= 0 ? bestLow : bestHigh;
        const p1Hole = dpz >= 0 ? bestHigh : bestLow;
        return {
          snapped: true,
          position: localToWorld(bestLow.x, BREADBOARD_SURFACE_Y, (bestLow.z + bestHigh.z) / 2, bb),
          contacts: [
            { componentId: comp.id, pinId: p0.id, breadboardId: bb.id, breadboardPinId: p0Hole.id },
            { componentId: comp.id, pinId: p1.id, breadboardId: bb.id, breadboardPinId: p1Hole.id },
          ],
        };
      }
    }
  }

  return {
    snapped: false,
    position: [candidateXZ[0], 0, candidateXZ[1]],
    contacts: [],
  };
}

/**
 * Detects electrical contacts between components seated on a breadboard
 * (`y ≈ bb.y + BREADBOARD_SURFACE_Y`) and the nearest breadboard holes.
 */
export function findBreadboardPinContacts(components: PlacedComponent[]): BreadboardContact[] {
  const breadboards = components.filter((c) => c.type === 'breadboard');
  if (breadboards.length === 0) return [];

  const contacts: BreadboardContact[] = [];
  for (const comp of components) {
    const def = COMPONENT_CATALOG[comp.type];
    if (!def.breadboardFootprint) continue;

    for (const bb of breadboards) {
      // Ignore elevated legacy components (y=0.010 / y=0.014) to avoid phantom contacts
      if (Math.abs(comp.position[1] - (bb.position[1] + BREADBOARD_SURFACE_Y)) > SEAT_Y_TOLERANCE_M) {
        continue;
      }

      for (const pin of def.pins) {
        const [wx, , wz] = getPinWorldPos(comp, pin.id);
        const [lx, lz] = worldToLocalXZ(wx, wz, bb);
        if (!isInsideBreadboard(lx, lz)) continue;

        let nearest: ParsedHole | null = null;
        let nearestDist = PIN_CONTACT_TOLERANCE_M;
        for (const hole of BREADBOARD_HOLES) {
          const d = Math.hypot(lx - hole.x, lz - hole.z);
          if (d <= nearestDist) {
            nearestDist = d;
            nearest = hole;
          }
        }
        if (nearest) {
          contacts.push({
            componentId: comp.id,
            pinId: pin.id,
            breadboardId: bb.id,
            breadboardPinId: nearest.id,
          });
        }
      }
    }
  }

  return contacts;
}
