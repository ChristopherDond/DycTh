import type { PlacedComponent, WireConnection } from '../catalog/components';

export interface ScreenRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PaletteEntry {
  id: string;
  label: string;
  subtitle?: string;
  keywords?: string;
  category: 'component' | 'action';
}

const MIN_X = -0.26;
const MAX_X = 0.26;
const MIN_Z = -0.19;
const MAX_Z = 0.19;

const roundClean = (v: number): number => {
  const rounded = Math.round(v * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
};

export function findComponentsInScreenRect(
  rect: ScreenRect,
  components: PlacedComponent[],
  projectToScreen: (pos: [number, number, number]) => { x: number; y: number } | null,
): string[] {
  const minX = Math.min(rect.x1, rect.x2);
  const maxX = Math.max(rect.x1, rect.x2);
  const minY = Math.min(rect.y1, rect.y2);
  const maxY = Math.max(rect.y1, rect.y2);

  const ids: string[] = [];
  for (const comp of components) {
    const pt = projectToScreen(comp.position);
    if (!pt) continue;
    if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
      ids.push(comp.id);
    }
  }
  return ids;
}

export function translateSelectedComponents(
  components: PlacedComponent[],
  selectedIds: ReadonlySet<string>,
  deltaX: number,
  deltaZ: number,
  snap = 0.005,
): PlacedComponent[] {
  if (selectedIds.size === 0) return components;

  let minSelX = Infinity;
  let maxSelX = -Infinity;
  let minSelZ = Infinity;
  let maxSelZ = -Infinity;
  let found = false;

  for (const comp of components) {
    if (!selectedIds.has(comp.id)) continue;
    found = true;
    minSelX = Math.min(minSelX, comp.position[0]);
    maxSelX = Math.max(maxSelX, comp.position[0]);
    minSelZ = Math.min(minSelZ, comp.position[2]);
    maxSelZ = Math.max(maxSelZ, comp.position[2]);
  }
  if (!found) return components;

  const minDx = MIN_X - minSelX;
  const maxDx = MAX_X - maxSelX;
  const clampedDx = minDx <= maxDx ? Math.max(minDx, Math.min(maxDx, deltaX)) : 0;

  const minDz = MIN_Z - minSelZ;
  const maxDz = MAX_Z - maxSelZ;
  const clampedDz = minDz <= maxDz ? Math.max(minDz, Math.min(maxDz, deltaZ)) : 0;

  const applySnap = (val: number, minBound: number, maxBound: number): number => {
    const raw = snap > 0 ? Math.round(val / snap) * snap : val;
    return roundClean(Math.max(minBound, Math.min(maxBound, raw)));
  };

  return components.map((comp) => {
    if (!selectedIds.has(comp.id)) return comp;
    return {
      ...comp,
      position: [
        applySnap(comp.position[0] + clampedDx, MIN_X, MAX_X),
        comp.position[1],
        applySnap(comp.position[2] + clampedDz, MIN_Z, MAX_Z),
      ],
    };
  });
}

export function deleteSelectedComponents(
  components: PlacedComponent[],
  wires: WireConnection[],
  selectedIds: ReadonlySet<string>,
): { components: PlacedComponent[]; wires: WireConnection[] } {
  if (selectedIds.size === 0) return { components, wires };
  return {
    components: components.filter((c) => !selectedIds.has(c.id)),
    wires: wires.filter((w) => !selectedIds.has(w.fromComponentId) && !selectedIds.has(w.toComponentId)),
  };
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function filterCommandPaletteEntries<T extends PaletteEntry>(
  entries: readonly T[],
  query: string,
): T[] {
  const normalizedQuery = normalizeText(query).trim();
  if (!normalizedQuery) return [...entries];
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...entries];

  const scored: Array<{ entry: T; score: number; index: number }> = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const normLabel = normalizeText(entry.label);
    const haystack = `${normLabel} ${normalizeText(entry.subtitle ?? '')} ${normalizeText(entry.keywords ?? '')} ${normalizeText(entry.id)}`;
    if (!tokens.every((t) => haystack.includes(t))) continue;

    let score = 3;
    if (normLabel.startsWith(normalizedQuery)) {
      score = 0;
    } else if (normLabel.startsWith(tokens[0])) {
      score = 1;
    } else if (tokens.every((t) => normLabel.includes(t))) {
      score = 2;
    }
    scored.push({ entry, score, index });
  }

  scored.sort((a, b) => a.score - b.score || a.index - b.index);
  return scored.map((s) => s.entry);
}
