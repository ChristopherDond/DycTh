import { describe, expect, it } from 'vitest';
import { solveCircuit } from '../../sim/circuitSolver';
import { STARTER_PROJECTS } from '../projectStore';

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
