import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { PlacedComponent, WireConnection } from '../catalog/components';
import {
  parseBackupFile,
  readLastBackupExportAt,
  recordLastBackupExportAt,
  serializeBackup,
} from '../projects/backup';
import {
  getDefaultProjectRepository,
  type SavedProjectEntry,
  StorageQuotaError,
} from '../projects/projectRepository';
import { CURRENT_SCHEMA_VERSION, parseProjectFile } from '../projects/projectSchema';
import {
  ADVANCED_PROJECTS,
  BLANK_PROJECT,
  duplicateProject,
  type SimProject,
  STARTER_PROJECTS,
  type WorkspaceViewMode,
} from '../projects/projectStore';
import { type ArenaConfig, createDefaultArenaConfig } from '../scene/arenaConfig';
import type { SimBridge } from '../sim/simBridge';
import { DEFAULT_AMBIENT_TEMP_C } from '../sim/thermal';

export interface AlertBannerState {
  title: string;
  details: string[];
  offerExport?: boolean;
}

export interface BackupImportOutcome {
  ok: boolean;
  importedCount?: number;
}

interface UseProjectManagerOptions {
  bridge: SimBridge;
  components: PlacedComponent[];
  wires: WireConnection[];
  resetHistory: (snapshot: { components: PlacedComponent[]; wires: WireConnection[] }) => void;
  onProjectLoaded: (firstComponentId: string | null) => void;
  captureThumbnail?: () => string | null;
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function slugifyFilename(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'projeto';
}

export function useProjectManager({
  bridge,
  components,
  wires,
  resetHistory,
  onProjectLoaded,
  captureThumbnail,
}: UseProjectManagerOptions) {
  const [savedEntries, setSavedEntries] = useState<SavedProjectEntry[]>([]);
  const [lastBackupExportAt, setLastBackupExportAt] = useState<number | null>(() => readLastBackupExportAt());
  const [alertBanner, setAlertBanner] = useState<AlertBannerState | null>(null);
  const [currentProjectId, setCurrentProjectId] = useState<string>(STARTER_PROJECTS[0].id);
  const [projectName, setProjectName] = useState<string>(STARTER_PROJECTS[0].name);
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>(STARTER_PROJECTS[0].viewMode);
  const [arenaConfig, setArenaConfig] = useState<ArenaConfig>(() =>
    STARTER_PROJECTS[0].arenaConfig
      ? structuredClone(STARTER_PROJECTS[0].arenaConfig)
      : createDefaultArenaConfig(),
  );
  const [workbenchPhysics, setWorkbenchPhysics] = useState(false);

  const savedProjects = useMemo(() => savedEntries.map((e) => e.project), [savedEntries]);

  const allProjects = useMemo(
    () => [BLANK_PROJECT, ...STARTER_PROJECTS, ...ADVANCED_PROJECTS, ...savedProjects],
    [savedProjects],
  );

  useEffect(() => {
    let active = true;
    getDefaultProjectRepository()
      .listEntries()
      .then((list) => {
        if (active) setSavedEntries(list);
      })
      .catch((err) => {
        if (!active) return;
        setAlertBanner({
          title: 'Não foi possível carregar os projetos salvos',
          details: [err instanceof Error ? err.message : String(err)],
        });
      });
    return () => {
      active = false;
    };
  }, []);

  const loadProject = useCallback(
    (proj: SimProject) => {
      bridge.setRunning(false);
      setCurrentProjectId(proj.id);
      setProjectName(proj.name);
      setViewMode(proj.viewMode);
      setArenaConfig(proj.arenaConfig ? structuredClone(proj.arenaConfig) : createDefaultArenaConfig());
      const clonedComps = structuredClone(proj.components);
      const clonedWires = structuredClone(proj.wires);
      resetHistory({ components: clonedComps, wires: clonedWires });
      onProjectLoaded(clonedComps[0]?.id ?? null);
      bridge.setAmbientTempC(proj.ambientTempC ?? DEFAULT_AMBIENT_TEMP_C);
      bridge.syncCircuit(clonedComps, clonedWires, true);
    },
    [bridge, resetHistory, onProjectLoaded],
  );

  const isSavedProject = savedProjects.some((p) => p.id === currentProjectId);

  const handleSaveProject = useCallback(async (): Promise<boolean> => {
    const builtIn = [BLANK_PROJECT, ...STARTER_PROJECTS, ...ADVANCED_PROJECTS].find(
      (p) => p.id === currentProjectId,
    );
    const saveId = builtIn ? uid('proj') : currentProjectId;
    const trimmed = projectName.trim();
    const saveName = builtIn
      ? trimmed && trimmed !== builtIn.name
        ? trimmed
        : builtIn.id === BLANK_PROJECT.id
          ? 'Novo Projeto'
          : `${builtIn.name} (Meu)`
      : trimmed || 'Projeto sem nome';

    const proj: SimProject = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: saveId,
      name: saveName,
      description: 'Projeto salvo no navegador',
      viewMode,
      components: structuredClone(components),
      wires: structuredClone(wires),
      arenaConfig: structuredClone(arenaConfig),
      ...(bridge.ambientTempC !== DEFAULT_AMBIENT_TEMP_C ? { ambientTempC: bridge.ambientTempC } : {}),
    };
    const thumbnail = captureThumbnail?.() ?? undefined;
    try {
      const repo = getDefaultProjectRepository();
      await repo.save(proj, thumbnail ? { thumbnail } : undefined);
      const nextEntries = await repo.listEntries();
      setSavedEntries(nextEntries);
      setCurrentProjectId(saveId);
      setProjectName(saveName);
      setAlertBanner(null);
      return true;
    } catch (err) {
      setAlertBanner({
        title: err instanceof StorageQuotaError ? 'Armazenamento do navegador cheio' : 'Falha ao salvar projeto',
        details: [err instanceof Error ? err.message : String(err)],
        offerExport: err instanceof StorageQuotaError,
      });
      return false;
    }
  }, [currentProjectId, projectName, viewMode, components, wires, arenaConfig, bridge, captureThumbnail]);

