import { describe, expect, it } from 'vitest';
import {
  createLocalStorageBackend,
  createProjectRepository,
  LEGACY_STORAGE_KEY,
  StorageQuotaError,
  type ProjectStorageBackend,
} from '../projectRepository';
import { STARTER_PROJECTS, type SimProject } from '../projectStore';

function createMemoryStorage(maxBytes = Infinity): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    removeItem: (k) => { map.delete(k); },
    setItem: (k, v) => {
      const total = [...map.entries()].reduce((acc, [key, val]) => acc + (key === k ? 0 : val.length), 0) + v.length;
      if (total > maxBytes) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, v);
    },
  };
}

function createMemoryBackend(): ProjectStorageBackend & { rawProjects: Map<string, SimProject>; rawBinaries: Map<string, string> } {
  const rawProjects = new Map<string, SimProject>();
  const rawBinaries = new Map<string, string>();
  return {
    rawProjects,
    rawBinaries,
    getAllProjects: async () => [...rawProjects.values()],
    putProject: async (p) => { rawProjects.set(p.id, structuredClone(p)); },
    deleteProject: async (id) => { rawProjects.delete(id); },
    getBinary: async (h) => rawBinaries.get(h) ?? null,
    putBinary: async (h, c) => { rawBinaries.set(h, c); },
  };
}

describe('projectRepository', () => {
  it('strips inline hexOrBin on save, stores it by binaryHash, and rehydrates on list', async () => {
    const backend = createMemoryBackend();
    const repo = createProjectRepository(backend);
    const starter = structuredClone(STARTER_PROJECTS[0]);
    const originalHex = starter.components[0].props!.hexOrBin!;

    const saved = await repo.save(starter);
    expect(saved).toHaveLength(1);
    expect(saved[0].components[0].props?.hexOrBin).toBe(originalHex);
    expect(saved[0].components[0].props?.binaryHash).toMatch(/^[0-9a-f]{64}$/);

    // Persisted record must NOT store hexOrBin inline
    const persisted = backend.rawProjects.get(starter.id)!;
    expect(persisted.components[0].props?.hexOrBin).toBeUndefined();
    expect(persisted.components[0].props?.binaryHash).toBe(saved[0].components[0].props?.binaryHash);
    expect(backend.rawBinaries.get(persisted.components[0].props!.binaryHash!)).toBe(originalHex);

    // Removing deletes project
    const afterDelete = await repo.remove(starter.id);
    expect(afterDelete).toEqual([]);
  });

  it('migrates legacy dycth_saved_projects_v1 and removes the old key only after confirming write', async () => {
    const legacy = createMemoryStorage();
    const legacyProj = { ...structuredClone(STARTER_PROJECTS[0]), id: 'legacy-1' };
    delete legacyProj.schemaVersion;
    legacy.setItem(LEGACY_STORAGE_KEY, JSON.stringify([legacyProj]));

    const backend = createMemoryBackend();
    const repo = createProjectRepository(backend, legacy);
    const list = await repo.list();

    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('legacy-1');
    expect(list[0].schemaVersion).toBe(2);
    expect(list[0].components[0].props?.hexOrBin).toBe(STARTER_PROJECTS[0].components[0].props?.hexOrBin);
    expect(legacy.getItem(LEGACY_STORAGE_KEY)).toBeNull();
  });

  it('keeps legacy key intact if backend does not confirm the migrated write', async () => {
    const legacy = createMemoryStorage();
    legacy.setItem(LEGACY_STORAGE_KEY, JSON.stringify([{ ...structuredClone(STARTER_PROJECTS[0]), id: 'legacy-2' }]));

    const flakyBackend: ProjectStorageBackend = {
      getAllProjects: async () => [], // pretends write did not stick
      putProject: async () => {},
      deleteProject: async () => {},
      getBinary: async () => null,
      putBinary: async () => {},
    };
    const repo = createProjectRepository(flakyBackend, legacy);
    await repo.list();

    expect(legacy.getItem(LEGACY_STORAGE_KEY)).not.toBeNull();
  });

  it('throws StorageQuotaError when storage quota is exceeded', async () => {
    const tinyStorage = createMemoryStorage(50);
    const repo = createProjectRepository(createLocalStorageBackend(tinyStorage));
    await expect(repo.save(structuredClone(STARTER_PROJECTS[0]))).rejects.toBeInstanceOf(StorageQuotaError);
  });
});
