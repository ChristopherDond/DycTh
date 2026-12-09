import { beforeEach, describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG, type PlacedComponent } from '../../catalog/components';
import { solveCircuit } from '../../sim/circuitSolver';
import {
  BLANK_PROJECT,
  deleteSavedProject,
  duplicateProject,
  findFreeSlotXZ,
  loadSavedProjects,
  saveProjectToStorage,
  STARTER_PROJECTS,
} from '../projectStore';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => store.clear(),
    },
  });
}

describe('STARTER_PROJECTS validation', () => {
  it('all 6 starter projects solve cleanly with zero wiring faults', () => {
    for (const proj of STARTER_PROJECTS) {
      const solved = solveCircuit(proj.components, proj.wires);
      expect(solved.faults, `Faults in project ${proj.id}`).toEqual([]);
      expect(solved.halted).toBe(false);
    }
  });

  it('robot starter projects resolve chassis and sensors dynamically through wires', () => {
    const obsProj = STARTER_PROJECTS.find((p) => p.id === 'uno-obstacle-robot')!;
    const obsSolved = solveCircuit(obsProj.components, obsProj.wires);
    expect(obsSolved.robotBindings.mcuId).toBe('uno');
    expect(obsSolved.robotBindings.pins?.in1).toBe('D2');
    expect(obsSolved.robotBindings.pins?.enb).toBe('D6');
    expect(obsSolved.hcsr04Bindings).toHaveLength(1);
    expect(obsSolved.hcsr04Bindings[0].trigPin).toBe('D9');
    expect(obsSolved.hcsr04Bindings[0].echoPin).toBe('D10');
    expect(obsSolved.hcsr04Bindings[0].powered).toBe(true);

    const lineProj = STARTER_PROJECTS.find((p) => p.id === 'uno-line-robot')!;
    const lineSolved = solveCircuit(lineProj.components, lineProj.wires);
    expect(lineSolved.irBindings).toHaveLength(2);
    expect(lineSolved.irBindings.map((b) => b.outPin).sort()).toEqual(['A0', 'A1']);
  });
});

describe('projectStore CRUD & BLANK_PROJECT (E5)', () => {
  beforeEach(() => {
    installMockLocalStorage();
  });

  it('exposes BLANK_PROJECT with empty components and wires', () => {
    expect(BLANK_PROJECT.id).toBe('blank-workbench');
    expect(BLANK_PROJECT.components).toEqual([]);
    expect(BLANK_PROJECT.wires).toEqual([]);
    const solved = solveCircuit(BLANK_PROJECT.components, BLANK_PROJECT.wires);
    expect(solved.faults).toEqual([]);
  });

  it('saves, duplicates, and deletes saved projects in localStorage', () => {
    const p1 = duplicateProject(STARTER_PROJECTS[0], 'saved-1', 'Meu Teste');
    expect(p1.id).toBe('saved-1');
    expect(p1.name).toBe('Meu Teste');
    expect(p1.components).not.toBe(STARTER_PROJECTS[0].components);

    saveProjectToStorage(p1);
    const p2 = duplicateProject(BLANK_PROJECT, 'saved-2');
    saveProjectToStorage(p2);

    expect(loadSavedProjects().map((p) => p.id)).toEqual(['saved-2', 'saved-1']);

    const remaining = deleteSavedProject('saved-1');
    expect(remaining.map((p) => p.id)).toEqual(['saved-2']);
    expect(loadSavedProjects().map((p) => p.id)).toEqual(['saved-2']);
  });
});

describe('findFreeSlotXZ smart workbench placement (E5)', () => {
  it('avoids overlapping existing breadboard and MCU footprints', () => {
    const existing: PlacedComponent[] = [
      { id: 'bb', type: 'breadboard', label: 'Protoboard', position: [0, 0, -0.02], rotationY: 0 },
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [-0.14, 0, -0.02], rotationY: 0 },
    ];

    const [x, z] = findFreeSlotXZ(existing, 'arduino_uno', [0, -0.02]);
    const [newW, , newD] = COMPONENT_CATALOG.arduino_uno.size;

    for (const comp of existing) {
      const [cw, , cd] = COMPONENT_CATALOG[comp.type].size;
      const overlapsX = Math.abs(x - comp.position[0]) < (newW + cw) / 2;
      const overlapsZ = Math.abs(z - comp.position[2]) < (newD + cd) / 2;
      expect(overlapsX && overlapsZ).toBe(false);
    }
  });
});
