import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { PlacedComponent, WireConnection } from '../catalog/components';
import { StorageQuotaError } from '../projects/projectRepository';
import { CURRENT_SCHEMA_VERSION, parseProjectFile } from '../projects/projectSchema';
import {
  ADVANCED_PROJECTS,
  BLANK_PROJECT,
  deleteSavedProject,
  duplicateProject,
  loadSavedProjects,
  saveProjectToStorage,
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

interface UseProjectManagerOptions {
  bridge: SimBridge;
  components: PlacedComponent[];
  wires: WireConnection[];
  resetHistory: (snapshot: { components: PlacedComponent[]; wires: WireConnection[] }) => void;
  onProjectLoaded: (firstComponentId: string | null) => void;
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function useProjectManager({
  bridge,
  components,
  wires,
  resetHistory,
  onProjectLoaded,
}: UseProjectManagerOptions) {
  const [savedProjects, setSavedProjects] = useState<SimProject[]>([]);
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

  const allProjects = useMemo(
    () => [BLANK_PROJECT, ...STARTER_PROJECTS, ...ADVANCED_PROJECTS, ...savedProjects],
    [savedProjects],
  );

  useEffect(() => {
    let active = true;
    loadSavedProjects()
      .then((list) => {
        if (active) setSavedProjects(list);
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

  const handleSaveProject = async () => {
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
    try {
      const next = await saveProjectToStorage(proj);
      setSavedProjects(next);
      setCurrentProjectId(saveId);
      setProjectName(saveName);
      setAlertBanner(null);
    } catch (err) {
      setAlertBanner({
        title: err instanceof StorageQuotaError ? 'Armazenamento do navegador cheio' : 'Falha ao salvar projeto',
        details: [err instanceof Error ? err.message : String(err)],
        offerExport: err instanceof StorageQuotaError,
      });
    }
  };

  const handleDuplicateProject = async () => {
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
    try {
      const next = await saveProjectToStorage(copy);
      setSavedProjects(next);
      loadProject(copy);
      setAlertBanner(null);
    } catch (err) {
      setAlertBanner({
        title: err instanceof StorageQuotaError ? 'Armazenamento do navegador cheio' : 'Falha ao duplicar projeto',
        details: [err instanceof Error ? err.message : String(err)],
        offerExport: err instanceof StorageQuotaError,
      });
    }
  };

  const handleDeleteSavedProject = async () => {
    if (!isSavedProject) return;
    try {
      const next = await deleteSavedProject(currentProjectId);
      setSavedProjects(next);
      loadProject(BLANK_PROJECT);
      setAlertBanner(null);
    } catch (err) {
      setAlertBanner({
        title: 'Falha ao excluir projeto',
        details: [err instanceof Error ? err.message : String(err)],
      });
    }
  };

  const handleExportJson = () => {
    const proj: SimProject = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: currentProjectId,
      name: projectName,
      description: 'Exportado do DycTh Lab 3D',
      viewMode,
      components,
      wires,
      arenaConfig,
      ...(bridge.ambientTempC !== DEFAULT_AMBIENT_TEMP_C ? { ambientTempC: bridge.ambientTempC } : {}),
    };
    const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.dycth.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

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
    savedProjects,
    allProjects,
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
    handleExportJson,
    handleImportJson,
  };
}
