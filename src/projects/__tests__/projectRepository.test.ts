import { describe, expect, it, vi } from 'vitest';
import {
  createLocalStorageBackend,
  createProjectRepository,
  LEGACY_STORAGE_KEY,
  StorageQuotaError,
  type ProjectStorageBackend,
  type StoredProjectRow,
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

function createMemoryBackend(): ProjectStorageBackend & {
  rawProjects: Map<string, StoredProjectRow>;
  rawBinaries: Map<string, string>;
  rawThumbnails: Map<string, string>;
} {
  const rawProjects = new Map<string, StoredProjectRow>();
  const rawBinaries = new Map<string, string>();
  const rawThumbnails = new Map<string, string>();
  return {
    rawProjects,
    rawBinaries,
    rawThumbnails,
    getAllProjects: async () => [...rawProjects.values()],
    putProject: async (p) => { rawProjects.set(p.id, structuredClone(p)); },
    deleteProject: async (id) => { rawProjects.delete(id); },
    getBinary: async (h) => rawBinaries.get(h) ?? null,
    putBinary: async (h, c) => { rawBinaries.set(h, c); },
    getThumbnail: async (id) => rawThumbnails.get(id) ?? null,
    putThumbnail: async (id, dataUrl) => { rawThumbnails.set(id, dataUrl); },
    deleteThumbnail: async (id) => { rawThumbnails.delete(id); },
    getAllThumbnails: async () => Object.fromEntries(rawThumbnails.entries()),
  };
}

const SAMPLE_THUMB = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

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

  it('stores thumbnails in separate store without altering SimProject schema and deletes them on remove', async () => {
    const backend = createMemoryBackend();
    let clock = 1_700_000_000_000;
    const repo = createProjectRepository(backend, null, { now: () => clock });
    const proj: SimProject = { ...structuredClone(STARTER_PROJECTS[0]), id: 'thumb-proj' };

    await repo.save(proj, { thumbnail: SAMPLE_THUMB });

    // Stored project row must NOT contain thumbnail; it lives in the separate thumbnail store
    expect('thumbnail' in backend.rawProjects.get('thumb-proj')!).toBe(false);
    expect(backend.rawThumbnails.get('thumb-proj')).toBe(SAMPLE_THUMB);
    expect(await repo.getThumbnail('thumb-proj')).toBe(SAMPLE_THUMB);

    const entries = await repo.listEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].project.id).toBe('thumb-proj');
    expect(entries[0].thumbnail).toBe(SAMPLE_THUMB);
    expect(entries[0].updatedAt).toBe(clock);
    expect('thumbnail' in entries[0].project).toBe(false);

    clock += 5000;
    await repo.save({ ...proj, name: 'Renomeado' });
    // Saving without thumbnail option preserves existing thumbnail and updates timestamp
    const entriesAfterRename = await repo.listEntries();
    expect(entriesAfterRename[0].thumbnail).toBe(SAMPLE_THUMB);
    expect(entriesAfterRename[0].updatedAt).toBe(clock);

    await repo.remove('thumb-proj');
    expect(await repo.getThumbnail('thumb-proj')).toBeNull();
    expect(backend.rawThumbnails.size).toBe(0);
  });

  it('requests navigator.storage.persist() once on the first write and never on reads', async () => {
    const backend = createMemoryBackend();
    const requestPersist = vi.fn(async () => true);
    const repo = createProjectRepository(backend, null, { requestPersist });

    await repo.list();
    await repo.listEntries();
    expect(requestPersist).not.toHaveBeenCalled();

    const p1 = { ...structuredClone(STARTER_PROJECTS[0]), id: 'p-1' };
    const p2 = { ...structuredClone(STARTER_PROJECTS[0]), id: 'p-2' };
    await repo.save(p1);
    expect(requestPersist).toHaveBeenCalledTimes(1);

    await repo.save(p2);
    await repo.putThumbnail('p-2', SAMPLE_THUMB);
    expect(requestPersist).toHaveBeenCalledTimes(1);
  });

  it('rolls back importEntries atomically if a write fails mid-import', async () => {
    const backend = createMemoryBackend();
    const existing = { ...structuredClone(STARTER_PROJECTS[0]), id: 'existing-1', name: 'Original' };
    const repo = createProjectRepository(backend);
    await repo.save(existing, { thumbnail: SAMPLE_THUMB, updatedAt: 1000 });

    let writeCount = 0;
    const failingBackend: ProjectStorageBackend = {
      ...backend,
      putProject: async (p) => {
        writeCount += 1;
        if (writeCount === 2) {
          throw new StorageQuotaError();
        }
        await backend.putProject(p);
      },
    };
    const failingRepo = createProjectRepository(failingBackend);

    await expect(
      failingRepo.importEntries([
        { project: { ...existing, name: 'Modificado' }, thumbnail: null, updatedAt: 2000 },
        { project: { ...structuredClone(STARTER_PROJECTS[0]), id: 'new-2', name: 'Novo 2' }, updatedAt: 3000 },
      ]),
    ).rejects.toBeInstanceOf(StorageQuotaError);

    const after = await repo.listEntries();
    expect(after).toHaveLength(1);
    expect(after[0].project.id).toBe('existing-1');
    expect(after[0].project.name).toBe('Original');
    expect(after[0].thumbnail).toBe(SAMPLE_THUMB);
    expect(after[0].updatedAt).toBe(1000);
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
      getThumbnail: async () => null,
      putThumbnail: async () => {},
      deleteThumbnail: async () => {},
      getAllThumbnails: async () => ({}),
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
