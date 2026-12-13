import { sha256Hex } from '../sim/hash';
import { ESP32_PRESETS } from '../sim/mcu/esp32Presets';
import { RP2040_PRESETS } from '../sim/mcu/rp2040Presets';
import { RPI_PYTHON_PRESETS } from '../sim/mcu/rpiPresets';
import { FIRMWARE_PRESETS } from '../sim/presets';
import { CURRENT_SCHEMA_VERSION, validateProject } from './projectSchema';
import type { SimProject } from './projectStore';

export const LEGACY_STORAGE_KEY = 'dycth_saved_projects_v1';
const FALLBACK_PROJECTS_KEY = 'dycth_saved_projects_v2';
const FALLBACK_BINARIES_KEY = 'dycth_binary_cache_v1';
const FALLBACK_THUMBNAILS_KEY = 'dycth_thumbnails_v1';
const IDB_NAME = 'dycth_db';
const IDB_VERSION = 2;

export class StorageQuotaError extends Error {
  constructor(cause?: unknown) {
    super('Espaço de armazenamento cheio. Exporte o projeto (.dycth.json) ou apague projetos antigos para liberar espaço.');
    this.name = 'StorageQuotaError';
    if (cause !== undefined) this.cause = cause;
  }
}

export type StoredProjectRow = SimProject & { _savedOrder?: number; _updatedAt?: number };

export interface SavedProjectEntry {
  project: SimProject;
  updatedAt: number;
  thumbnail: string | null;
}

export interface SaveProjectOptions {
  thumbnail?: string | null;
  updatedAt?: number;
}

export interface ImportProjectEntry {
  project: SimProject;
  thumbnail?: string | null;
  updatedAt?: number;
}

export interface ProjectStorageBackend {
  getAllProjects(): Promise<unknown[]>;
  putProject(project: StoredProjectRow): Promise<void>;
  deleteProject(id: string): Promise<void>;
  getBinary(hash: string): Promise<string | null>;
  putBinary(hash: string, content: string): Promise<void>;
  getThumbnail(id: string): Promise<string | null>;
  putThumbnail(id: string, dataUrl: string): Promise<void>;
  deleteThumbnail(id: string): Promise<void>;
  getAllThumbnails(): Promise<Record<string, string>>;
}

export interface ProjectRepositoryOptions {
  requestPersist?: () => Promise<boolean> | boolean;
  now?: () => number;
}

export interface ProjectRepository {
  list(): Promise<SimProject[]>;
  listEntries(): Promise<SavedProjectEntry[]>;
  save(project: SimProject, options?: SaveProjectOptions): Promise<SimProject[]>;
  remove(id: string): Promise<SimProject[]>;
  getBinary(hash: string): Promise<string | null>;
  putBinary(hash: string, content: string): Promise<void>;
  getThumbnail(id: string): Promise<string | null>;
  putThumbnail(id: string, dataUrl: string): Promise<void>;
  deleteThumbnail(id: string): Promise<void>;
  getAllThumbnails(): Promise<Record<string, string>>;
  importEntries(entries: ImportProjectEntry[]): Promise<SavedProjectEntry[]>;
}

function defaultRequestStoragePersist(): Promise<boolean> {
  if (typeof navigator === 'undefined') return Promise.resolve(false);
  const persist = navigator.storage?.persist;
  if (typeof persist !== 'function') return Promise.resolve(false);
  return persist.call(navigator.storage).catch(() => false);
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014;
}

function wrapQuota<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((err) => {
    if (isQuotaError(err)) throw new StorageQuotaError(err);
    throw err;
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function createIndexedDbBackend(factory: IDBFactory = globalThis.indexedDB): ProjectStorageBackend {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = factory.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('binaries')) db.createObjectStore('binaries', { keyPath: 'hash' });
          if (!db.objectStoreNames.contains('thumbnails')) db.createObjectStore('thumbnails', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          dbPromise = null;
          reject(req.error);
        };
      });
    }
    return dbPromise;
  };
  const tx = async <T>(
    store: 'projects' | 'binaries' | 'thumbnails',
    mode: IDBTransactionMode,
    run: (s: IDBObjectStore) => IDBRequest<T>,
  ) => wrapQuota(async () => idbReq(run((await open()).transaction(store, mode).objectStore(store))));

  return {
    getAllProjects: () => tx('projects', 'readonly', (s) => s.getAll()),
    putProject: async (project) => { await tx('projects', 'readwrite', (s) => s.put(project)); },
    deleteProject: async (id) => { await tx('projects', 'readwrite', (s) => s.delete(id)); },
    getBinary: async (hash) => {
      const row = await tx<{ hash: string; content: string } | undefined>('binaries', 'readonly', (s) => s.get(hash));
      return row?.content ?? null;
    },
    putBinary: async (hash, content) => { await tx('binaries', 'readwrite', (s) => s.put({ hash, content })); },
    getThumbnail: async (id) => {
      const row = await tx<{ id: string; dataUrl: string } | undefined>('thumbnails', 'readonly', (s) => s.get(id));
      return row?.dataUrl ?? null;
    },
    putThumbnail: async (id, dataUrl) => { await tx('thumbnails', 'readwrite', (s) => s.put({ id, dataUrl })); },
    deleteThumbnail: async (id) => { await tx('thumbnails', 'readwrite', (s) => s.delete(id)); },
    getAllThumbnails: async () => {
      const rows = await tx<Array<{ id: string; dataUrl: string }>>('thumbnails', 'readonly', (s) => s.getAll());
      const out: Record<string, string> = {};
      for (const row of rows) {
        if (row && typeof row.id === 'string' && typeof row.dataUrl === 'string') {
          out[row.id] = row.dataUrl;
        }
      }
      return out;
    },
  };
}

