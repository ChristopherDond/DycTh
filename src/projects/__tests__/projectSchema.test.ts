import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADVANCED_PROJECTS, STARTER_PROJECTS } from '../projectStore';
import { CURRENT_SCHEMA_VERSION, migrateProject, parseProjectFile, PROJECT_LIMITS, validateProject } from '../projectSchema';

const V1_DIR = join(__dirname, 'fixtures', 'v1');

describe('projectSchema & migration', () => {
  it('migrates all 9 legacy v1 fixture files (starter + advanced) to v2 without data loss', () => {
    const files = readdirSync(V1_DIR).filter((f) => f.endsWith('.dycth.json'));
    expect(files).toHaveLength(9);

    for (const file of files) {
      const text = readFileSync(join(V1_DIR, file), 'utf8');
      const raw = JSON.parse(text) as { id: string; components: unknown[]; wires: unknown[]; schemaVersion?: number };
      expect(raw.schemaVersion).toBeUndefined();

      const res = parseProjectFile(text);
      expect(res.ok, `fixture ${file} failed: ${!res.ok ? JSON.stringify(res.issues) : ''}`).toBe(true);
      if (!res.ok) continue;

      expect(res.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(res.project.components).toEqual(raw.components);
      expect(res.project.wires).toEqual(raw.wires);
      expect([...STARTER_PROJECTS, ...ADVANCED_PROJECTS].some((p) => p.id === raw.id)).toBe(true);
    }
  });

  it('migrateProject is pure and leaves already-v2 projects untouched', () => {
    const v1 = { id: 'p1', name: 'A', description: '', viewMode: 'workbench', components: [], wires: [] };
    const v2 = migrateProject(v1) as Record<string, unknown>;
    expect(v2.schemaVersion).toBe(2);
    expect('schemaVersion' in v1).toBe(false);
    expect(migrateProject(v2)).toBe(v2);
  });

  it('rejects malformed JSON with readable PT-BR error', () => {
    const res = parseProjectFile('{ invalid json');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].message).toContain('JSON válido');
  });

  it('rejects unknown component type', () => {
    const res = validateProject({
      schemaVersion: 2,
      id: 'p1',
      name: 'Teste',
      description: '',
      viewMode: 'workbench',
      components: [{ id: 'c1', type: 'quantum_flux', label: 'X', position: [0, 0, 0], rotationY: 0 }],
      wires: [],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.some((i) => i.message.includes('quantum_flux'))).toBe(true);
  });

  it('rejects wires pointing to missing component or missing pin', () => {
    const res = validateProject({
      schemaVersion: 2,
      id: 'p1',
      name: 'Teste',
      description: '',
      viewMode: 'workbench',
      components: [{ id: 'led1', type: 'led', label: 'LED', position: [0, 0, 0], rotationY: 0 }],
      wires: [
        { id: 'w1', fromComponentId: 'led1', fromPinId: 'NAO_EXISTE', toComponentId: 'led1', toPinId: 'K', color: '#ef4444' },
        { id: 'w2', fromComponentId: 'fantasma', fromPinId: 'A', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      ],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.some((i) => i.message.includes('Fio w1 aponta para o pino NAO_EXISTE inexistente em led1'))).toBe(true);
      expect(res.issues.some((i) => i.message.includes('Fio w2 aponta para o componente inexistente "fantasma"'))).toBe(true);
    }
  });

  it('rejects duplicate component or wire IDs', () => {
    const res = validateProject({
      schemaVersion: 2,
      id: 'p1',
      name: 'Dup',
      description: '',
      viewMode: 'workbench',
      components: [
        { id: 'led1', type: 'led', label: 'L1', position: [0, 0, 0], rotationY: 0 },
        { id: 'led1', type: 'led', label: 'L2', position: [0.1, 0, 0], rotationY: 0 },
      ],
      wires: [
        { id: 'w1', fromComponentId: 'led1', fromPinId: 'A', toComponentId: 'led1', toPinId: 'K', color: '#ef4444' },
        { id: 'w1', fromComponentId: 'led1', fromPinId: 'A', toComponentId: 'led1', toPinId: 'K', color: '#ef4444' },
      ],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.some((i) => i.message.includes('ID de componente duplicado'))).toBe(true);
      expect(res.issues.some((i) => i.message.includes('ID de fio duplicado'))).toBe(true);
    }
  });

  it('rejects invalid props and out-of-range coordinates', () => {
    const res = validateProject({
      schemaVersion: 2,
      id: 'p1',
      name: 'Props',
      description: '',
      viewMode: 'workbench',
      components: [
        { id: 'r1', type: 'resistor', label: 'R', position: [999, 0, 0], rotationY: Number.NaN, props: { resistanceOhm: -5 } },
        { id: 'pot1', type: 'potentiometer', label: 'P', position: [0, 0, 0], rotationY: 0, props: { potValue: 2 } },
      ],
      wires: [],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.length).toBeGreaterThanOrEqual(4);
  });

  it('enforces hard limits (file size, components, wires, code)', () => {
    const big = parseProjectFile('{}', PROJECT_LIMITS.fileBytes + 1);
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.issues[0].message).toContain('excede o limite');

    const manyComps = Array.from({ length: PROJECT_LIMITS.components + 1 }, (_, i) => ({
      id: `c${i}`,
      type: 'led',
      label: 'L',
      position: [0, 0, 0],
      rotationY: 0,
    }));
    const compRes = validateProject({
      schemaVersion: 2,
      id: 'p1',
      name: 'Muitos',
      description: '',
      viewMode: 'workbench',
      components: manyComps,
      wires: [],
    });
    expect(compRes.ok).toBe(false);

    const longCode = validateProject({
      schemaVersion: 2,
      id: 'p1',
      name: 'Codigo',
      description: '',
      viewMode: 'workbench',
      components: [{ id: 'u1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0, props: { code: 'a'.repeat(PROJECT_LIMITS.codeChars + 1) } }],
      wires: [],
    });
    expect(longCode.ok).toBe(false);
  });

  it('rejects future schemaVersion with upgrade hint', () => {
    const res = validateProject({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, id: 'p', name: 'N', description: '', viewMode: 'workbench', components: [], wires: [] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].message).toContain('versão mais nova');
  });

  it('preserves optional thermal props (heatsink, fan) and ambientTempC while keeping v2 backward compatibility', () => {
    const res = validateProject({
      schemaVersion: 2,
      id: 'therm-proj',
      name: 'Projeto Térmico',
      description: '',
      viewMode: 'workbench',
      ambientTempC: 35,
      components: [
        {
          id: 'r1',
          type: 'resistor',
          label: 'R1',
          position: [0, 0, 0],
          rotationY: 0,
          props: { resistanceOhm: 47, heatsink: true, fan: true },
        },
      ],
      wires: [],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.ambientTempC).toBe(35);
      expect(res.project.components[0].props?.heatsink).toBe(true);
      expect(res.project.components[0].props?.fan).toBe(true);
    }
  });
});