  const handleDuplicateProject = useCallback(async () => {
    const current: SimProject = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: currentProjectId,
      name: projectName.trim() || 'Projeto',
      description: 'Projeto duplicado',
      viewMode,
      components,
      wires,
      arenaConfig,
      ...(bridge.ambientTempC !== DEFAULT_AMBIENT_TEMP_C ? { ambientTempC: bridge.ambientTempC } : {}),
    };
    const copy = duplicateProject(current, uid('proj'));
    const thumbnail = captureThumbnail?.() ?? undefined;
    try {
      const repo = getDefaultProjectRepository();
      await repo.save(copy, thumbnail ? { thumbnail } : undefined);
      const nextEntries = await repo.listEntries();
      setSavedEntries(nextEntries);
      loadProject(copy);
      setAlertBanner(null);
    } catch (err) {
      setAlertBanner({
        title: err instanceof StorageQuotaError ? 'Armazenamento do navegador cheio' : 'Falha ao duplicar projeto',
        details: [err instanceof Error ? err.message : String(err)],
        offerExport: err instanceof StorageQuotaError,
      });
    }
  }, [currentProjectId, projectName, viewMode, components, wires, arenaConfig, bridge, captureThumbnail, loadProject]);

  const handleDeleteSavedProjectById = useCallback(
    async (id: string) => {
      try {
        const repo = getDefaultProjectRepository();
        await repo.remove(id);
        const nextEntries = await repo.listEntries();
        setSavedEntries(nextEntries);
        if (id === currentProjectId) {
          loadProject(BLANK_PROJECT);
        }
        setAlertBanner(null);
      } catch (err) {
        setAlertBanner({
          title: 'Falha ao excluir projeto',
          details: [err instanceof Error ? err.message : String(err)],
        });
      }
    },
    [currentProjectId, loadProject],
  );

  const handleDeleteSavedProject = useCallback(async () => {
    if (!isSavedProject) return;
    await handleDeleteSavedProjectById(currentProjectId);
  }, [isSavedProject, currentProjectId, handleDeleteSavedProjectById]);

  const handleRenameSavedProject = useCallback(
    async (id: string, nextName: string): Promise<boolean> => {
      const trimmed = nextName.trim();
      if (!trimmed) return false;
      const entry = savedEntries.find((e) => e.project.id === id);
      if (!entry) return false;
      const updated: SimProject = {
        ...structuredClone(entry.project),
        schemaVersion: CURRENT_SCHEMA_VERSION,
        name: trimmed.slice(0, 120),
      };
      try {
        const repo = getDefaultProjectRepository();
        await repo.save(updated);
        const nextEntries = await repo.listEntries();
        setSavedEntries(nextEntries);
        if (id === currentProjectId) {
          setProjectName(updated.name);
        }
        setAlertBanner(null);
        return true;
      } catch (err) {
        setAlertBanner({
          title: err instanceof StorageQuotaError ? 'Armazenamento do navegador cheio' : 'Falha ao renomear projeto',
          details: [err instanceof Error ? err.message : String(err)],
          offerExport: err instanceof StorageQuotaError,
        });
        return false;
      }
    },
    [savedEntries, currentProjectId],
  );

  const handleDuplicateSavedProject = useCallback(
    async (id: string): Promise<SimProject | null> => {
      const entry = savedEntries.find((e) => e.project.id === id);
      if (!entry) return null;
      const copy = duplicateProject(entry.project, uid('proj'));
      try {
        const repo = getDefaultProjectRepository();
        await repo.save(copy, entry.thumbnail ? { thumbnail: entry.thumbnail } : undefined);
        const nextEntries = await repo.listEntries();
        setSavedEntries(nextEntries);
        setAlertBanner(null);
        return copy;
      } catch (err) {
        setAlertBanner({
          title: err instanceof StorageQuotaError ? 'Armazenamento do navegador cheio' : 'Falha ao duplicar projeto',
          details: [err instanceof Error ? err.message : String(err)],
          offerExport: err instanceof StorageQuotaError,
        });
        return null;
      }
    },
    [savedEntries],
  );

  const exportProjectJson = useCallback((proj: SimProject) => {
    const payload: SimProject = {
      ...proj,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
    triggerJsonDownload(`${slugifyFilename(proj.name)}.dycth.json`, JSON.stringify(payload, null, 2));
  }, []);

  const handleExportJson = useCallback(() => {
    exportProjectJson({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: currentProjectId,
      name: projectName,
      description: 'Exportado do DycTh Lab 3D',
      viewMode,
      components,
      wires,
      arenaConfig,
      ...(bridge.ambientTempC !== DEFAULT_AMBIENT_TEMP_C ? { ambientTempC: bridge.ambientTempC } : {}),
    });
  }, [exportProjectJson, currentProjectId, projectName, viewMode, components, wires, arenaConfig, bridge]);

  const handleExportAllBackup = useCallback((): boolean => {
    const now = Date.now();
    const dateSlug = new Date(now).toISOString().slice(0, 10);
    const json = serializeBackup(savedEntries, now);
    triggerJsonDownload(`dycth-backup-${dateSlug}.json`, json);
    recordLastBackupExportAt(now);
    setLastBackupExportAt(now);
    return true;
  }, [savedEntries]);

  const handleImportBackupFile = useCallback(async (file: File): Promise<BackupImportOutcome> => {
    try {
      const text = await file.text();
      const parsed = parseBackupFile(text, file.size);
      if (!parsed.ok) {
        setAlertBanner({
          title: `Backup inválido ("${file.name}") — nenhuma alteração foi aplicada`,
          details: parsed.issues.slice(0, 12).map((iss) => `${iss.path}: ${iss.message}`),
        });
        return { ok: false };
      }

      const repo = getDefaultProjectRepository();
      const nextEntries = await repo.importEntries(parsed.backup.entries);
      setSavedEntries(nextEntries);
      setAlertBanner(null);
      return { ok: true, importedCount: parsed.backup.entries.length };
    } catch (err) {
      setAlertBanner({
        title:
          err instanceof StorageQuotaError
            ? 'Armazenamento cheio ao importar backup — nenhuma alteração foi aplicada'
            : `Falha ao importar backup "${file.name}"`,
        details: [err instanceof Error ? err.message : String(err)],
        offerExport: err instanceof StorageQuotaError,
      });
      return { ok: false };
    }
  }, []);

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseProjectFile(text, file.size);
      if (!result.ok) {
        setAlertBanner({
          title: `Não foi possível importar "${file.name}"`,
          details: result.issues.slice(0, 8).map((iss) => `${iss.path}: ${iss.message}`),
        });
        return;
      }
      setAlertBanner(null);
      loadProject({ ...result.project, id: uid('import') });
    } catch (err) {
      setAlertBanner({
        title: `Falha ao ler "${file.name}"`,
        details: [err instanceof Error ? err.message : String(err)],
      });
    }
  };

  return {
    savedEntries,
    savedProjects,
    allProjects,
    lastBackupExportAt,
    alertBanner,
    setAlertBanner,
    currentProjectId,
    projectName,
    setProjectName,
    viewMode,
    setViewMode,
    arenaConfig,
    setArenaConfig,
    workbenchPhysics,
    setWorkbenchPhysics,
    isSavedProject,
    loadProject,
    handleSaveProject,
    handleDuplicateProject,
    handleDeleteSavedProject,
    handleDeleteSavedProjectById,
    handleRenameSavedProject,
    handleDuplicateSavedProject,
    exportProjectJson,
    handleExportJson,
    handleExportAllBackup,
    handleImportBackupFile,
    handleImportJson,
  };
}