export function createLocalStorageBackend(storage: Storage): ProjectStorageBackend {
  const readMap = <T>(key: string): Record<string, T> => {
    try {
      const raw = storage.getItem(key);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, T>) : {};
    } catch {
      return {};
    }
  };
  const writeMap = (key: string, data: Record<string, unknown>) =>
    wrapQuota(async () => { storage.setItem(key, JSON.stringify(data)); });

  return {
    getAllProjects: async () => Object.values(readMap<unknown>(FALLBACK_PROJECTS_KEY)),
    putProject: async (project) => {
      const map = readMap<StoredProjectRow>(FALLBACK_PROJECTS_KEY);
      map[project.id] = project;
      await writeMap(FALLBACK_PROJECTS_KEY, map);
    },
    deleteProject: async (id) => {
      const map = readMap<StoredProjectRow>(FALLBACK_PROJECTS_KEY);
      delete map[id];
      await writeMap(FALLBACK_PROJECTS_KEY, map);
    },
    getBinary: async (hash) => readMap<string>(FALLBACK_BINARIES_KEY)[hash] ?? null,
    putBinary: async (hash, content) => {
      const map = readMap<string>(FALLBACK_BINARIES_KEY);
      map[hash] = content;
      await writeMap(FALLBACK_BINARIES_KEY, map);
    },
    getThumbnail: async (id) => readMap<string>(FALLBACK_THUMBNAILS_KEY)[id] ?? null,
    putThumbnail: async (id, dataUrl) => {
      const map = readMap<string>(FALLBACK_THUMBNAILS_KEY);
      map[id] = dataUrl;
      await writeMap(FALLBACK_THUMBNAILS_KEY, map);
    },
    deleteThumbnail: async (id) => {
      const map = readMap<string>(FALLBACK_THUMBNAILS_KEY);
      if (!(id in map)) return;
      delete map[id];
      await writeMap(FALLBACK_THUMBNAILS_KEY, map);
    },
    getAllThumbnails: async () => readMap<string>(FALLBACK_THUMBNAILS_KEY),
  };
}

function resolvePresetBinary(presetId?: string): string | undefined {
  if (!presetId) return undefined;
  const avr = FIRMWARE_PRESETS.find((p) => p.id === presetId);
  if (avr) return avr.hex;
  const pico = Object.values(RP2040_PRESETS).find((p) => p.id === presetId);
  if (pico) return pico.binBase64;
  const esp = Object.values(ESP32_PRESETS).find((p) => p.id === presetId);
  if (esp) return esp.wasmBase64;
  const rpi = Object.values(RPI_PYTHON_PRESETS).find((p) => p.id === presetId);
  if (rpi) return rpi.code;
  return undefined;
}

async function stripBinaries(project: SimProject, backend: ProjectStorageBackend): Promise<SimProject> {
  const components = await Promise.all(
    project.components.map(async (c) => {
      if (!c.props?.hexOrBin) return c;
      const hash = c.props.binaryHash ?? (await sha256Hex(c.props.hexOrBin));
      await backend.putBinary(hash, c.props.hexOrBin);
      const { hexOrBin: _stripped, ...restProps } = c.props;
      return { ...c, props: { ...restProps, binaryHash: hash } };
    }),
  );
  return { ...project, schemaVersion: CURRENT_SCHEMA_VERSION, components };
}

