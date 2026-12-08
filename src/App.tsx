import { type ChangeEvent, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { buzzerAudio } from './audio/buzzerAudio';
import {
  COMPONENT_CATALOG,
  ComponentType,
  PlacedComponent,
  WireConnection,
} from './catalog/components';
import { ComponentPalette } from './components/ComponentPalette';
import { ControlPanel } from './components/ControlPanel';
import {
  loadSavedProjects,
  saveProjectToStorage,
  SimProject,
  STARTER_PROJECTS,
  WorkspaceViewMode,
} from './projects/projectStore';
import { findBreadboardPinContacts, snapComponentToBreadboards } from './scene/breadboardSnap';
import type { PendingWireStart } from './scene/WorkbenchScene';
import { ESP32_PRESETS } from './sim/mcu/esp32Presets';
import { RP2040_PRESETS } from './sim/mcu/rp2040Presets';
import { FIRMWARE_PRESETS } from './sim/presets';
import { SimBridge, SimTelemetry } from './sim/simBridge';

const SceneCanvas = lazy(() =>
  import('./scene/SceneCanvas').then((m) => ({ default: m.SceneCanvas })),
);

const INITIAL_TELEMETRY: SimTelemetry = {
  running: false,
  timeScale: 1.0,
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
  relayStates: {},
  l298nMotors: {},
  oledBuffers: {},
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

export function App() {
  const [savedProjects, setSavedProjects] = useState<SimProject[]>(() => loadSavedProjects());
  const allProjects = useMemo(() => [...STARTER_PROJECTS, ...savedProjects], [savedProjects]);

  const [currentProjectId, setCurrentProjectId] = useState<string>(STARTER_PROJECTS[0].id);
  const [projectName, setProjectName] = useState<string>(STARTER_PROJECTS[0].name);
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>(STARTER_PROJECTS[0].viewMode);
  const [components, setComponents] = useState<PlacedComponent[]>(STARTER_PROJECTS[0].components);
  const [wires, setWires] = useState<WireConnection[]>(STARTER_PROJECTS[0].wires);

  const [telemetry, setTelemetry] = useState<SimTelemetry>(INITIAL_TELEMETRY);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>('uno');
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [pendingWireStart, setPendingWireStart] = useState<PendingWireStart | null>(null);
  const [wireColor, setWireColor] = useState<string>('#ef4444');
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

  useEffect(() => {
    return () => {
      buzzerAudio.dispose();
      bridge.dispose();
    };
  }, [bridge]);

  // Cancel wire drawing on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingWireStart(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Drive Web Audio buzzer from active buzzers
  useEffect(() => {
    if (!telemetry.running || telemetry.halted) {
      buzzerAudio.update(0, true);
      return;
    }
    const activeFreq = Object.values(telemetry.buzzerFreqs).find((f) => f >= 40) ?? 0;
    buzzerAudio.update(activeFreq, muted);
  }, [telemetry.running, telemetry.halted, telemetry.buzzerFreqs, muted]);

  const loadProject = (proj: SimProject) => {
    bridge.setRunning(false);
    setCurrentProjectId(proj.id);
    setProjectName(proj.name);
    setViewMode(proj.viewMode);
    const clonedComps = structuredClone(proj.components);
    const clonedWires = structuredClone(proj.wires);
    setComponents(clonedComps);
    setWires(clonedWires);
    setSelectedComponentId(clonedComps[0]?.id ?? null);
    setSelectedWireId(null);
    setPendingWireStart(null);
    bridge.syncCircuit(clonedComps, clonedWires, true);
    setResetCounter((c) => c + 1);
  };

  const handleAddComponent = (type: ComponentType) => {
    const def = COMPONENT_CATALOG[type];
    const id = uid(type);
    let props: PlacedComponent['props'] = {};
    if (type === 'arduino_uno') {
      const p = FIRMWARE_PRESETS[0];
      props = { firmwarePresetId: p.id, code: p.inoSource, hexOrBin: p.hex, binaryFormat: 'hex' };
    } else if (type === 'rpi_pico') {
      const p = RP2040_PRESETS.blink;
      props = { firmwarePresetId: p.id, code: p.code, hexOrBin: p.binBase64, binaryFormat: 'bin' };
    } else if (type === 'esp32_devkit') {
      const p = ESP32_PRESETS.blink;
      props = { firmwarePresetId: p.id, code: p.code, hexOrBin: p.wasmBase64, binaryFormat: 'wasm' };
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

    const offset = (components.length % 5) * 0.025 - 0.05;
    const comp: PlacedComponent = {
      id,
      type,
      label: def.name.split(' ')[0],
      position: [offset, 0, -0.06],
      rotationY: 0,
      props,
    };
    setComponents((prev) => [...prev, comp]);
    setSelectedComponentId(id);
    setSelectedWireId(null);
  };

  const handlePinClick = (componentId: string, pinId: string) => {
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
    };
    setWires((prev) => [...prev, wire]);
    setPendingWireStart(null);
  };

  const handleSaveProject = () => {
    const isStarter = STARTER_PROJECTS.some((p) => p.id === currentProjectId);
    const saveId = isStarter ? uid('proj') : currentProjectId;
    const saveName = isStarter ? `${projectName} (Meu)` : projectName;
    const proj: SimProject = {
      id: saveId,
      name: saveName,
      description: 'Projeto salvo no navegador',
      viewMode,
      components,
      wires,
    };
    const next = saveProjectToStorage(proj);
    setSavedProjects(next);
    setCurrentProjectId(saveId);
    setProjectName(saveName);
  };

  const handleExportJson = () => {
    const proj: SimProject = {
      id: currentProjectId,
      name: projectName,
      description: 'Exportado do DycTh Lab 3D',
      viewMode,
      components,
      wires,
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
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as SimProject;
      if (Array.isArray(parsed.components) && Array.isArray(parsed.wires)) {
        loadProject({ ...parsed, id: uid('import') });
      }
    } catch {
      // Ignore malformed JSON
    }
    e.target.value = '';
  };

  const hasRobot = components.some((c) => c.type === 'robot_chassis');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {/* Top Studio Bar */}
      <header
        style={{
          height: 44,
          background: '#020617',
          borderBottom: '1px solid #1e293b',
          padding: '0 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong style={{ fontSize: 15, color: '#38bdf8' }}>DycTh 3D</strong>
          <select
            value={currentProjectId}
            onChange={(e) => {
              const found = allProjects.find((p) => p.id === e.target.value);
              if (found) loadProject(found);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              background: '#0f172a',
              color: '#f8fafc',
              border: '1px solid #334155',
              fontSize: 12,
              maxWidth: 320,
            }}
          >
            <optgroup label="Exemplos Prontos (Arduino / Pico / ESP32)">
              {STARTER_PROJECTS.map((p) => (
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

          <button
            onClick={handleSaveProject}
            style={{
              padding: '4px 10px',
              borderRadius: 5,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#e2e8f0',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            Salvar
          </button>
          <button
            onClick={handleExportJson}
            style={{
              padding: '4px 10px',
              borderRadius: 5,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#e2e8f0',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            Exportar .json
          </button>
          <label
            style={{
              padding: '4px 10px',
              borderRadius: 5,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#e2e8f0',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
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

      {/* Main Workspace */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', position: 'relative' }}>
        {viewMode === 'workbench' && (
          <ComponentPalette
            wireColor={wireColor}
            onWireColorChange={setWireColor}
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
              selectedComponentId={selectedComponentId}
              selectedWireId={selectedWireId}
              pendingWireStart={pendingWireStart}
              wireColor={wireColor}
              onSelectComponent={setSelectedComponentId}
              onSelectWire={setSelectedWireId}
              onMoveComponent={(id, pos) =>
                setComponents((prev) => {
                  const moved = prev.find((c) => c.id === id);
                  if (!moved) return prev;
                  if (moved.type === 'breadboard') {
                    const dx = pos[0] - moved.position[0];
                    const dy = pos[1] - moved.position[1];
                    const dz = pos[2] - moved.position[2];
                    const mountedIds = new Set(
                      findBreadboardPinContacts(prev)
                        .filter((ct) => ct.breadboardId === id)
                        .map((ct) => ct.componentId),
                    );
                    return prev.map((c) => {
                      if (c.id === id) return { ...c, position: pos };
                      if (mountedIds.has(c.id)) {
                        return { ...c, position: [c.position[0] + dx, c.position[1] + dy, c.position[2] + dz] };
                      }
                      return c;
                    });
                  }
                  return prev.map((c) => (c.id === id ? { ...c, position: pos } : c));
                })
              }
              onPinClick={handlePinClick}
              onButtonPress={(id, pressed) =>
                setComponents((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, props: { ...c.props, pressed } } : c)),
                )
              }
              onHoverPin={setHoverPin}
            />
          </Suspense>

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
          onUpdateComponent={(id, patch) =>
            setComponents((prev) => {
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
            })
          }
          onDeleteComponent={(id) => {
            setComponents((prev) => prev.filter((c) => c.id !== id));
            setWires((prev) => prev.filter((w) => w.fromComponentId !== id && w.toComponentId !== id));
            if (selectedComponentId === id) setSelectedComponentId(null);
          }}
          onDeleteWire={(wid) => {
            setWires((prev) => prev.filter((w) => w.id !== wid));
            if (selectedWireId === wid) setSelectedWireId(null);
          }}
        />
      </div>
    </div>
  );
}
