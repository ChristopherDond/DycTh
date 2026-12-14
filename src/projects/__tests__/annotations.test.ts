import { describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG, type PlacedComponent, type WireConnection } from '../../catalog/components';
import {
  commitSnapshot,
  createHistoryState,
  redoHistory,
  undoHistory,
} from '../../hooks/useCircuitHistory';
import {
  createNote3D,
  MAX_NOTE_TEXT_LEN,
  MAX_WIRE_LABEL_LEN,
  NOTE_COLORS,
  resolveNoteWorldPosition,
  sanitizeWireLabel,
} from '../annotations';
import { validateProject } from '../projectSchema';
import { stripProjectForShare } from '../shareLink';

const makeComp = (
  id: string,
  type: PlacedComponent['type'] = 'arduino_uno',
  position: [number, number, number] = [0.05, 0, -0.02],
): PlacedComponent => ({
  id,
  type,
  label: id,
  position,
  rotationY: 0,
});

describe('3D annotations & wire bus labels', () => {
  describe('sanitizeWireLabel', () => {
    it('trims whitespace and returns undefined when empty', () => {
      expect(sanitizeWireLabel('')).toBeUndefined();
      expect(sanitizeWireLabel('   \t\n  ')).toBeUndefined();
      expect(sanitizeWireLabel('  I2C SDA  ')).toBe('I2C SDA');
    });

    it('clamps wire labels to MAX_WIRE_LABEL_LEN (48)', () => {
      expect(MAX_WIRE_LABEL_LEN).toBe(48);
      const longLabel = 'A'.repeat(60);
      expect(sanitizeWireLabel(longLabel)).toBe('A'.repeat(48));
      expect(sanitizeWireLabel(`  ${'B'.repeat(55)}  `)).toBe('B'.repeat(48));
    });
  });

  describe('createNote3D', () => {
    it('applies default pastel color, trims/clamps text, and clones position', () => {
      expect(NOTE_COLORS[0]).toBe('#fef08a');
      expect(MAX_NOTE_TEXT_LEN).toBe(240);

      const pos: [number, number, number] = [0.1, 0.04, -0.05];
      const note = createNote3D({
        id: 'n1',
        text: `  ${'X'.repeat(300)}  `,
        position: pos,
      });
      pos[0] = 99;

      expect(note.id).toBe('n1');
      expect(note.text).toHaveLength(240);
      expect(note.color).toBe('#fef08a');
      expect(note.position).toEqual([0.1, 0.04, -0.05]);
      expect(note.anchorComponentId).toBeUndefined();
    });

    it('preserves explicit color and anchorComponentId and falls back on blank text', () => {
      const note = createNote3D({
        id: 'n2',
        text: '   ',
        position: [0, 0.04, 0],
        color: '#bae6fd',
        anchorComponentId: 'uno',
      });

      expect(note.text.length).toBeGreaterThan(0);
      expect(note.color).toBe('#bae6fd');
      expect(note.anchorComponentId).toBe('uno');
    });
  });

  describe('resolveNoteWorldPosition', () => {
    it('anchors note above the referenced component and tracks movement', () => {
      const uno = makeComp('uno', 'arduino_uno', [-0.08, 0.01, 0.03]);
      const note = createNote3D({
        id: 'n_anchor',
        text: 'Pull-up 10k',
        position: [0, 0.04, 0],
        anchorComponentId: 'uno',
      });

      const expectedY = uno.position[1] + COMPONENT_CATALOG.arduino_uno.size[1] + 0.035;
      expect(resolveNoteWorldPosition(note, [uno])).toEqual([-0.08, expectedY, 0.03]);

      const movedUno = makeComp('uno', 'arduino_uno', [0.12, 0, -0.04]);
      const movedY = movedUno.position[1] + COMPONENT_CATALOG.arduino_uno.size[1] + 0.035;
      expect(resolveNoteWorldPosition(note, [movedUno])).toEqual([0.12, movedY, -0.04]);
    });

    it('falls back to note.position when anchorComponentId is orphaned or absent', () => {
      const orphaned = createNote3D({
        id: 'n_orphan',
        text: 'Was on deleted LED',
        position: [0.02, 0.05, 0.04],
        anchorComponentId: 'deleted_led',
      });
      const free = createNote3D({
        id: 'n_free',
        text: 'Free workbench note',
        position: [-0.03, 0.04, 0.01],
      });

      expect(resolveNoteWorldPosition(orphaned, [makeComp('uno')])).toEqual([0.02, 0.05, 0.04]);
      expect(resolveNoteWorldPosition(free, [makeComp('uno')])).toEqual([-0.03, 0.04, 0.01]);
    });
  });

  describe('Zod v2 project schema validation & v1 compatibility', () => {
    const baseProject = () => ({
      schemaVersion: 2 as const,
      id: 'proj-notes',
      name: 'Projeto com Notas',
      description: '',
      viewMode: 'workbench' as const,
      components: [
        makeComp('uno', 'arduino_uno', [-0.08, 0, 0]),
        makeComp('led1', 'led', [0.05, 0, 0]),
      ],
      wires: [
        {
          id: 'w1',
          fromComponentId: 'uno',
          fromPinId: 'D13',
          toComponentId: 'led1',
          toPinId: 'A',
          color: '#ef4444',
          label: 'LED_SIGNAL',
        },
      ],
      notes: [
        {
          id: 'note_1',
          text: 'Sinal PWM 5V',
          position: [0, 0.04, 0] as [number, number, number],
          color: '#fef08a',
          anchorComponentId: 'uno',
        },
        {
          id: 'note_2',
          text: 'Nota livre na bancada',
          position: [0.06, 0.04, 0.02] as [number, number, number],
        },
      ],
    });

    it('accepts valid notes, wire labels, and orphaned anchorComponentId', () => {
      const proj = baseProject();
      proj.notes.push({
        id: 'note_orphan',
        text: 'Componente removido',
        position: [0.01, 0.04, 0.01],
        color: '#bae6fd',
        anchorComponentId: 'missing_comp',
      });
      const res = validateProject(proj);
      expect(res.ok, !res.ok ? JSON.stringify(res.issues) : '').toBe(true);
      if (res.ok) {
        expect(res.project.wires[0].label).toBe('LED_SIGNAL');
        expect(res.project.notes).toHaveLength(3);
      }
    });

    it('rejects duplicate note IDs', () => {
      const proj = baseProject();
      proj.notes.push({
        id: 'note_1',
        text: 'Duplicada',
        position: [0.02, 0.04, 0],
      });
      const res = validateProject(proj);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues.some((i) => i.message.includes('note_1'))).toBe(true);
      }
    });

    it('rejects oversized note text, empty note text, and oversized wire label', () => {
      const tooLongNote = baseProject();
      tooLongNote.notes[0].text = 'a'.repeat(241);
      expect(validateProject(tooLongNote).ok).toBe(false);

      const emptyNote = baseProject();
      emptyNote.notes[0].text = '';
      expect(validateProject(emptyNote).ok).toBe(false);

      const tooLongWireLabel = baseProject();
      tooLongWireLabel.wires[0].label = 'L'.repeat(49);
      expect(validateProject(tooLongWireLabel).ok).toBe(false);
    });

    it('migrates legacy v1 project without notes or wire.label seamlessly', () => {
      const legacyV1 = {
        id: 'legacy-1',
        name: 'V1 Legacy',
        description: '',
        viewMode: 'workbench',
        components: [makeComp('uno'), makeComp('led1', 'led')],
        wires: [
          {
            id: 'w1',
            fromComponentId: 'uno',
            fromPinId: 'D13',
            toComponentId: 'led1',
            toPinId: 'A',
            color: '#ef4444',
          },
        ],
      };
      const res = validateProject(legacyV1);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.project.schemaVersion).toBe(2);
        expect(res.project.notes).toBeUndefined();
        expect(res.project.wires[0].label).toBeUndefined();
      }
    });
  });

  describe('Undo/Redo & share link preservation', () => {
    it('tracks adding, editing, and deleting notes and wire labels in useCircuitHistory', () => {
      const wire: WireConnection = {
        id: 'w1',
        fromComponentId: 'uno',
        fromPinId: 'D13',
        toComponentId: 'led1',
        toPinId: 'A',
        color: '#ef4444',
      };
      const note = createNote3D({ id: 'n1', text: 'I2C bus', position: [0, 0.04, 0] });

      let state = createHistoryState({ components: [], wires: [wire], notes: [] });
      state = commitSnapshot(state, { components: [], wires: [{ ...wire, label: 'I2C SDA' }], notes: [note] });
      state = commitSnapshot(state, {
        components: [],
        wires: [{ ...wire, label: 'I2C SDA' }],
        notes: [{ ...note, text: 'I2C bus 400kHz' }],
      });
      state = commitSnapshot(state, { components: [], wires: [{ ...wire, label: 'I2C SDA' }], notes: [] });

      expect(state.present.notes).toEqual([]);
      state = undoHistory(state);
      expect(state.present.notes?.[0].text).toBe('I2C bus 400kHz');
      state = undoHistory(state);
      expect(state.present.notes?.[0].text).toBe('I2C bus');
      expect(state.present.wires[0].label).toBe('I2C SDA');
      state = undoHistory(state);
      expect(state.present.notes).toEqual([]);
      expect(state.present.wires[0].label).toBeUndefined();
      state = redoHistory(state);
      expect(state.present.notes?.[0].text).toBe('I2C bus');
    });

    it('preserves notes in stripProjectForShare', () => {
      const note = createNote3D({ id: 'n1', text: 'Shared note', position: [0, 0.04, 0] });
      const stripped = stripProjectForShare({
        schemaVersion: 2,
        id: 'p-share',
        name: 'Shared',
        description: '',
        viewMode: 'workbench',
        components: [],
        wires: [],
        notes: [note],
      });
      expect(stripped.notes).toEqual([note]);
    });
  });
});