async function rehydrateBinaries(project: SimProject, backend: ProjectStorageBackend): Promise<SimProject> {
  const components = await Promise.all(
    project.components.map(async (c) => {
      if (!c.props || c.props.hexOrBin) return c;
      const cached = c.props.binaryHash ? await backend.getBinary(c.props.binaryHash) : null;
      const restored = cached ?? resolvePresetBinary(c.props.firmwarePresetId);
      if (!restored) return c;
      return { ...c, props: { ...c.props, hexOrBin: restored } };
    }),
  );
  return { ...project, components };
}

let orderSeq = 0;

export function createProjectRepository(
  backend: ProjectStorageBackend,
  legacyStorage?: Storage | null,
  options?: ProjectRepositoryOptions,
): ProjectRepository {
  let migrated = false;
  let persistRequested = false;
  const now = options?.now ?? (() => Date.now());

  const requestPersistOnce = () => {
    if (persistRequested) return;
    persistRequested = true;
    const fn = options?.requestPersist ?? defaultRequestStoragePersist;
    try {
      void Promise.resolve(fn()).catch(() => {});
    } catch {
      /* Ignore persistence prompt failures */
    }
  };

  const migrateLegacyOnce = async () => {
    if (migrated) return;
    migrated = true;
    if (!legacyStorage) return;
    const raw = legacyStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(parsed)) return;

    const validIds: string[] = [];
    const migratedAt = now();
    for (let i = parsed.length - 1; i >= 0; i--) {
      const res = validateProject(parsed[i]);
      if (!res.ok) continue;
      requestPersistOnce();
      const stripped = await stripBinaries(res.project, backend);
      await backend.putProject({ ...stripped, _savedOrder: ++orderSeq, _updatedAt: migratedAt });
      validIds.push(stripped.id);
    }

    const stored = await backend.getAllProjects();
    const storedIds = new Set(
      stored.map((item) => (item && typeof item === 'object' && 'id' in item ? String((item as { id: unknown }).id) : '')),
    );
    if (validIds.every((id) => storedIds.has(id))) {
      legacyStorage.removeItem(LEGACY_STORAGE_KEY);
    }
  };

  const listEntries = async (): Promise<SavedProjectEntry[]> => {
    await migrateLegacyOnce();
    const [rows, thumbs] = await Promise.all([backend.getAllProjects(), backend.getAllThumbnails()]);
    const items: Array<{ order: number; updatedAt: number; project: SimProject }> = [];
    for (const row of rows) {
      const order =
        row && typeof row === 'object' && '_savedOrder' in row && typeof (row as { _savedOrder?: unknown })._savedOrder === 'number'
          ? (row as { _savedOrder: number })._savedOrder
          : 0;
      const updatedAt =
        row && typeof row === 'object' && '_updatedAt' in row && typeof (row as { _updatedAt?: unknown })._updatedAt === 'number'
          ? (row as { _updatedAt: number })._updatedAt
          : 0;
      const res = validateProject(row);
      if (res.ok) items.push({ order, updatedAt, project: await rehydrateBinaries(res.project, backend) });
    }
    items.sort((a, b) => b.updatedAt - a.updatedAt || b.order - a.order);
    return items.map((x) => ({
      project: x.project,
      updatedAt: x.updatedAt,
      thumbnail: thumbs[x.project.id] ?? null,
    }));
  };

  const list = async (): Promise<SimProject[]> => (await listEntries()).map((e) => e.project);

  return {
    list,
    listEntries,
    save: async (project, saveOptions) => {
      await migrateLegacyOnce();
      requestPersistOnce();
      const stripped = await stripBinaries(project, backend);
      const updatedAt = saveOptions?.updatedAt ?? now();
      await backend.putProject({ ...stripped, _savedOrder: ++orderSeq, _updatedAt: updatedAt });
      if (saveOptions?.thumbnail) {
        await backend.putThumbnail(project.id, saveOptions.thumbnail);
      } else if (saveOptions?.thumbnail === null) {
        await backend.deleteThumbnail(project.id);
      }
      return list();
    },
    remove: async (id) => {
      await migrateLegacyOnce();
      await backend.deleteProject(id);
      await backend.deleteThumbnail(id);
      return list();
    },
    getBinary: (hash) => backend.getBinary(hash),
    putBinary: (hash, content) => backend.putBinary(hash, content),
    getThumbnail: (id) => backend.getThumbnail(id),
    putThumbnail: async (id, dataUrl) => {
      requestPersistOnce();
      await backend.putThumbnail(id, dataUrl);
    },
    deleteThumbnail: (id) => backend.deleteThumbnail(id),
    getAllThumbnails: () => backend.getAllThumbnails(),
    importEntries: async (entries) => {
      await migrateLegacyOnce();
      if (entries.length === 0) return listEntries();
      requestPersistOnce();

      // Snapshot existing entries for atomic rollback if any write fails mid-import
      const before = await listEntries();
      const beforeById = new Map(before.map((e) => [e.project.id, e]));
      const touchedIds: string[] = [];

      try {
        for (const entry of entries) {
          touchedIds.push(entry.project.id);
          const stripped = await stripBinaries(entry.project, backend);
          const updatedAt = entry.updatedAt ?? now();
          await backend.putProject({ ...stripped, _savedOrder: ++orderSeq, _updatedAt: updatedAt });
          if (entry.thumbnail) {
            await backend.putThumbnail(entry.project.id, entry.thumbnail);
          } else {
            await backend.deleteThumbnail(entry.project.id);
          }
        }
      } catch (err) {
        // Best-effort rollback so no partial state persists
        for (const id of touchedIds) {
          const prev = beforeById.get(id);
          try {
            if (prev) {
              const restored = await stripBinaries(prev.project, backend);
              await backend.putProject({ ...restored, _savedOrder: ++orderSeq, _updatedAt: prev.updatedAt });
              if (prev.thumbnail) await backend.putThumbnail(id, prev.thumbnail);
              else await backend.deleteThumbnail(id);
            } else {
              await backend.deleteProject(id);
              await backend.deleteThumbnail(id);
            }
          } catch {
            /* Ignore secondary rollback failure */
          }
        }
        throw err;
      }

      return listEntries();
    },
  };
}

