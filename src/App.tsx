import { type ChangeEvent, lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { buzzerAudio } from './audio/buzzerAudio';
import {
  COMPONENT_CATALOG,
  ComponentType,
  PlacedComponent,
  WireConnection,
  type WireRouteStyle,
} from './catalog/components';
import { ComponentPalette } from './components/ComponentPalette';
import { ControlPanel } from './components/ControlPanel';
import { SelectionToolbar } from './components/SelectionToolbar';
import { useCircuitHistory } from './hooks/useCircuitHistory';
import { StorageQuotaError } from './projects/projectRepository';
import { CURRENT_SCHEMA_VERSION, parseProjectFile } from './projects/projectSchema';
import {
  ADVANCED_PROJECTS,
  BLANK_PROJECT,
  deleteSavedProject,
  duplicateProject,
  findFreeSlotXZ,
  loadSavedProjects,
  saveProjectToStorage,
  SimProject,
  STARTER_PROJECTS,
  WorkspaceViewMode,
} from './projects/projectStore';
import { findBreadboardPinContacts, snapComponentToBreadboards } from './scene/breadboardSnap';
import { type ArenaConfig, createDefaultArenaConfig } from './scene/PhysicsWorld';
import type { PendingWireStart } from './scene/WorkbenchScene';
import { ESP32_PRESETS } from './sim/mcu/esp32Presets';
import { RP2040_PRESETS } from './sim/mcu/rp2040Presets';
import { RPI_PYTHON_PRESETS } from './sim/mcu/rpiPresets';
import { FIRMWARE_PRESETS } from './sim/presets';
import { SimBridge, SimTelemetry } from './sim/simBridge';

const SceneCanvas = lazy(() =>
  import('./scene/SceneCanvas').then((m) => ({ default: m.SceneCanvas })),
);

const INITIAL_TELEMETRY: SimTelemetry = {
  running: false,
  timeScale: 1.0,
  stalled: false,
  stalledMessage: null,
  realTimeFactor: null,
  slowSimulationWarning: false,
  lostSimTimeMs: 0,
  motors: { left: 0, right: 0 },
  faults: [],
  halted: false,
  ledStates: {},
  servoAngles: {},
  buzzerFreqs: {},
  mcuOutputs: {},
  robotBindings: {},
  hcsr04Bindings: [],
  irBindings: [],
  servoBindings: [],
  i2cBindings: [],
  neopixelBindings: [],
  spiBindings: [],
  uartLinks: [],
  powerBudget: { totalLoadMa: 0, maxSupplyMa: 0, overloaded: false },
  rfPacketCount: 0,
  relayStates: {},
  l298nMotors: {},
  oledBuffers: {},
  lcdDisplays: {},
  stepperAngles: {},
  armAngles: {},
  neopixelColors: {},
  pwmHistory: {},
  iotLogs: [],
  mqttWsUrl: '',
  mqttWsConnected: false,
  distanceM: null,
  serialLogs: [],
  error: null,
};

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

const headerBtnStyle = {
  padding: '4px 8px',
  borderRadius: 5,
  border: '1px solid #334155',
  background: '#1e293b',
  color: '#e2e8f0',
  fontSize: 11,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
} as const;

export function App() {
  const [savedProjects, setSavedProjects] = useState<SimProject[]>([]);
  const [alertBanner, setAlertBanner] = useState<{ title: string; details: string[]; offerExport?: boolean } | null>(null);
  const allProjects = useMemo(
    () => [BLANK_PROJECT, ...STARTER_PROJECTS, ...ADVANCED_PROJECTS, ...savedProjects],
    [savedProjects],
  );

  useEffect(() => {
    let active = true;
    loadSavedProjects()
      .then((list) => { if (active) setSavedProjects(list); })
      .catch((err) => {
        if (!active) return;
        setAlertBanner({
          title: 'Não foi possível carregar os projetos salvos',
          details: [err instanceof Error ? err.message : String(err)],
        });
      });
    return () => { active = false; };
  }, []);

  const [currentProjectId, setCurrentProjectId] = useState<string>(STARTER_PROJECTS[0].id);
  const [projectName, setProjectName] = useState<string>(STARTER_PROJECTS[0].name);
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>(STARTER_PROJECTS[0].viewMode);
  const [arenaConfig, setArenaConfig] = useState<ArenaConfig>(() =>
    STARTER_PROJECTS[0].arenaConfig
      ? structuredClone(STARTER_PROJECTS[0].arenaConfig)
      : createDefaultArenaConfig(),
  );
  const [workbenchPhysics, setWorkbenchPhysics] = useState(false);

  const {
    components,
    wires,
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
  });

  const [telemetry, setTelemetry] = useState<SimTelemetry>(INITIAL_TELEMETRY);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>('uno');
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [pendingWireStart, setPendingWireStart] = useState<PendingWireStart | null>(null);
  const [wireColor, setWireColor] = useState<string>('#ef4444');
  const [wireRouteStyle, setWireRouteStyle] = useState<WireRouteStyle>('curved');
  const [hoverPin, setHoverPin] = useState<string | null>(null);
  const [resetCounter, setResetCounter] = useState(0);
  const [muted, setMuted] = useState(false);
  const [probeCaptureSlot, setProbeCaptureSlot] = useState<'A' | 'B' | null>(null);
  const [probeA, setProbeA] = useState('');
  const [probeB, setProbeB] = useState('');

  const bridge = useMemo(() => new SimBridge(setTelemetry), []);

  // Sync circuit topology & firmware with worker whenever components or wires change
  useEffect(() => {
    bridge.syncCircuit(components, wires, false);
  }, [bridge, components, wires]);

  // Keep selection valid after undo/redo or clear
  useEffect(() => {
    if (selectedComponentId && !components.some((c) => c.id === selectedComponentId)) {
      setSelectedComponentId(null);
    }
    if (selectedWireId && !wires.some((w) => w.id === selectedWireId)) {
      setSelectedWireId(null);
    }
  }, [components, wires, selectedComponentId, selectedWireId]);

  useEffect(() => {
    return () => {
      buzzerAudio.dispose();
      bridge.dispose();
    };
  }, [bridge]);

  // Drive Web Audio buzzer from active buzzers
  useEffect(() => {
    if (!telemetry.running || telemetry.halted) {
      buzzerAudio.update(0, true);
      return;
    }
    const activeFreq = Object.values(telemetry.buzzerFreqs).find((f) => f >= 40) ?? 0;
    buzzerAudio.update(activeFreq, muted);
  }, [telemetry.running, telemetry.halted, telemetry.buzzerFreqs, muted]);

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
      setSelectedComponentId(clonedComps[0]?.id ?? null);
      setSelectedWireId(null);
      setPendingWireStart(null);
      setProbeCaptureSlot(null);
      bridge.syncCircuit(clonedComps, clonedWires, true);
      setResetCounter((c) => c + 1);
    },
    [bridge, resetHistory],
  );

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
        setSelectedComponentId(newId);
        setSelectedWireId(null);
      }
    },
    [commit],
  );

  const handleDeleteComponent = useCallback(
    (id: string) => {
      commit((prev) => ({
        components: prev.components.filter((c) => c.id !== id),
        wires: prev.wires.filter((w) => w.fromComponentId !== id && w.toComponentId !== id),
      }));
      setSelectedComponentId((curr) => (curr === id ? null : curr));
    },
    [commit],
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

  // Global keyboard shortcuts (disabled while typing in inputs/textareas/selects)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingWireStart(null);
        setProbeCaptureSlot(null);
        setSelectedComponentId(null);
        setSelectedWireId(null);
        return;
      }
      if (isEditableElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((mod && key === 'y') || (mod && e.shiftKey && key === 'z')) {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'd') {
        if (selectedComponentId) {
          e.preventDefault();
          handleDuplicateComponent(selectedComponentId);
        }
        return;
      }
      if (!mod && !e.altKey && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (selectedComponentId) {
          e.preventDefault();
          handleDeleteComponent(selectedComponentId);
        } else if (selectedWireId) {
          e.preventDefault();
          handleDeleteWire(selectedWireId);
        }
        return;
      }
      if (!mod && !e.altKey && key === 'r' && selectedComponentId) {
        e.preventDefault();
        handleRotateComponent(selectedComponentId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    selectedComponentId,
    selectedWireId,
    undo,
    redo,
    handleDuplicateComponent,
    handleDeleteComponent,
    handleDeleteWire,
    handleRotateComponent,
  ]);

  const handleAddComponent = (type: ComponentType) => {
    const def = COMPONENT_CATALOG[type];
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
        label: def.name.split(' ')[0],
        position: [x, 0, z],
        rotationY: 0,
        props,
      };
      return { ...prev, components: [...prev.components, comp] };
    });
    setSelectedComponentId(id);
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
    [probeCaptureSlot, pendingWireStart, wireColor, wireRouteStyle, commit],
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

  const handleClearWorkbench = () => {
    if (components.length === 0 && wires.length === 0) return;
    bridge.setRunning(false);
    commit({ components: [], wires: [] });
    setSelectedComponentId(null);
    setSelectedWireId(null);
    setPendingWireStart(null);
  };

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

  const selectedComp = useMemo(
    () => components.find((c) => c.id === selectedComponentId) ?? null,
    [components, selectedComponentId],
  );
  const selectedWire = useMemo(
    () => wires.find((w) => w.id === selectedWireId) ?? null,
    [wires, selectedWireId],
  );
  const hasRobot = components.some((c) => c.type === 'robot_chassis');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {/* Top Studio Bar */}
      <header
        style={{
          minHeight: 44,
          background: '#020617',
          borderBottom: '1px solid #1e293b',
          padding: '4px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 15, color: '#38bdf8', marginRight: 2 }}>DycTh 3D</strong>
          <select
            aria-label="Selecionar projeto"
            value={currentProjectId}
            onChange={(e) => {
              const found = allProjects.find((p) => p.id === e.target.value);
              if (found) loadProject(found);
            }}
            style={{
              padding: '4px 6px',
              borderRadius: 6,
              background: '#0f172a',
              color: '#f8fafc',
              border: '1px solid #334155',
              fontSize: 11.5,
              maxWidth: 230,
            }}
          >
            <optgroup label="Novo">
              <option value={BLANK_PROJECT.id}>{BLANK_PROJECT.name}</option>
            </optgroup>
            <optgroup label="Exemplos Prontos (Arduino / Pico / ESP32)">
              {STARTER_PROJECTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Projetos Avançados Multi-Placa (E8)">
              {ADVANCED_PROJECTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            {savedProjects.length > 0 && (
              <optgroup label="Meus Projetos Salvos">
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
            aria-label="Nome do projeto"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder="Nome do projeto"
            style={{
              padding: '4px 7px',
              borderRadius: 5,
              background: '#0f172a',
              color: '#f8fafc',
              border: '1px solid #334155',
              fontSize: 11.5,
              width: 150,
            }}
          />

          <button
            onClick={() => loadProject(BLANK_PROJECT)}
            title="Abrir Bancada Vazia"
            style={{ ...headerBtnStyle, background: '#0369a1', border: '1px solid #0284c7', color: '#f8fafc' }}
          >
            + Nova Bancada
          </button>
          <button
            onClick={handleClearWorkbench}
            disabled={components.length === 0 && wires.length === 0}
            title="Limpar peças e fios da bancada (desfazível com Ctrl+Z)"
            style={{
              ...headerBtnStyle,
              opacity: components.length === 0 && wires.length === 0 ? 0.45 : 1,
            }}
          >
            Limpar Bancada
          </button>
          <button onClick={handleDuplicateProject} title="Duplicar projeto atual" style={headerBtnStyle}>
            Duplicar
          </button>
          <button onClick={handleSaveProject} title="Salvar projeto no navegador" style={headerBtnStyle}>
            Salvar
          </button>
          {isSavedProject && (
            <button
              onClick={handleDeleteSavedProject}
              title="Excluir projeto salvo"
              style={{ ...headerBtnStyle, background: '#7f1d1d', border: '1px solid #dc2626', color: '#fecaca' }}
            >
              Excluir Projeto
            </button>
          )}
          <button
            onClick={undo}
            disabled={!canUndo}
            title="Desfazer (Ctrl+Z)"
            style={{ ...headerBtnStyle, opacity: canUndo ? 1 : 0.4 }}
          >
            ↶
          </button>
          <button
            onClick={redo}
            disabled={!canRedo}
            title="Refazer (Ctrl+Y)"
            style={{ ...headerBtnStyle, opacity: canRedo ? 1 : 0.4 }}
          >
            ↷
          </button>
          <button onClick={handleExportJson} style={headerBtnStyle}>
            Exportar .json
          </button>
          <label style={headerBtnStyle}>
            Importar
            <input type="file" accept=".json" onChange={handleImportJson} style={{ display: 'none' }} />
          </label>
        </div>

        {/* View Mode Switcher */}
        <div style={{ display: 'flex', gap: 4 }}>
          {(
            [
              ['workbench', 'Bancada 3D'],
              ['obstacles', 'Arena Obstáculos'],
              ['line-track', 'Seguidor de Linha'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              style={{
                padding: '5px 10px',
                borderRadius: 5,
                border: '1px solid #334155',
                background: viewMode === mode ? '#0284c7' : '#0f172a',
                color: '#f8fafc',
                fontSize: 11,
                fontWeight: viewMode === mode ? 600 : 400,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {alertBanner && (
        <div
          role="alert"
          style={{
            background: '#450a0a',
            borderBottom: '1px solid #ef4444',
            color: '#fecaca',
            padding: '8px 14px',
            fontSize: 12,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <strong style={{ color: '#fca5a5' }}>{alertBanner.title}</strong>
            <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
              {alertBanner.details.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            {alertBanner.offerExport && (
              <button
                onClick={handleExportJson}
                style={{
                  padding: '3px 8px',
                  borderRadius: 4,
                  border: '1px solid #f87171',
                  background: '#7f1d1d',
                  color: '#fef2f2',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                Exportar .json
              </button>
            )}
            <button
              onClick={() => setAlertBanner(null)}
              aria-label="Fechar aviso"
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                border: '1px solid #7f1d1d',
                background: '#1e293b',
                color: '#f8fafc',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', position: 'relative' }}>
        {viewMode === 'workbench' && (
          <ComponentPalette
            wireColor={wireColor}
            wireRouteStyle={wireRouteStyle}
            onWireColorChange={setWireColor}
            onWireRouteStyleChange={setWireRouteStyle}
            onAddComponent={handleAddComponent}
          />
        )}

        <div style={{ flex: 1, position: 'relative', display: 'flex' }}>
          <Suspense
            fallback={
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0b1120', color: '#94a3b8', fontSize: 13 }}>
                Carregando motor 3D...
              </div>
            }
          >
            <SceneCanvas
              viewMode={viewMode}
              components={components}
              wires={wires}
              telemetry={telemetry}
              bridge={bridge}
              resetCounter={resetCounter}
              arenaConfig={arenaConfig}
              workbenchPhysics={workbenchPhysics}
              selectedComponentId={selectedComponentId}
              selectedWireId={selectedWireId}
              pendingWireStart={pendingWireStart}
              wireColor={wireColor}
              onSelectComponent={setSelectedComponentId}
              onSelectWire={setSelectedWireId}
              onMoveComponent={handleMoveComponent}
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
              onHoverPin={setHoverPin}
            />
          </Suspense>

          {/* Floating quick-action toolbar for selected part / wire */}
          {viewMode === 'workbench' && (
            <SelectionToolbar
              selectedComponent={selectedComp}
              selectedWire={selectedWire}
              onRotate={handleRotateComponent}
              onDuplicate={handleDuplicateComponent}
              onDeleteComponent={handleDeleteComponent}
              onUpdateWire={handleUpdateWire}
              onDeleteWire={handleDeleteWire}
            />
          )}

          {/* Top-left floating status pills inside 3D viewport */}
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              pointerEvents: 'none',
              maxWidth: 440,
            }}
          >
            {hoverPin && (
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.9)',
                  border: '1px solid #38bdf8',
                  color: '#f8fafc',
                  padding: '4px 8px',
                  borderRadius: 6,
                  fontSize: 12,
                }}
              >
                {hoverPin}
              </div>
            )}

            {pendingWireStart && (
              <div
                style={{
                  background: 'rgba(2, 132, 199, 0.92)',
                  color: '#fff',
                  padding: '5px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                  pointerEvents: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>Ligando fio de {pendingWireStart.pinId}... Clique no pino destino.</span>
                <button
                  onClick={() => setPendingWireStart(null)}
                  style={{
                    background: '#0f172a',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 4,
                    padding: '2px 6px',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Esc
                </button>
              </div>
            )}

            {viewMode !== 'workbench' && !hasRobot && (
              <div
                style={{
                  background: 'rgba(180, 83, 9, 0.92)',
                  color: '#fef3c7',
                  padding: '6px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                }}
              >
                Adicione e conecte um Chassi Robô + L298N na Bancada 3D (ou abra um exemplo de Robô 3D) para dirigir na Arena!
              </div>
            )}

            {telemetry.faults.map((f) => (
              <div
                key={f.id}
                style={{
                  background: f.severity === 'error' ? 'rgba(153, 27, 27, 0.94)' : 'rgba(146, 64, 14, 0.92)',
                  border: `1px solid ${f.severity === 'error' ? '#ef4444' : '#f59e0b'}`,
                  color: '#fef2f2',
                  padding: '6px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                }}
              >
                {f.message}
              </div>
            ))}
          </div>
        </div>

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
          arenaConfig={arenaConfig}
          workbenchPhysics={workbenchPhysics}
          onArenaConfigChange={setArenaConfig}
          onToggleWorkbenchPhysics={setWorkbenchPhysics}
          onProbeAChange={setProbeA}
          onProbeBChange={setProbeB}
          onRequestProbeCapture={setProbeCaptureSlot}
          onPublishMqtt={(topic, payload) => bridge.publishMqtt(topic, payload)}
          onConnectMqttWs={(url) => bridge.connectMqttWs(url)}
          onToggleMute={() => setMuted((m) => !m)}
          onToggleRun={() => bridge.setRunning(!telemetry.running)}
          onReset={() => {
            bridge.reset();
            setResetCounter((c) => c + 1);
          }}
          onTimeScale={(s) => bridge.setTimeScale(s)}
          onClearSerial={() => bridge.clearSerial()}
          onSelectComponent={setSelectedComponentId}
          onSelectWire={setSelectedWireId}
          onUpdateComponent={handleUpdateComponent}
          onLiveUpdateComponent={handleLiveUpdateComponent}
          onDuplicateComponent={handleDuplicateComponent}
          onDeleteComponent={handleDeleteComponent}
          onUpdateWire={handleUpdateWire}
          onDeleteWire={handleDeleteWire}
        />
      </div>
    </div>
  );
}
