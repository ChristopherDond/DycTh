import { COMPONENT_CATALOG, type PlacedComponent } from '../catalog/components';
import type { Note3D } from './projectStore';

export const NOTE_COLORS: readonly string[] = ['#fef08a', '#bae6fd', '#bbf7d0', '#fecdd3', '#e9d5ff'];
export const MAX_WIRE_LABEL_LEN = 48;
export const MAX_NOTE_TEXT_LEN = 240;

export function sanitizeWireLabel(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_WIRE_LABEL_LEN);
}

export function createNote3D(params: {
  id: string;
  text: string;
  position: [number, number, number];
  color?: string;
  anchorComponentId?: string;
}): Note3D {
  const trimmed = params.text.trim().slice(0, MAX_NOTE_TEXT_LEN);
  return {
    id: params.id,
    text: trimmed || 'Nota',
    position: [params.position[0], params.position[1], params.position[2]],
    color: params.color ?? NOTE_COLORS[0],
    ...(params.anchorComponentId ? { anchorComponentId: params.anchorComponentId } : {}),
  };
}

export function resolveNoteWorldPosition(
  note: Note3D,
  components: PlacedComponent[],
): [number, number, number] {
  if (note.anchorComponentId) {
    const comp = components.find((c) => c.id === note.anchorComponentId);
    if (comp) {
      const def = COMPONENT_CATALOG[comp.type];
      return [comp.position[0], comp.position[1] + def.size[1] + 0.035, comp.position[2]];
    }
  }
  return [note.position[0], note.position[1], note.position[2]];
}