let defaultRepo: ProjectRepository | null = null;
let cachedStorageRef: Storage | null | undefined;

export function resetDefaultProjectRepository(): void {
  defaultRepo = null;
  cachedStorageRef = undefined;
}

export function getDefaultProjectRepository(): ProjectRepository {
  const ls = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  if (defaultRepo && cachedStorageRef === ls) return defaultRepo;
  cachedStorageRef = ls;

  if (typeof globalThis.indexedDB !== 'undefined') {
    const idb = createIndexedDbBackend(globalThis.indexedDB);
    const safeBackend: ProjectStorageBackend = ls
      ? {
          getAllProjects: () => idb.getAllProjects().catch(() => createLocalStorageBackend(ls).getAllProjects()),
          putProject: (p) =>
            idb.putProject(p).catch((err) => {
              if (err instanceof StorageQuotaError) throw err;
              return createLocalStorageBackend(ls).putProject(p);
            }),
          deleteProject: (id) => idb.deleteProject(id).catch(() => createLocalStorageBackend(ls).deleteProject(id)),
          getBinary: (h) => idb.getBinary(h).catch(() => createLocalStorageBackend(ls).getBinary(h)),
          putBinary: (h, c) =>
            idb.putBinary(h, c).catch((err) => {
              if (err instanceof StorageQuotaError) throw err;
              return createLocalStorageBackend(ls).putBinary(h, c);
            }),
          getThumbnail: (id) => idb.getThumbnail(id).catch(() => createLocalStorageBackend(ls).getThumbnail(id)),
          putThumbnail: (id, dataUrl) =>
            idb.putThumbnail(id, dataUrl).catch((err) => {
              if (err instanceof StorageQuotaError) throw err;
              return createLocalStorageBackend(ls).putThumbnail(id, dataUrl);
            }),
          deleteThumbnail: (id) =>
            idb.deleteThumbnail(id).catch(() => createLocalStorageBackend(ls).deleteThumbnail(id)),
          getAllThumbnails: () =>
            idb.getAllThumbnails().catch(() => createLocalStorageBackend(ls).getAllThumbnails()),
        }
      : idb;
    defaultRepo = createProjectRepository(safeBackend, ls);
  } else if (ls) {
    defaultRepo = createProjectRepository(createLocalStorageBackend(ls), ls);
  } else {
    const projects = new Map<string, StoredProjectRow>();
    const binaries = new Map<string, string>();
    const thumbnails = new Map<string, string>();
    defaultRepo = createProjectRepository({
      getAllProjects: async () => [...projects.values()],
      putProject: async (p) => { projects.set(p.id, p); },
      deleteProject: async (id) => { projects.delete(id); },
      getBinary: async (h) => binaries.get(h) ?? null,
      putBinary: async (h, c) => { binaries.set(h, c); },
      getThumbnail: async (id) => thumbnails.get(id) ?? null,
      putThumbnail: async (id, dataUrl) => { thumbnails.set(id, dataUrl); },
      deleteThumbnail: async (id) => { thumbnails.delete(id); },
      getAllThumbnails: async () => Object.fromEntries(thumbnails.entries()),
    });
  }
  return defaultRepo;
}
