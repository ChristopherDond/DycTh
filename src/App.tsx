import { type ChangeEvent, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPONENT_CATALOG,
  ComponentType,
  PlacedComponent,
  WireConnection,
  type WireRouteStyle,
} from './catalog/components';
import { ChallengeOverlay } from './components/ChallengeOverlay';
import { CommandPalette } from './components/CommandPalette';
import { ComponentPalette } from './components/ComponentPalette';
import { ControlPanel } from './components/ControlPanel';
import { EnvironmentBar, type WorkbenchEnvironmentValues } from './components/EnvironmentBar';
import { SelectionToolbar } from './components/SelectionToolbar';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { StartScreen } from './components/StartScreen';
import { TutorialOverlay } from './components/TutorialOverlay';
import { WebBluetoothLink } from './sim/link/webBluetoothLink';
import { WebSerialLink } from './sim/link/webSerialLink';
import { useCircuitHistory } from './hooks/useCircuitHistory';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { uid, useProjectManager } from './hooks/useProjectManager';
import { useSimulationController } from './hooks/useSimulationController';
import {
  ADVANCED_PROJECTS,
  BLANK_PROJECT,
  findFreeSlotXZ,
  type Note3D,
  type SimProject,
  STARTER_PROJECTS,
} from './projects/projectStore';
import { createNote3D } from './projects/annotations';
import {
  decodeProjectShareFragment,
  encodeProjectShareFragment,
  SHARE_HASH_PREFIX,
} from './projects/shareLink';
import { findBreadboardPinContacts, snapComponentToBreadboards } from './scene/breadboardSnap';
import { organizeWireRoutes } from './scene/wireRouting';
import { deleteSelectedComponents, translateSelectedComponents } from './scene/workbenchSelection';
import type { PendingWireStart } from './scene/WorkbenchScene';
import { ESP32_PRESETS } from './sim/mcu/esp32Presets';
import { RP2040_PRESETS } from './sim/mcu/rp2040Presets';
import { RPI_PYTHON_PRESETS } from './sim/mcu/rpiPresets';
import { FIRMWARE_PRESETS } from './sim/presets';
import { computePinXray, type PinHoverTarget } from './sim/pinXray';
import {
  type DiagnosticInstrumentKind,
  type DiagnosticInstrumentUsage,
  EMPTY_INSTRUMENT_USAGE,
} from './sim/sabotage';
import { DEFAULT_WORKBENCH_REALISM, type WorkbenchRealismConfig } from './sim/workbenchRealism';
import {
  buildChallengeReportJson,
  type ChallengeDefinition,
  evaluateChallenge,
  validateChallengeFile,
} from './tutorials/challenge';
import { evaluateTutorialStep, loadTutorialProgress, saveTutorialProgress } from './tutorials/engine';
import { TUTORIALS } from './tutorials/tutorials';
import type { TutorialDefinition } from './tutorials/types';
import { useI18n } from './i18n';
import { getComponentName, getLocalizedProjectMeta, localizeFault } from './i18n/content';
import { Button, cn, Dialog, Toast } from './ui';

const SceneCanvas = lazy(() =>
  import('./scene/SceneCanvas').then((m) => ({ default: m.SceneCanvas })),
);
const ModelInspectorPage = lazy(() =>
  import('./components/ModelInspectorPage').then((m) => ({ default: m.ModelInspectorPage })),
);
const SchematicModal = lazy(() =>
  import('./components/SchematicModal').then((m) => ({ default: m.SchematicModal })),
);

function readInspectParam(): { open: boolean; type?: ComponentType } {
  if (typeof window === 'undefined') return { open: false };
  const param = new URLSearchParams(window.location.search).get('inspect');
  if (param === null) return { open: false };
  const candidate = param as ComponentType;
  return {
    open: true,
    type: Object.prototype.hasOwnProperty.call(COMPONENT_CATALOG, candidate) ? candidate : undefined,
  };
}

export function App() {
  const { locale, isEn, toggleLocale, tr } = useI18n();
  const {
    components,
    wires,
    notes,
    canUndo,
    canRedo,
    commit,
    replace,
    beginDrag,
    endDrag,
    undo,
    redo,
    reset: resetHistory,
  } = useCircuitHistory({
    components: STARTER_PROJECTS[0].components,
    wires: STARTER_PROJECTS[0].wires,
    notes: STARTER_PROJECTS[0].notes ?? [],
  });

  const {
    bridge,
    telemetry,
    resetCounter,
    setResetCounter,
    muted,
    setMuted,
    volume,
    setVolume,
    relayClickEnabled,
    setRelayClickEnabled,
    speakerPinKey,
    setSpeakerPinKey,
    probeCaptureSlot,
    setProbeCaptureSlot,
    probeA,
    setProbeA,
    probeB,
    setProbeB,
  } = useSimulationController(components, wires);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [schematicOpen, setSchematicOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [boxSelectMode, setBoxSelectMode] = useState(false);
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: 'perspective' | 'top';
    seq: number;
  }>({ preset: 'perspective', seq: 0 });
  const [inspectorState, setInspectorState] = useState(() => readInspectParam());
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('dycth_theme_v1') === 'light'
        ? 'light'
        : 'dark';
    } catch {
      return 'dark';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('dycth_theme_v1', theme);
    } catch {
      /* Ignore storage write failure in private mode */
    }
  }, [theme]);
  const [view, setView] = useState<'home' | 'bench'>('home');
  const [hasOpenedBench, setHasOpenedBench] = useState(false);
  const captureThumbnailRef = useRef<(() => string | null) | null>(null);
  const captureThumbnail = useCallback(() => captureThumbnailRef.current?.() ?? null, []);
  const [tutorialProgress, setTutorialProgress] = useState(() => loadTutorialProgress());
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [pendingShareProject, setPendingShareProject] = useState<SimProject | null>(null);
  const [shareToast, setShareToast] = useState<{ tone: 'info' | 'success' | 'error'; title: string } | null>(null);
  const [activeChallenge, setActiveChallenge] = useState<ChallengeDefinition | null>(null);
  const [instrumentUsage, setInstrumentUsage] = useState<DiagnosticInstrumentUsage>(EMPTY_INSTRUMENT_USAGE);
  const [workbenchRealism, setWorkbenchRealism] = useState<WorkbenchRealismConfig>(DEFAULT_WORKBENCH_REALISM);
  const [envValues, setEnvValues] = useState<WorkbenchEnvironmentValues>({
    ambientTempC: 25,
    lux: 500,
    gasPpm: 80,
    soilMoisturePct: 45,
    showHandProxy: false,
  });
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const [selectedComponentIds, setSelectedComponentIds] = useState<string[]>(['uno']);
  const selectedComponentId = selectedComponentIds.length === 1 ? selectedComponentIds[0] : null;
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [pendingWireStart, setPendingWireStart] = useState<PendingWireStart | null>(null);
  const [wireColor, setWireColor] = useState<string>('#ef4444');
  const [wireRouteStyle, setWireRouteStyle] = useState<WireRouteStyle>('curved');
  const [hoverPin, setHoverPin] = useState<string | null>(null);
  const [hoverPinTarget, setHoverPinTarget] = useState<PinHoverTarget | null>(null);
  const handleHoverPinTarget = useCallback((next: PinHoverTarget | null) => {
    setHoverPinTarget((prev) => {
      if (prev === next) return prev;
      if (prev && next && prev.componentId === next.componentId && prev.pinId === next.pinId) {
        return prev;
      }
      return next;
    });
  }, []);

  const handleSelectComponent = useCallback((id: string | null, shiftKey = false) => {
    if (!id) {
      setSelectedComponentIds([]);
      return;
    }
    if (shiftKey) {
      setSelectedComponentIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      );
      return;
    }
    setSelectedComponentIds([id]);
  }, []);

  const handleBoxSelectComponents = useCallback((ids: string[]) => {
    setSelectedComponentIds(ids);
    if (ids.length > 0) setSelectedWireId(null);
  }, []);

  const handleProjectLoaded = useCallback(
    (firstComponentId: string | null) => {
      setSelectedComponentIds(firstComponentId ? [firstComponentId] : []);
      setSelectedWireId(null);
      setPendingWireStart(null);
      setHoverPin(null);
      setHoverPinTarget(null);
      setProbeCaptureSlot(null);
      setResetCounter((c) => c + 1);
    },
    [setProbeCaptureSlot, setResetCounter],
  );

  const {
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
    robotAssembly,
    setRobotAssembly,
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
  } = useProjectManager({
    bridge,
    components,
    wires,
    notes,
    resetHistory,
    onProjectLoaded: handleProjectLoaded,
    captureThumbnail,
  });

  // Clear 3D fault highlight after 3.5s
  useEffect(() => {
    if (highlightedIds.length === 0) return;
    const timer = window.setTimeout(() => setHighlightedIds([]), 3500);
    return () => window.clearTimeout(timer);
  }, [highlightedIds]);

  // Auto-dismiss share link toast
  useEffect(() => {
    if (!shareToast) return;
    const t = window.setTimeout(() => setShareToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [shareToast]);

  // Decode shareable project link from URL hash (#p=...)
  useEffect(() => {
    const checkHash = async () => {
      const hash = window.location.hash;
      if (!hash.startsWith(SHARE_HASH_PREFIX)) return;
      const res = await decodeProjectShareFragment(hash);
      if (res.ok) {
        setPendingShareProject(res.project);
      } else {
        setAlertBanner({
          title: tr('Link compartilhado inválido', 'Invalid share link'),
          details: [res.error],
        });
      }
    };
    void checkHash();
    const onHash = () => void checkHash();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [setAlertBanner]);

  // Sync C1 Chaos/Realism, C2 Sabotage Faults, and C4 Battery Sag into SimBridge worker
  useEffect(() => {
    bridge.setWorkbenchRealism(workbenchRealism);
  }, [bridge, workbenchRealism]);

  useEffect(() => {
    bridge.setSabotageFaults(activeChallenge?.sabotageFaults ?? []);
  }, [bridge, activeChallenge]);

  useEffect(() => {
    const sagOn = Boolean(arenaConfig.realism?.enabled && (arenaConfig.realism.batterySag ?? true));
    bridge.setBatterySag(sagOn);
  }, [bridge, arenaConfig.realism]);

  const handleInstrumentUsed = useCallback((kind: DiagnosticInstrumentKind) => {
    setInstrumentUsage((prev) => (prev[kind] ? prev : { ...prev, [kind]: true }));
  }, []);

  const handleChangeEnvironment = useCallback(
    (patch: Partial<WorkbenchEnvironmentValues>) => {
      setEnvValues((prev) => {
        const next = { ...prev, ...patch };
        if (patch.ambientTempC !== undefined) {
          bridge.setAmbientTempC(next.ambientTempC);
        }
        if (
          patch.ambientTempC !== undefined ||
          patch.lux !== undefined ||
          patch.gasPpm !== undefined ||
          patch.soilMoisturePct !== undefined
        ) {
          replace((cur) => {
            let changed = false;
            const nextComps = cur.components.map((c) => {
              if (
                patch.ambientTempC !== undefined &&
                (c.type === 'dht11' || c.type === 'dht22' || c.type === 'ds18b20' || c.type === 'bme280')
              ) {
                changed = true;
                return { ...c, props: { ...c.props, temperatureC: next.ambientTempC } };
              }
              if (patch.lux !== undefined && c.type === 'ldr') {
                changed = true;
                return { ...c, props: { ...c.props, lightLevel: +(next.lux / 1000).toFixed(3) } };
              }
              if (patch.gasPpm !== undefined && c.type === 'mq2_gas') {
                changed = true;
                return { ...c, props: { ...c.props, gasPpm: next.gasPpm } };
              }
              if (patch.soilMoisturePct !== undefined && c.type === 'soil_moisture') {
                changed = true;
                return { ...c, props: { ...c.props, soilMoisturePct: next.soilMoisturePct } };
              }
              return c;
            });
            return changed ? { ...cur, components: nextComps } : cur;
          });
        }
        return next;
      });
    },
    [bridge, replace],
  );

  const challengeEvaluation = useMemo(
    () =>
      activeChallenge
        ? evaluateChallenge(activeChallenge, { components, wires, telemetry, instrumentUsage })
        : null,
    [activeChallenge, components, wires, telemetry, instrumentUsage],
  );

  const pinXray = useMemo(
    () =>
      viewMode === 'workbench' && hoverPinTarget
        ? computePinXray(hoverPinTarget, components, wires, telemetry, activeChallenge?.sabotageFaults)
        : null,
    [viewMode, hoverPinTarget, components, wires, telemetry, activeChallenge?.sabotageFaults],
  );

  const activeTutorial: TutorialDefinition | null = useMemo(
    () => TUTORIALS.find((t) => t.id === tutorialProgress.activeTutorialId) ?? null,
    [tutorialProgress.activeTutorialId],
  );
  const activeStepIndex = activeTutorial
    ? Math.min(tutorialProgress.stepByTutorial[activeTutorial.id] ?? 0, activeTutorial.steps.length - 1)
    : 0;
  const activeStep = activeTutorial?.steps[activeStepIndex] ?? null;
  const activeStepSatisfied = useMemo(
    () => (activeStep ? evaluateTutorialStep(activeStep, { components, wires, telemetry }) : false),
    [activeStep, components, wires, telemetry],
  );

  const updateTutorialProgress = useCallback((updater: (prev: typeof tutorialProgress) => typeof tutorialProgress) => {
    setTutorialProgress((prev) => {
      const next = updater(prev);
      saveTutorialProgress(next);
      return next;
    });
  }, []);

  const handleStartTutorial = useCallback(
    (tut: TutorialDefinition) => {
      setHasOpenedBench(true);
      setView('bench');
      setViewMode('workbench');
      updateTutorialProgress((prev) => {
        const alreadyCompleted = prev.completedIds.includes(tut.id);
        return {
          ...prev,
          activeTutorialId: tut.id,
          stepByTutorial: {
            ...prev.stepByTutorial,
            [tut.id]: alreadyCompleted ? 0 : (prev.stepByTutorial[tut.id] ?? 0),
          },
        };
      });
    },
    [setViewMode, updateTutorialProgress],
  );

  const handleOpenProjectFromHome = useCallback(
    (proj: SimProject) => {
      if (hasOpenedBench && proj.id === currentProjectId) {
        setView('bench');
        return;
      }
      loadProject(proj);
      setHasOpenedBench(true);
      setView('bench');
    },
    [hasOpenedBench, currentProjectId, loadProject],
  );

  const handleNewProjectFromHome = useCallback(() => {
    loadProject(BLANK_PROJECT);
    setHasOpenedBench(true);
    setView('bench');
  }, [loadProject]);

  const handleGoHome = useCallback(async () => {
    bridge.setRunning(false);
    if (isSavedProject) {
      await handleSaveProject();
    }
    setView('home');
  }, [bridge, isSavedProject, handleSaveProject]);

  const handleSaveWithFeedback = useCallback(async () => {
    const ok = await handleSaveProject();
    if (ok) {
      setShareToast({
        tone: 'success',
        title: tr('Projeto salvo com sucesso!', 'Project saved successfully!'),
      });
    }
  }, [handleSaveProject, tr]);

  const handleExportBackupWithFeedback = useCallback(() => {
    if (handleExportAllBackup()) {
      setShareToast({
        tone: 'success',
        title: tr('Backup completo exportado!', 'Full backup exported!'),
      });
    }
  }, [handleExportAllBackup, tr]);

  const handleImportBackupWithFeedback = useCallback(
    async (file: File) => {
      const outcome = await handleImportBackupFile(file);
      if (outcome.ok) {
        const count = outcome.importedCount ?? 0;
        setShareToast({
          tone: 'success',
          title:
            count === 1
              ? tr('Backup importado: 1 projeto restaurado.', 'Backup imported: 1 project restored.')
              : tr(
                  `Backup importado: ${count} projetos restaurados.`,
                  `Backup imported: ${count} projects restored.`,
                ),
        });
      }
    },
    [handleImportBackupFile, tr],
  );

  // Keep selection valid after undo/redo or clear
  useEffect(() => {
    const validIds = new Set(components.map((c) => c.id));
    setSelectedComponentIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    if (selectedWireId && !wires.some((w) => w.id === selectedWireId)) {
      setSelectedWireId(null);
    }
  }, [components, wires, selectedWireId]);

  const applyComponentPatch = useCallback(
    (prev: PlacedComponent[], id: string, patch: Partial<PlacedComponent>): PlacedComponent[] => {
      const target = prev.find((c) => c.id === id);
      if (!target) return prev;
      const nextComp = { ...target, ...patch };
      if (
        patch.rotationY !== undefined &&
        COMPONENT_CATALOG[nextComp.type].breadboardFootprint &&
        findBreadboardPinContacts(prev).some((ct) => ct.componentId === id)
      ) {
        const bbs = prev.filter((c) => c.type === 'breadboard');
        const snap = snapComponentToBreadboards(nextComp, [nextComp.position[0], nextComp.position[2]], bbs);
        if (snap.snapped) nextComp.position = snap.position;
      }
      return prev.map((c) => (c.id === id ? nextComp : c));
    },
    [],
  );

  const handleUpdateComponent = useCallback(
    (id: string, patch: Partial<PlacedComponent>) => {
      commit((prev) => ({
        ...prev,
        components: applyComponentPatch(prev.components, id, patch),
      }));
    },
    [commit, applyComponentPatch],
  );

  const handleLiveUpdateComponent = useCallback(
    (id: string, patch: Partial<PlacedComponent>) => {
      replace((prev) => ({
        ...prev,
        components: applyComponentPatch(prev.components, id, patch),
      }));
    },
    [replace, applyComponentPatch],
  );

  const handleRotateComponent = useCallback(
    (id: string) => {
      commit((prev) => {
        const target = prev.components.find((c) => c.id === id);
        if (!target) return prev;
        return {
          ...prev,
          components: applyComponentPatch(prev.components, id, {
            rotationY: target.rotationY + Math.PI / 2,
          }),
        };
      });
    },
    [commit, applyComponentPatch],
  );

  const handleDuplicateComponent = useCallback(
    (id: string) => {
      const newId = uid('dup');
      let created = false;
      commit((prev) => {
        const source = prev.components.find((c) => c.id === id);
        if (!source) return prev;
        created = true;
        const [x, z] = findFreeSlotXZ(prev.components, source.type, [
          source.position[0] + 0.03,
          source.position[2] + 0.03,
        ]);
        const copy: PlacedComponent = {
          ...structuredClone(source),
          id: newId,
          position: [x, 0, z],
        };
        return { ...prev, components: [...prev.components, copy] };
      });
      if (created) {
        setSelectedComponentIds([newId]);
        setSelectedWireId(null);
      }
    },
    [commit],
  );

  const handleDeleteComponent = useCallback(
    (id: string) => {
      if (activeChallenge?.lockedComponentIds.includes(id)) {
        setAlertBanner({
          title: tr('Peça travada no desafio', 'Part locked by challenge'),
          details: [
            tr(
              'Esta peça faz parte da base do desafio e não pode ser removida.',
              'This part belongs to the challenge template and cannot be removed.',
            ),
          ],
        });
        return;
      }
      commit((prev) => ({
        ...prev,
        components: prev.components.filter((c) => c.id !== id),
        wires: prev.wires.filter((w) => w.fromComponentId !== id && w.toComponentId !== id),
      }));
      setSelectedComponentIds((curr) => curr.filter((item) => item !== id));
    },
    [activeChallenge, commit, setAlertBanner, tr],
  );

  const handleDeleteSelectedComponents = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const locked = activeChallenge?.lockedComponentIds ?? [];
      const deletable = ids.filter((id) => !locked.includes(id));
      if (deletable.length < ids.length) {
        setAlertBanner({
          title: tr('Peça travada no desafio', 'Part locked by challenge'),
          details: [
            tr(
              'Algumas peças fazem parte da base do desafio e não podem ser removidas.',
              'Some parts belong to the challenge template and cannot be removed.',
            ),
          ],
        });
      }
      if (deletable.length === 0) return;
      const idSet = new Set(deletable);
      commit((prev) => {
        const next = deleteSelectedComponents(prev.components, prev.wires, idSet);
        return { ...prev, components: next.components, wires: next.wires };
      });
      setSelectedComponentIds((curr) => curr.filter((item) => !idSet.has(item)));
    },
    [activeChallenge, commit, setAlertBanner, tr],
  );

  const handleMoveSelectedComponents = useCallback(
    (ids: string[], deltaX: number, deltaZ: number, baseComponents: PlacedComponent[]) => {
      const idSet = new Set(ids);
      replace((prev) => ({
        ...prev,
        components: translateSelectedComponents(baseComponents, idSet, deltaX, deltaZ),
      }));
    },
    [replace],
  );

  const handleOrganizeWires = useCallback(
    (targetWireIds?: ReadonlySet<string>) => {
      const preview = organizeWireRoutes(wires, components, targetWireIds);
      if (preview.updatedCount > 0) {
        commit((prev) => ({
          ...prev,
          wires: organizeWireRoutes(prev.wires, prev.components, targetWireIds).wires,
        }));
      }
      setShareToast({
        tone: 'info',
        title:
          preview.updatedCount > 0
            ? tr(
                `${preview.updatedCount} ${preview.updatedCount === 1 ? 'fio organizado' : 'fios organizados'}.`,
                `Organized ${preview.updatedCount} ${preview.updatedCount === 1 ? 'wire' : 'wires'}.`,
              )
            : tr('Os fios já estão organizados.', 'Wires are already organized.'),
      });
    },
    [wires, components, commit, tr],
  );

  const handleCameraPreset = useCallback(
    (preset: 'perspective' | 'top') => {
      setViewMode('workbench');
      setCameraPresetRequest((prev) => ({ preset, seq: prev.seq + 1 }));
    },
    [setViewMode],
  );

  const handleDeleteWire = useCallback(
    (wid: string) => {
      commit((prev) => ({
        ...prev,
        wires: prev.wires.filter((w) => w.id !== wid),
      }));
      setSelectedWireId((curr) => (curr === wid ? null : curr));
    },
    [commit],
  );

  const handleUpdateWire = useCallback(
    (wid: string, patch: Partial<WireConnection>) => {
      commit((prev) => ({
        ...prev,
        wires: prev.wires.map((w) => (w.id === wid ? { ...w, ...patch } : w)),
      }));
    },
    [commit],
  );

  const handleAddNote = useCallback(() => {
    const id = uid('note');
    commit((prev) => {
      const existingNotes = prev.notes ?? [];
      if (existingNotes.length >= 100) return prev;
      const anchor = selectedComponentId
        ? prev.components.find((c) => c.id === selectedComponentId)
        : undefined;
      const idx = existingNotes.length;
      const position: [number, number, number] = anchor
        ? [
            anchor.position[0],
            anchor.position[1] + COMPONENT_CATALOG[anchor.type].size[1] + 0.035,
            anchor.position[2],
          ]
        : [((idx % 5) - 2) * 0.04, 0.04, -0.02 + (Math.floor(idx / 5) % 3) * 0.03];
      const note = createNote3D({
        id,
        text: tr('Nova nota 3D', 'New 3D note'),
        position,
        anchorComponentId: anchor?.id,
      });
      return { ...prev, notes: [...existingNotes, note] };
    });
  }, [commit, selectedComponentId, tr]);

  const handleUpdateNote = useCallback(
    (id: string, patch: Partial<Note3D>) => {
      commit((prev) => ({
        ...prev,
        notes: (prev.notes ?? []).map((n) => (n.id === id ? { ...n, ...patch } : n)),
      }));
    },
    [commit],
  );

  const handleDeleteNote = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        notes: (prev.notes ?? []).filter((n) => n.id !== id),
      }));
    },
    [commit],
  );

  const handleEscape = useCallback(() => {
    setPendingWireStart(null);
    setProbeCaptureSlot(null);
    setSelectedComponentIds([]);
    setSelectedWireId(null);
    setBoxSelectMode(false);
  }, [setProbeCaptureSlot]);

  useGlobalShortcuts({
    enabled: view === 'bench' && !inspectorState.open && !schematicOpen && !commandPaletteOpen,
    selectedComponentId,
    selectedComponentIds,
    selectedWireId,
    undo,
    redo,
    onDuplicateComponent: handleDuplicateComponent,
    onDeleteComponent: handleDeleteComponent,
    onDeleteSelectedComponents: handleDeleteSelectedComponents,
    onDeleteWire: handleDeleteWire,
    onRotateComponent: handleRotateComponent,
    onToggleShortcutsHelp: () => setShortcutsOpen((v) => !v),
    onOpenCommandPalette: () => setCommandPaletteOpen((v) => !v),
    onEscape: handleEscape,
  });

  const handleAddComponent = (type: ComponentType) => {
    const id = uid(type);
    let props: PlacedComponent['props'] = {};
    if (type === 'arduino_uno' || type === 'arduino_nano' || type === 'arduino_mega') {
      const p = FIRMWARE_PRESETS[0];
      props = { firmwarePresetId: p.id, code: p.inoSource, hexOrBin: p.hex, binaryFormat: 'hex' };
    } else if (type === 'rpi_pico' || type === 'rpi_pico_w') {
      const p = RP2040_PRESETS.blink;
      props = { firmwarePresetId: p.id, code: p.code, hexOrBin: p.binBase64, binaryFormat: 'bin' };
    } else if (type === 'esp32_devkit' || type === 'esp32_s3') {
      const p = ESP32_PRESETS.blink;
      props = { firmwarePresetId: p.id, code: p.code, hexOrBin: p.wasmBase64, binaryFormat: 'wasm' };
    } else if (type === 'rpi_sbc') {
      const p = RPI_PYTHON_PRESETS.blinkButton;
      props = { firmwarePresetId: p.id, code: p.code, hexOrBin: p.code, binaryFormat: 'py' };
    } else if (type === 'battery_lipo') {
      props = { batteryVoltage: 7.4 };
    } else if (type === 'dht22') {
      props = { temperatureC: 24, humidityPct: 55 };
    } else if (type === 'robot_chassis') {
      props = { chassisDrive: '2wd' };
    } else if (type === 'resistor') {
      props = { resistanceOhm: 220 };
    } else if (type === 'led') {
      props = { color: '#ef4444' };
    } else if (type === 'potentiometer') {
      props = { potValue: 0.5 };
    } else if (type === 'ldr') {
      props = { lightLevel: 0.7 };
    } else if (type === 'mpu6050') {
      props = { tiltX: 0, tiltZ: 0 };
    } else if (type === 'button') {
      props = { pressed: false };
    }

    commit((prev) => {
      const [x, z] = findFreeSlotXZ(prev.components, type);
      const comp: PlacedComponent = {
        id,
        type,
        label: getComponentName(type, locale).split(' ')[0],
        position: [x, 0, z],
        rotationY: 0,
        props,
      };
      return { ...prev, components: [...prev.components, comp] };
    });
    setSelectedComponentIds([id]);
    setSelectedWireId(null);
  };

  const handlePinClick = useCallback(
    (componentId: string, pinId: string) => {
      if (probeCaptureSlot) {
        const node = `${componentId}:${pinId}`;
        if (probeCaptureSlot === 'A') setProbeA(node);
        else setProbeB(node);
        setProbeCaptureSlot(null);
        return;
      }
      if (!pendingWireStart) {
        setPendingWireStart({ componentId, pinId });
        return;
      }
      if (pendingWireStart.componentId === componentId && pendingWireStart.pinId === pinId) {
        setPendingWireStart(null);
        return;
      }
      const wire: WireConnection = {
        id: uid('wire'),
        fromComponentId: pendingWireStart.componentId,
        fromPinId: pendingWireStart.pinId,
        toComponentId: componentId,
        toPinId: pinId,
        color: wireColor,
        routeStyle: wireRouteStyle,
      };
      commit((prev) => ({ ...prev, wires: [...prev.wires, wire] }));
      setPendingWireStart(null);
    },
    [probeCaptureSlot, pendingWireStart, wireColor, wireRouteStyle, commit, setProbeA, setProbeB, setProbeCaptureSlot],
  );

  const handleMoveComponent = useCallback(
    (id: string, pos: [number, number, number]) => {
      replace((prev) => {
        const moved = prev.components.find((c) => c.id === id);
        if (!moved) return prev;
        if (moved.type === 'breadboard') {
          const dx = pos[0] - moved.position[0];
          const dy = pos[1] - moved.position[1];
          const dz = pos[2] - moved.position[2];
          const mountedIds = new Set(
            findBreadboardPinContacts(prev.components)
              .filter((ct) => ct.breadboardId === id)
              .map((ct) => ct.componentId),
          );
          return {
            ...prev,
            components: prev.components.map((c) => {
              if (c.id === id) return { ...c, position: pos };
              if (mountedIds.has(c.id)) {
                return { ...c, position: [c.position[0] + dx, c.position[1] + dy, c.position[2] + dz] };
              }
              return c;
            }),
          };
        }
        return {
          ...prev,
          components: prev.components.map((c) => (c.id === id ? { ...c, position: pos } : c)),
        };
      });
    },
    [replace],
  );

  const handleCopyShareLink = async () => {
    const cur: SimProject = {
      id: currentProjectId,
      name: projectName,
      description: tr('Compartilhado via link', 'Shared via link'),
      viewMode,
      components,
      wires,
      ...(notes.length > 0 ? { notes } : {}),
      arenaConfig,
      ...(robotAssembly ? { robotAssembly } : {}),
    };
    const encoded = await encodeProjectShareFragment(cur);
    if (!encoded.ok) {
      setAlertBanner({
        title: tr('Link muito grande', 'Link too large'),
        details: [encoded.error],
        offerExport: true,
      });
      return;
    }
    const url = `${window.location.origin}${window.location.pathname}${encoded.fragment}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareToast({
        tone: 'info',
        title: tr('Link compartilhável copiado!', 'Shareable link copied!'),
      });
    } catch {
      window.location.hash = encoded.fragment;
      setShareToast({
        tone: 'info',
        title: tr('Link aplicado na barra de endereço!', 'Link applied to address bar!'),
      });
    }
  };

  const handleImportChallenge = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const res = validateChallengeFile(parsed);
      if (!res.ok) {
        setAlertBanner({
          title: tr('Desafio inválido', 'Invalid challenge'),
          details: [res.error],
        });
        return;
      }
      setHasOpenedBench(true);
      setView('bench');
      setInstrumentUsage(EMPTY_INSTRUMENT_USAGE);
      setActiveChallenge(res.challenge);
      loadProject(res.challenge.project);
    } catch (err) {
      setAlertBanner({
        title: tr('Erro ao abrir desafio', 'Error opening challenge'),
        details: [err instanceof Error ? err.message : tr('Arquivo JSON inválido.', 'Invalid JSON file.')],
      });
    }
  };

  const handleExportChallengeResult = () => {
    if (!activeChallenge || !challengeEvaluation) return;
    const json = buildChallengeReportJson(activeChallenge, challengeEvaluation);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeChallenge.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-resultado.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearWorkbench = () => {
    if (components.length === 0 && wires.length === 0 && notes.length === 0) return;
    bridge.setRunning(false);
    commit({ components: [], wires: [], notes: [] });
    setSelectedComponentIds([]);
    setSelectedWireId(null);
    setPendingWireStart(null);
  };

  const selectedComp = useMemo(
    () => components.find((c) => c.id === selectedComponentId) ?? null,
    [components, selectedComponentId],
  );
  const selectedWire = useMemo(
    () => wires.find((w) => w.id === selectedWireId) ?? null,
    [wires, selectedWireId],
  );
  const hasRobot = components.some((c) => c.type === 'robot_chassis');

  if (inspectorState.open) {
    return (
      <Suspense
        fallback={
          <div className="flex h-screen w-screen items-center justify-center bg-surface-canvas text-text-muted text-sm">
            {tr('Carregando inspetor 3D...', 'Loading 3D inspector...')}
          </div>
        }
      >
        <ModelInspectorPage
          initialType={inspectorState.type}
          onExit={() => {
            setInspectorState({ open: false });
            if (typeof window !== 'undefined' && window.location.search.includes('inspect')) {
              const url = new URL(window.location.href);
              url.searchParams.delete('inspect');
              window.history.replaceState(null, '', url.pathname + url.search + url.hash);
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex flex-col w-screen h-screen overflow-hidden bg-surface-base text-text-primary">
      {alertBanner && (
        <Toast
          tone="error"
          title={alertBanner.title}
          details={alertBanner.details}
          actionLabel={alertBanner.offerExport ? tr('Exportar .json', 'Export .json') : undefined}
          onAction={alertBanner.offerExport ? handleExportJson : undefined}
          onDismiss={() => setAlertBanner(null)}
        />
      )}

      {shareToast && (
        <Toast
          tone={shareToast.tone}
          title={shareToast.title}
          onDismiss={() => setShareToast(null)}
        />
      )}

      {view === 'home' ? (
        <StartScreen
          savedEntries={savedEntries}
          starterProjects={STARTER_PROJECTS}
          advancedProjects={ADVANCED_PROJECTS}
          completedTutorialIds={tutorialProgress.completedIds}
          tutorialStepById={tutorialProgress.stepByTutorial}
          hasActiveBench={hasOpenedBench}
          activeProjectName={projectName}
          lastBackupExportAt={lastBackupExportAt}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onOpenInspector={() => setInspectorState({ open: true })}
          onReturnToBench={() => setView('bench')}
          onNewProject={handleNewProjectFromHome}
          onOpenProject={handleOpenProjectFromHome}
          onRenameSavedProject={handleRenameSavedProject}
          onDuplicateSavedProject={handleDuplicateSavedProject}
          onDeleteSavedProject={handleDeleteSavedProjectById}
          onExportProject={exportProjectJson}
          onExportAllBackup={handleExportBackupWithFeedback}
          onImportBackupFile={handleImportBackupWithFeedback}
          onStartTutorial={handleStartTutorial}
        />
      ) : (
        <>
          {/* Top Studio Bar */}
          <header className="min-h-11 bg-surface-deep border-b border-border-subtle px-3 py-1 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <strong className="text-[15px] text-accent mr-0.5">DycTh 3D</strong>
              <Button onClick={() => void handleGoHome()} title={tr('Voltar para Meus projetos', 'Back to My projects')}>
                {tr('Início', 'Home')}
              </Button>
          <select
            aria-label={tr('Selecionar projeto', 'Select project')}
            value={currentProjectId}
            onChange={(e) => {
              const found = allProjects.find((p) => p.id === e.target.value);
              if (found) loadProject(found);
            }}
            className="px-1.5 py-1 rounded-md bg-surface-base text-text-primary border border-border-strong text-[11.5px] max-w-[230px]"
          >
            <optgroup label={tr('Novo', 'New')}>
              <option value={BLANK_PROJECT.id}>{getLocalizedProjectMeta(BLANK_PROJECT, locale).name}</option>
            </optgroup>
            <optgroup label={tr('Exemplos Prontos (Arduino / Pico / ESP32)', 'Starter Examples (Arduino / Pico / ESP32)')}>
              {STARTER_PROJECTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {getLocalizedProjectMeta(p, locale).name}
                </option>
              ))}
            </optgroup>
            <optgroup label={tr('Projetos Avançados Multi-Placa', 'Advanced Multi-Board Projects')}>
              {ADVANCED_PROJECTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {getLocalizedProjectMeta(p, locale).name}
                </option>
              ))}
            </optgroup>
            {savedProjects.length > 0 && (
              <optgroup label={tr('Meus Projetos Salvos', 'My Saved Projects')}>
                {savedProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <input
            type="text"
            aria-label={tr('Nome do projeto', 'Project name')}
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder={tr('Nome do projeto', 'Project name')}
            className="px-2 py-1 rounded-[5px] bg-surface-base text-text-primary border border-border-strong text-[11.5px] w-[150px]"
          />

          <Button
            variant="primary"
            onClick={() => {
              loadProject(BLANK_PROJECT);
            }}
            title={tr('Abrir Bancada Vazia', 'Open Empty Workbench')}
          >
            {tr('+ Nova Bancada', '+ New Workbench')}
          </Button>
          <Button
            onClick={handleClearWorkbench}
            disabled={components.length === 0 && wires.length === 0 && notes.length === 0}
            title={tr(
              'Limpar peças e fios da bancada (desfazível com Ctrl+Z)',
              'Clear all parts and wires from workbench (undo with Ctrl+Z)',
            )}
          >
            {tr('Limpar Bancada', 'Clear Workbench')}
          </Button>
          <Button onClick={handleDuplicateProject} title={tr('Duplicar projeto atual', 'Duplicate current project')}>
            {tr('Duplicar', 'Duplicate')}
          </Button>
          <Button onClick={() => void handleSaveWithFeedback()} title={tr('Salvar projeto no navegador', 'Save project in browser')}>
            {tr('Salvar', 'Save')}
          </Button>
          {isSavedProject && (
            <Button
              variant="danger"
              onClick={handleDeleteSavedProject}
              title={tr('Excluir projeto salvo', 'Delete saved project')}
            >
              {tr('Excluir Projeto', 'Delete Project')}
            </Button>
          )}
          <Button
            onClick={undo}
            disabled={!canUndo}
            aria-label={tr('Desfazer', 'Undo')}
            title={tr('Desfazer (Ctrl+Z)', 'Undo (Ctrl+Z)')}
          >
            ↶
          </Button>
          <Button
            onClick={redo}
            disabled={!canRedo}
            aria-label={tr('Refazer', 'Redo')}
            title={tr('Refazer (Ctrl+Y)', 'Redo (Ctrl+Y)')}
          >
            ↷
          </Button>
          <Button onClick={handleExportJson}>{tr('Exportar .json', 'Export .json')}</Button>
          <Button onClick={handleCopyShareLink} title={tr('Copiar link compartilhável do projeto', 'Copy shareable project link')}>
            {tr('Copiar link', 'Copy link')}
          </Button>
          <label className="inline-flex items-center justify-center gap-1 rounded-[5px] border border-border-strong bg-surface-elevated px-2 py-1 text-[11px] text-text-primary whitespace-nowrap cursor-pointer hover:bg-slate-700">
            {tr('Importar', 'Import')}
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
          <label
            title={tr('Carregar arquivo .dycth-challenge.json', 'Load .dycth-challenge.json file')}
            className="inline-flex items-center justify-center gap-1 rounded-[5px] border border-warning/60 bg-surface-elevated px-2 py-1 text-[11px] text-amber-200 whitespace-nowrap cursor-pointer hover:bg-slate-700"
          >
            {tr('Desafio', 'Challenge')}
            <input type="file" accept=".json" onChange={handleImportChallenge} className="hidden" />
          </label>
        </div>

        {/* View Mode Switcher & Responsive Drawers */}
        <div className="flex items-center gap-1 flex-wrap">
          {viewMode === 'workbench' && (
            <Button
              onClick={() => {
                setMobilePaletteOpen((v) => !v);
                setMobilePanelOpen(false);
              }}
              aria-expanded={mobilePaletteOpen}
              aria-label={tr('Alternar paleta de peças', 'Toggle parts palette')}
              className="xl:hidden"
            >
              {tr('Peças', 'Parts')}
            </Button>
          )}
          <Button
            onClick={() => {
              setMobilePanelOpen((v) => !v);
              setMobilePaletteOpen(false);
            }}
            aria-expanded={mobilePanelOpen}
            aria-label={tr('Alternar painel de controle', 'Toggle control panel')}
            className="xl:hidden"
          >
            {tr('Painel', 'Panel')}
          </Button>
          {(
            [
              ['workbench', tr('Bancada 3D', '3D Workbench')],
              ['obstacles', tr('Arena Obstáculos', 'Obstacle Arena')],
              ['line-track', tr('Seguidor de Linha', 'Line Follower')],
            ] as const
          ).map(([mode, label]) => (
            <Button
              key={mode}
              variant={viewMode === mode ? 'primary' : 'default'}
              onClick={() => {
                setViewMode(mode);
              }}
              className={viewMode === mode ? 'font-semibold' : 'bg-surface-base'}
            >
              {label}
            </Button>
          ))}
          {/* Top-bar Web Audio controls: Mute, Volume, Relay click (C5) */}
          <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-base border border-border-subtle">
            <Button
              size="xs"
              variant={muted ? 'danger' : 'default'}
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? tr('Ativar áudio', 'Unmute audio') : tr('Silenciar áudio', 'Mute audio')}
              title={muted ? tr('Ativar áudio', 'Unmute audio') : tr('Silenciar áudio', 'Mute audio')}
              className="px-1.5 py-0.5 text-[11px]"
            >
              {muted ? '🔇' : '🔊'}
            </Button>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={muted ? 0 : Math.round(volume * 100)}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                setVolume(v);
                if (v > 0 && muted) setMuted(false);
              }}
              aria-label={tr('Volume do áudio', 'Audio volume')}
              title={`${tr('Volume', 'Volume')}: ${Math.round(volume * 100)}%`}
              className="w-14 accent-sky-400 cursor-pointer"
            />
            <Button
              size="xs"
              variant={relayClickEnabled ? 'primary' : 'default'}
              onClick={() => setRelayClickEnabled((v) => !v)}
              aria-pressed={relayClickEnabled}
              aria-label={tr('Alternar som de clique do relé', 'Toggle relay click sound')}
              title={tr('Som de clique do relé na comutação', 'Electromechanical relay click sound')}
              className="px-1.5 py-0.5 text-[10px]"
            >
              ⚡
            </Button>
          </div>
          {viewMode === 'workbench' && (
            <>
              <Button
                variant={boxSelectMode ? 'primary' : 'default'}
                aria-pressed={boxSelectMode}
                onClick={() => setBoxSelectMode((v) => !v)}
                aria-label={tr('Alternar modo de seleção por caixa', 'Toggle box select mode')}
                title={tr('Seleção por caixa (ou segure Shift e arraste)', 'Box select mode (or hold Shift and drag)')}
              >
                {tr('Caixa', 'Box')}
              </Button>
              <Button
                onClick={() => handleOrganizeWires()}
                disabled={wires.length === 0}
                aria-label={tr('Organizar fios da bancada', 'Organize workbench wires')}
                title={tr('Recalcular rotas 90° e separar fios paralelos', 'Recalculate 90° routes and separate parallel wires')}
              >
                {tr('Organizar fios', 'Organize wires')}
              </Button>
              <Button
                onClick={handleAddNote}
                disabled={notes.length >= 100}
                aria-label={tr('Adicionar nota 3D na bancada', 'Add 3D sticky note to workbench')}
                title={
                  selectedComp
                    ? tr(`Adicionar nota 3D ancorada em ${selectedComp.label}`, `Add 3D note anchored to ${selectedComp.label}`)
                    : tr('Adicionar nota 3D na bancada', 'Add 3D sticky note to workbench')
                }
              >
                {tr('Nota 3D', '3D Note')}
              </Button>
            </>
          )}
          <Button
            onClick={() => setCommandPaletteOpen(true)}
            aria-label={tr('Abrir paleta de comandos (Ctrl+K)', 'Open command palette (Ctrl+K)')}
            title={tr('Paleta de Comandos — buscar peças e ações (Ctrl+K)', 'Command Palette — search parts & actions (Ctrl+K)')}
            className="font-mono"
          >
            Ctrl+K
          </Button>
          <Button
            onClick={() => setSchematicOpen(true)}
            aria-label={tr('Abrir visualizador de esquemático 2D', 'Open 2D schematic viewer')}
            title={tr('Esquemático 2D sincronizado (SVG / PNG)', 'Synchronized 2D schematic (SVG / PNG)')}
          >
            {tr('Esquemático 2D', '2D Schematic')}
          </Button>
          <Button
            onClick={() => setInspectorState({ open: true })}
            aria-label={tr('Abrir modo de inspeção 3D de modelos e pinos', 'Open 3D model and pin inspection mode')}
            title={tr('Inspeção 3D de modelos e pinos (?inspect=1)', '3D model & pin inspector (?inspect=1)')}
          >
            {tr('Inspeção 3D', '3D Inspector')}
          </Button>
          <Button
            onClick={toggleLocale}
            aria-label={tr('Switch language to English', 'Mudar idioma para Português')}
            title={tr('Switch to English (EN)', 'Mudar para Português (PT-BR)')}
          >
            {isEn ? 'PT' : 'EN'}
          </Button>
          <Button
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={tr('Alternar tema claro ou escuro', 'Toggle light or dark theme')}
            title={tr('Alternar tema (Claro / Escuro)', 'Toggle theme (Light / Dark)')}
          >
            {theme === 'dark' ? tr('Claro', 'Light') : tr('Escuro', 'Dark')}
          </Button>
          <Button
            onClick={() => setShortcutsOpen(true)}
            aria-label={tr('Atalhos de teclado', 'Keyboard shortcuts')}
            title={tr('Atalhos de teclado (?)', 'Keyboard shortcuts (?)')}
            className="font-semibold"
          >
            ?
          </Button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex flex-1 overflow-hidden relative">
        {viewMode === 'workbench' && (
          <div
            className={cn(
              'h-full shrink-0',
              mobilePaletteOpen
                ? 'flex absolute inset-y-0 left-0 z-30 shadow-2xl xl:static xl:z-auto xl:shadow-none'
                : 'hidden xl:flex',
            )}
          >
            <ComponentPalette
              wireColor={wireColor}
              wireRouteStyle={wireRouteStyle}
              onWireColorChange={setWireColor}
              onWireRouteStyleChange={setWireRouteStyle}
              onAddComponent={handleAddComponent}
            />
          </div>
        )}

        <div className="flex-1 relative flex">
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center bg-surface-canvas text-text-muted text-[13px]">
                {tr('Carregando motor 3D...', 'Loading 3D engine...')}
              </div>
            }
          >
            <SceneCanvas
              viewMode={viewMode}
              components={components}
              wires={wires}
              notes={notes}
              telemetry={telemetry}
              bridge={bridge}
              resetCounter={resetCounter}
              arenaConfig={arenaConfig}
              robotAssembly={robotAssembly}
              workbenchPhysics={workbenchPhysics}
              selectedComponentId={selectedComponentId}
              selectedComponentIds={selectedComponentIds}
              selectedWireId={selectedWireId}
              boxSelectMode={boxSelectMode}
              cameraPresetRequest={cameraPresetRequest}
              highlightedIds={highlightedIds}
              highlightedTarget={activeStep?.target ?? null}
              pendingWireStart={pendingWireStart}
              wireColor={wireColor}
              onSelectComponent={handleSelectComponent}
              onBoxSelectComponents={handleBoxSelectComponents}
              onSelectWire={setSelectedWireId}
              onMoveComponent={handleMoveComponent}
              onMoveSelectedComponents={handleMoveSelectedComponents}
              onDragStart={beginDrag}
              onDragEnd={endDrag}
              onPinClick={handlePinClick}
              onButtonPress={(id, pressed) =>
                replace((prev) => ({
                  ...prev,
                  components: prev.components.map((c) =>
                    c.id === id ? { ...c, props: { ...c.props, pressed } } : c,
                  ),
                }))
              }
              onKeypadPress={(id, pressedKey) =>
                replace((prev) => ({
                  ...prev,
                  components: prev.components.map((c) =>
                    c.id === id ? { ...c, props: { ...c.props, pressedKey } } : c,
                  ),
                }))
              }
              onPirMotionChange={(id, motionDetected) =>
                replace((prev) => ({
                  ...prev,
                  components: prev.components.map((c) =>
                    c.id === id ? { ...c, props: { ...c.props, motionDetected } } : c,
                  ),
                }))
              }
              showHandProxy={envValues.showHandProxy}
              onHoverPin={setHoverPin}
              onHoverPinTarget={handleHoverPinTarget}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={handleDeleteNote}
              captureThumbnailRef={captureThumbnailRef}
            />
          </Suspense>

          {/* Real-time Environment & Chaos Mode bar on Workbench (C1 + C3) */}
          {viewMode === 'workbench' && (
            <EnvironmentBar
              values={{ ...envValues, ambientTempC: telemetry.ambientTempC }}
              workbenchRealism={workbenchRealism}
              onChangeEnvironment={handleChangeEnvironment}
              onChangeRealism={setWorkbenchRealism}
            />
          )}

          {/* Floating quick-action toolbar for selected part / wire */}
          {viewMode === 'workbench' && (
            <SelectionToolbar
              selectedComponent={selectedComp}
              selectedComponentIds={selectedComponentIds}
              selectedWire={selectedWire}
              onRotate={handleRotateComponent}
              onDuplicate={handleDuplicateComponent}
              onDeleteComponent={handleDeleteComponent}
              onDeleteSelectedComponents={handleDeleteSelectedComponents}
              onUpdateWire={handleUpdateWire}
              onDeleteWire={handleDeleteWire}
              onOrganizeWires={
                wires.length > 0
                  ? () => {
                      if (selectedWire) {
                        handleOrganizeWires(new Set([selectedWire.id]));
                        return;
                      }
                      if (selectedComponentIds.length > 0) {
                        const selSet = new Set(selectedComponentIds);
                        const touching = new Set(
                          wires
                            .filter((w) => selSet.has(w.fromComponentId) || selSet.has(w.toComponentId))
                            .map((w) => w.id),
                        );
                        handleOrganizeWires(touching.size > 0 ? touching : undefined);
                        return;
                      }
                      handleOrganizeWires();
                    }
                  : undefined
              }
            />
          )}

          <TutorialOverlay
            tutorial={activeTutorial}
            stepIndex={activeStepIndex}
            stepSatisfied={activeStepSatisfied}
            onPrevStep={() => {
              if (!activeTutorial) return;
              updateTutorialProgress((prev) => ({
                ...prev,
                stepByTutorial: {
                  ...prev.stepByTutorial,
                  [activeTutorial.id]: Math.max(0, activeStepIndex - 1),
                },
              }));
            }}
            onNextStep={() => {
              if (!activeTutorial) return;
              const isLast = activeStepIndex >= activeTutorial.steps.length - 1;
              updateTutorialProgress((prev) => {
                if (isLast) {
                  const completedIds = prev.completedIds.includes(activeTutorial.id)
                    ? prev.completedIds
                    : [...prev.completedIds, activeTutorial.id];
                  return { ...prev, completedIds, activeTutorialId: null };
                }
                return {
                  ...prev,
                  stepByTutorial: {
                    ...prev.stepByTutorial,
                    [activeTutorial.id]: activeStepIndex + 1,
                  },
                };
              });
            }}
            onSkipStep={() => {
              if (!activeTutorial) return;
              const isLast = activeStepIndex >= activeTutorial.steps.length - 1;
              updateTutorialProgress((prev) => ({
                ...prev,
                activeTutorialId: isLast ? null : prev.activeTutorialId,
                stepByTutorial: isLast
                  ? prev.stepByTutorial
                  : { ...prev.stepByTutorial, [activeTutorial.id]: activeStepIndex + 1 },
              }));
            }}
            onLoadStarterProject={(pid) => {
              const found = allProjects.find((p) => p.id === pid);
              if (found) loadProject(found);
            }}
            onClose={() =>
              updateTutorialProgress((prev) => ({ ...prev, activeTutorialId: null }))
            }
          />

          <ChallengeOverlay
            challenge={activeChallenge}
            evaluation={challengeEvaluation}
            onExportResult={handleExportChallengeResult}
            onClose={() => setActiveChallenge(null)}
          />

          {/* Top-left floating status pills inside 3D viewport */}
          <div
            aria-live="polite"
            className={cn(
              'absolute left-2.5 flex flex-col gap-1.5 pointer-events-none max-w-[440px]',
              viewMode === 'workbench' ? 'top-12' : 'top-2.5',
            )}
          >
            {pinXray ? (
              <div className="bg-surface-base/95 border border-accent text-text-primary px-2.5 py-1.5 rounded-md text-xs shadow-lg flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">
                    {pinXray.componentLabel} · {pinXray.pinLabel}
                  </span>
                  {pinXray.activeFunction && (
                    <span className="px-1.5 py-0.5 rounded bg-surface-elevated border border-border-strong text-[11px] font-medium text-text-primary">
                      {pinXray.activeFunction}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-text-secondary font-mono text-[11px]">
                  <span>{pinXray.voltageV !== null ? `${pinXray.voltageV.toFixed(2)} V` : '—'}</span>
                  {pinXray.currentMa !== null && (
                    <span>{pinXray.currentMa.toFixed(1)} mA</span>
                  )}
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded font-sans font-semibold text-[11px]',
                      pinXray.logicState === 'HIGH'
                        ? 'bg-emerald-700 text-white'
                        : pinXray.logicState === 'PWM'
                          ? 'bg-sky-700 text-white'
                          : pinXray.logicState === 'LOW'
                            ? 'bg-slate-700 text-slate-100'
                            : 'bg-amber-700 text-amber-50',
                    )}
                  >
                    {pinXray.logicState === 'PWM' && pinXray.pwmDutyPct !== null
                      ? `PWM ${pinXray.pwmDutyPct}%`
                      : pinXray.logicState === 'FLOATING'
                        ? tr('Flutuante', 'Floating')
                        : pinXray.logicState}
                  </span>
                </div>
              </div>
            ) : (
              hoverPin && (
                <div className="bg-surface-base/90 border border-accent text-text-primary px-2 py-1 rounded-md text-xs">
                  {hoverPin}
                </div>
              )
            )}

            {pendingWireStart && (
              <div className="bg-accent-solid/90 text-white px-2.5 py-1.5 rounded-md text-xs pointer-events-auto flex items-center gap-2">
                <span>
                  {tr(
                    `Ligando fio de ${pendingWireStart.pinId}... Clique ou solte no pino destino.`,
                    `Routing wire from ${pendingWireStart.pinId}... Click or drop on target pin.`,
                  )}
                </span>
                <Button size="xs" onClick={() => setPendingWireStart(null)}>
                  Esc
                </Button>
              </div>
            )}

            {viewMode !== 'workbench' && !hasRobot && !robotAssembly && (
              <div className="bg-amber-700/90 text-amber-100 px-2.5 py-1.5 rounded-md text-xs">
                {tr(
                  'Adicione e conecte um Chassi Robô + L298N na Bancada 3D (ou abra um exemplo de Robô 3D) para dirigir na Arena!',
                  'Add and wire a Robot Chassis + L298N on the 3D Workbench (or open a 3D Robot example) to drive in the Arena!',
                )}
              </div>
            )}

            {telemetry.faults.map((rawFault) => {
              const f = localizeFault(rawFault, locale);
              return (
                <div
                  key={f.id}
                  role="alert"
                  className={
                    f.severity === 'error'
                      ? 'bg-red-800/95 border border-danger text-red-50 px-2.5 py-1.5 rounded-md text-xs'
                      : 'bg-amber-800/90 border border-warning text-red-50 px-2.5 py-1.5 rounded-md text-xs'
                  }
                >
                  {f.message}
                </div>
              );
            })}
          </div>
        </div>

        <div
          className={cn(
            'h-full shrink-0',
            mobilePanelOpen
              ? 'flex absolute inset-y-0 right-0 z-30 shadow-2xl xl:static xl:z-auto xl:shadow-none'
              : 'hidden xl:flex',
          )}
        >
          <ControlPanel
            telemetry={telemetry}
            components={components}
            wires={wires}
            selectedComponentId={selectedComponentId}
            selectedWireId={selectedWireId}
            muted={muted}
            probeCaptureSlot={probeCaptureSlot}
            probeA={probeA}
            probeB={probeB}
            sabotageFaults={activeChallenge?.sabotageFaults}
            speakerPinKey={speakerPinKey}
            onSpeakerPinChange={setSpeakerPinKey}
            onInstrumentUsed={handleInstrumentUsed}
            arenaConfig={arenaConfig}
            robotAssembly={robotAssembly}
            workbenchPhysics={workbenchPhysics}
            onArenaConfigChange={setArenaConfig}
            onRobotAssemblyChange={setRobotAssembly}
            onToggleWorkbenchPhysics={setWorkbenchPhysics}
            onProbeAChange={setProbeA}
            onProbeBChange={setProbeB}
            onRequestProbeCapture={setProbeCaptureSlot}
            onPublishMqtt={(topic, payload) => bridge.publishMqtt(topic, payload)}
            onConnectMqttWs={(url, options) => bridge.connectMqttWs(url, options)}
            onDisconnectMqttWs={() => bridge.disconnectMqttWs()}
            onToggleMute={() => setMuted((m) => !m)}
            onToggleRun={() => bridge.setRunning(!telemetry.running)}
            onReset={() => {
              bridge.reset();
              setResetCounter((c) => c + 1);
            }}
            onTimeScale={(s) => bridge.setTimeScale(s)}
            onClearSerial={() => bridge.clearSerial()}
            onConnectPhysicalSerial={(baudRate, mode, targetMcuId) => {
              void bridge.connectPhysicalLink(new WebSerialLink({ baudRate }), {
                mode,
                targetMcuId,
              });
            }}
            onConnectPhysicalBle={(mode, targetMcuId) => {
              void bridge.connectPhysicalLink(new WebBluetoothLink(), {
                mode,
                targetMcuId,
              });
            }}
            onDisconnectPhysicalLink={() => {
              void bridge.disconnectPhysicalLink();
            }}
            onPhysicalLinkModeChange={(mode) => bridge.setPhysicalLinkMode(mode)}
            onSendSerialInput={(text, targetMcuId) => bridge.sendSerialInput(text, targetMcuId)}
            onSelectComponent={(id) => handleSelectComponent(id, false)}
            onSelectWire={setSelectedWireId}
            onUpdateComponent={handleUpdateComponent}
            onLiveUpdateComponent={handleLiveUpdateComponent}
            onDuplicateComponent={handleDuplicateComponent}
            onDeleteComponent={handleDeleteComponent}
            onUpdateWire={handleUpdateWire}
            onDeleteWire={handleDeleteWire}
            onShowIn3D={(targets) => {
              setHighlightedIds(targets);
              if (targets[0]) setSelectedComponentIds([targets[0]]);
            }}
            onAmbientTempChange={(tempC) => bridge.setAmbientTempC(tempC)}
          />
        </div>
      </div>

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        running={telemetry.running}
        boxSelectMode={boxSelectMode}
        theme={theme}
        onAddComponent={(type) => {
          setViewMode('workbench');
          handleAddComponent(type);
        }}
        onToggleRun={() => bridge.setRunning(!telemetry.running)}
        onResetSimulation={() => {
          bridge.reset();
          setResetCounter((c) => c + 1);
        }}
        onCameraPreset={handleCameraPreset}
        onOpenSchematic={() => setSchematicOpen(true)}
        onAddNote={() => {
          setViewMode('workbench');
          handleAddNote();
        }}
        onOrganizeWires={() => handleOrganizeWires()}
        onToggleBoxSelect={() => {
          setViewMode('workbench');
          setBoxSelectMode((v) => !v);
        }}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      {schematicOpen && (
        <Suspense fallback={null}>
          <SchematicModal
            open={schematicOpen}
            onClose={() => setSchematicOpen(false)}
            components={components}
            wires={wires}
            projectName={projectName}
          />
        </Suspense>
      )}
        </>
      )}

      <Dialog
        open={Boolean(pendingShareProject)}
        onClose={() => setPendingShareProject(null)}
        title={tr('Abrir projeto compartilhado?', 'Open shared project?')}
      >
        {pendingShareProject && (
          <div className="flex flex-col gap-3 text-xs">
            <p className="text-text-secondary m-0">
              {isEn ? (
                <>
                  This link contains the project <strong>{pendingShareProject.name}</strong> ({pendingShareProject.components.length} parts, {pendingShareProject.wires.length} wires). Opening it will replace the current workbench.
                </>
              ) : (
                <>
                  O link contém o projeto <strong>{pendingShareProject.name}</strong> ({pendingShareProject.components.length} peças, {pendingShareProject.wires.length} fios). Abrir irá substituir a bancada atual.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setPendingShareProject(null)}>{tr('Cancelar', 'Cancel')}</Button>
              <Button
                variant="primary"
                onClick={() => {
                  loadProject(pendingShareProject);
                  setHasOpenedBench(true);
                  setView('bench');
                  setPendingShareProject(null);
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }}
              >
                {tr('Abrir Projeto', 'Open Project')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
