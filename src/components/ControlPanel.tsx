import { type ChangeEvent, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { COMPONENT_CATALOG, PlacedComponent, WireConnection } from '../catalog/components';
import type { ArenaConfig } from '../scene/PhysicsWorld';
import { computeSourceHash, isMcuCodeDirty } from '../sim/hash';
import { ESP32_PRESETS } from '../sim/mcu/esp32Presets';
import { RP2040_PRESETS } from '../sim/mcu/rp2040Presets';
import { RPI_PYTHON_PRESETS } from '../sim/mcu/rpiPresets';
import { FIRMWARE_PRESETS } from '../sim/presets';
import type { SimTelemetry } from '../sim/simBridge';
import { ArenaEditorPanel } from './ArenaEditorPanel';
import { CodeEditorPanel } from './CodeEditorPanel';

const LabInstrumentsPanel = lazy(() =>
  import('./LabInstrumentsPanel').then((m) => ({ default: m.LabInstrumentsPanel })),
);
const IotTelemetryPanel = lazy(() =>
  import('./IotTelemetryPanel').then((m) => ({ default: m.IotTelemetryPanel })),
);

type PanelTab = 'code' | 'lab' | 'inspector' | 'serial';

interface ControlPanelProps {
  telemetry: SimTelemetry;
  components: PlacedComponent[];
  wires: WireConnection[];
  selectedComponentId: string | null;
  selectedWireId: string | null;
  muted: boolean;
  probeCaptureSlot: 'A' | 'B' | null;
  probeA: string;
  probeB: string;
  arenaConfig: ArenaConfig;
  workbenchPhysics: boolean;
  onArenaConfigChange: (next: ArenaConfig) => void;
  onToggleWorkbenchPhysics: (enabled: boolean) => void;
  onProbeAChange: (node: string) => void;
  onProbeBChange: (node: string) => void;
  onRequestProbeCapture: (slot: 'A' | 'B' | null) => void;
  onPublishMqtt: (topic: string, payload: string) => void;
  onConnectMqttWs: (url: string) => void;
  onToggleMute: () => void;
  onToggleRun: () => void;
  onReset: () => void;
  onTimeScale: (scale: number) => void;
  onClearSerial: () => void;
  onSelectComponent: (id: string | null) => void;
  onSelectWire: (id: string | null) => void;
  onUpdateComponent: (id: string, patch: Partial<PlacedComponent>) => void;
  onLiveUpdateComponent?: (id: string, patch: Partial<PlacedComponent>) => void;
  onDuplicateComponent: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onUpdateWire?: (id: string, patch: Partial<WireConnection>) => void;
  onDeleteWire: (id: string) => void;
}

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function ControlPanel({
  telemetry,
  components,
  wires,
  selectedComponentId,
  selectedWireId,
  muted,
  probeCaptureSlot,
  probeA,
  probeB,
  arenaConfig,
  workbenchPhysics,
  onArenaConfigChange,
  onToggleWorkbenchPhysics,
  onProbeAChange,
  onProbeBChange,
  onRequestProbeCapture,
  onPublishMqtt,
  onConnectMqttWs,
  onToggleMute,
  onToggleRun,
  onReset,
  onTimeScale,
  onClearSerial,
  onSelectComponent,
  onSelectWire,
  onUpdateComponent,
  onLiveUpdateComponent,
  onDuplicateComponent,
  onDeleteComponent,
  onUpdateWire,
  onDeleteWire,
}: ControlPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('code');
  const liveUpdate = onLiveUpdateComponent ?? onUpdateComponent;

  const selectedComp = useMemo(
    () => components.find((c) => c.id === selectedComponentId) ?? null,
    [components, selectedComponentId],
  );
  const selectedWire = useMemo(
    () => wires.find((w) => w.id === selectedWireId) ?? null,
    [wires, selectedWireId],
  );
  const activeMcu = useMemo(
    () =>
      selectedComp && COMPONENT_CATALOG[selectedComp.type].isMcu
        ? selectedComp
        : components.find((c) => COMPONENT_CATALOG[c.type].isMcu) ?? null,
    [selectedComp, components],
  );

  const faultCount = telemetry.faults.length;
  const hasErrorFault = telemetry.faults.some((f) => f.severity === 'error');

  const [autoCompileOnRun, setAutoCompileOnRun] = useState(false);
  const [currentCodeHash, setCurrentCodeHash] = useState<string | null>(null);
  const compileNowRef = useRef<(() => Promise<boolean>) | null>(null);

  const activePresetMeta = useMemo(() => {
    const pid = activeMcu?.props?.firmwarePresetId;
    if (!pid || !activeMcu) return undefined;
    if (activeMcu.type === 'arduino_uno' || activeMcu.type === 'arduino_nano' || activeMcu.type === 'arduino_mega') {
      const p = FIRMWARE_PRESETS.find((x) => x.id === pid);
      return p ? { source: p.inoSource, binarySource: p.binarySource } : undefined;
    }
    if (activeMcu.type === 'rpi_pico' || activeMcu.type === 'rpi_pico_w') {
      const p = Object.values(RP2040_PRESETS).find((x) => x.id === pid);
      return p ? { source: p.code, binarySource: p.binarySource } : undefined;
    }
    if (activeMcu.type === 'esp32_devkit' || activeMcu.type === 'esp32_s3') {
      const p = Object.values(ESP32_PRESETS).find((x) => x.id === pid);
      return p ? { source: p.code, binarySource: p.binarySource } : undefined;
    }
    return undefined;
  }, [activeMcu]);

  useEffect(() => {
    let active = true;
    const code = activeMcu?.props?.code ?? '';
    computeSourceHash(code, activeMcu?.props?.files)
      .then((h) => { if (active) setCurrentCodeHash(h); })
      .catch(() => { if (active) setCurrentCodeHash(null); });
    return () => { active = false; };
  }, [activeMcu?.id, activeMcu?.props?.code, activeMcu?.props?.files]);

  const isCodeDirty =
    Boolean(activeMcu) &&
    activeMcu!.type !== 'rpi_sbc' &&
    isMcuCodeDirty({
      code: activeMcu!.props?.code ?? '',
      currentCodeHash,
      sourceHash: activeMcu!.props?.sourceHash,
      presetSource: activePresetMeta?.source,
    });

  const handlePlayPause = async () => {
    if (!telemetry.running && autoCompileOnRun && isCodeDirty && compileNowRef.current) {
      const ok = await compileNowRef.current();
      if (!ok) return;
    }
    onToggleRun();
  };

  const handleBinaryUpload = async (e: ChangeEvent<HTMLInputElement>, mcu: PlacedComponent) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'hex') {
      const hex = await file.text();
      onUpdateComponent(mcu.id, {
        props: { ...mcu.props, hexOrBin: hex, binaryFormat: 'hex', firmwarePresetId: undefined },
      });
    } else if (ext === 'py') {
      const py = await file.text();
      onUpdateComponent(mcu.id, {
        props: { ...mcu.props, code: py, hexOrBin: py, binaryFormat: 'py', firmwarePresetId: undefined },
      });
    } else if (ext === 'uf2' || ext === 'bin' || ext === 'wasm') {
      const buf = await file.arrayBuffer();
      onUpdateComponent(mcu.id, {
        props: {
          ...mcu.props,
          hexOrBin: bufferToBase64(buf),
          binaryFormat: ext,
          firmwarePresetId: undefined,
        },
      });
    }
    e.target.value = '';
  };

  const renderMcuSection = (mcu: PlacedComponent) => {
    const mcuDrive = telemetry.mcuOutputs[mcu.id] ?? {};
    const activePins = Object.entries(mcuDrive).filter(([, v]) => v.outputActive);

    return (
      <div
        style={{
          padding: 10,
          borderRadius: 8,
          background: '#111827',
          border: '1px solid #1e293b',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 600, color: '#38bdf8' }}>
          Firmware: {mcu.label}
        </div>

        {(mcu.type === 'arduino_uno' || mcu.type === 'arduino_nano' || mcu.type === 'arduino_mega') && (
          <>
            <select
              value={mcu.props?.firmwarePresetId ?? ''}
              onChange={(e) => {
                const p = FIRMWARE_PRESETS.find((x) => x.id === e.target.value);
                if (!p) return;
                onUpdateComponent(mcu.id, {
                  props: {
                    ...mcu.props,
                    firmwarePresetId: p.id,
                    code: p.inoSource,
                    hexOrBin: p.hex,
                    binaryFormat: 'hex',
                  },
                });
              }}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                fontSize: 12,
              }}
            >
              <option value="" disabled>
                Selecionar preset AVR...
              </option>
              {FIRMWARE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <CodeEditorPanel
              board={mcu.type}
              code={mcu.props?.code ?? ''}
              files={mcu.props?.files}
              isDirty={isCodeDirty}
              binarySource={activePresetMeta?.binarySource}
              autoCompileOnRun={autoCompileOnRun}
              onAutoCompileOnRunChange={setAutoCompileOnRun}
              compileNowRef={compileNowRef}
              onChange={(code) => liveUpdate(mcu.id, { props: { ...mcu.props, code } })}
              onFilesChange={(files) => liveUpdate(mcu.id, { props: { ...mcu.props, files } })}
              onCompiledBinary={(binary, format, sourceHash, binaryHash) =>
                onUpdateComponent(mcu.id, {
                  props: { ...mcu.props, hexOrBin: binary, binaryFormat: format, sourceHash, binaryHash, firmwarePresetId: undefined },
                })
              }
            />
          </>
        )}

        {(mcu.type === 'rpi_pico' || mcu.type === 'rpi_pico_w') && (
          <>
            <select
              value={mcu.props?.firmwarePresetId ?? ''}
              onChange={(e) => {
                const p = Object.values(RP2040_PRESETS).find((x) => x.id === e.target.value);
                if (!p) return;
                onUpdateComponent(mcu.id, {
                  props: {
                    ...mcu.props,
                    firmwarePresetId: p.id,
                    code: p.code,
                    hexOrBin: p.binBase64,
                    binaryFormat: 'bin',
                  },
                });
              }}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                fontSize: 12,
              }}
            >
              <option value="" disabled>
                Selecionar preset RP2040...
              </option>
              {Object.values(RP2040_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <CodeEditorPanel
              board={mcu.type}
              code={mcu.props?.code ?? ''}
              files={mcu.props?.files}
              isDirty={isCodeDirty}
              binarySource={activePresetMeta?.binarySource}
              autoCompileOnRun={autoCompileOnRun}
              onAutoCompileOnRunChange={setAutoCompileOnRun}
              compileNowRef={compileNowRef}
              onChange={(code) => liveUpdate(mcu.id, { props: { ...mcu.props, code } })}
              onFilesChange={(files) => liveUpdate(mcu.id, { props: { ...mcu.props, files } })}
              onCompiledBinary={(binary, format, sourceHash, binaryHash) =>
                onUpdateComponent(mcu.id, {
                  props: { ...mcu.props, hexOrBin: binary, binaryFormat: format, sourceHash, binaryHash, firmwarePresetId: undefined },
                })
              }
            />
          </>
        )}

        {(mcu.type === 'esp32_devkit' || mcu.type === 'esp32_s3') && (
          <>
            <select
              value={mcu.props?.firmwarePresetId ?? ''}
              onChange={(e) => {
                const p = Object.values(ESP32_PRESETS).find((x) => x.id === e.target.value);
                if (!p) return;
                onUpdateComponent(mcu.id, {
                  props: {
                    ...mcu.props,
                    firmwarePresetId: p.id,
                    code: p.code,
                    hexOrBin: p.wasmBase64,
                    binaryFormat: 'wasm',
                  },
                });
              }}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                fontSize: 12,
              }}
            >
              <option value="" disabled>
                Selecionar preset ESP32...
              </option>
              {Object.values(ESP32_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <CodeEditorPanel
              board={mcu.type}
              code={mcu.props?.code ?? ''}
              files={mcu.props?.files}
              isDirty={isCodeDirty}
              binarySource={activePresetMeta?.binarySource}
              autoCompileOnRun={autoCompileOnRun}
              onAutoCompileOnRunChange={setAutoCompileOnRun}
              compileNowRef={compileNowRef}
              onChange={(code) => liveUpdate(mcu.id, { props: { ...mcu.props, code } })}
              onFilesChange={(files) => liveUpdate(mcu.id, { props: { ...mcu.props, files } })}
              onCompiledBinary={(binary, format, sourceHash, binaryHash) =>
                onUpdateComponent(mcu.id, {
                  props: { ...mcu.props, hexOrBin: binary, binaryFormat: format, sourceHash, binaryHash, firmwarePresetId: undefined },
                })
              }
            />
          </>
        )}

        {mcu.type === 'rpi_sbc' && (
          <>
            <select
              value={mcu.props?.firmwarePresetId ?? ''}
              onChange={(e) => {
                const p = Object.values(RPI_PYTHON_PRESETS).find((x) => x.id === e.target.value);
                if (!p) return;
                onUpdateComponent(mcu.id, {
                  props: {
                    ...mcu.props,
                    firmwarePresetId: p.id,
                    code: p.code,
                    hexOrBin: p.code,
                    binaryFormat: 'py',
                  },
                });
              }}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                fontSize: 12,
              }}
            >
              <option value="" disabled>
                Selecionar script Python...
              </option>
              {Object.values(RPI_PYTHON_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <CodeEditorPanel
              board="rpi_sbc"
              code={mcu.props?.code ?? ''}
              files={mcu.props?.files}
              onChange={(code) => liveUpdate(mcu.id, { props: { ...mcu.props, code } })}
              onFilesChange={(files) => liveUpdate(mcu.id, { props: { ...mcu.props, files } })}
              onCompiledBinary={(binary, format) =>
                onUpdateComponent(mcu.id, {
                  props: { ...mcu.props, code: binary, hexOrBin: binary, binaryFormat: format, firmwarePresetId: undefined },
                })
              }
            />
          </>
        )}

        <label
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '5px 8px',
            borderRadius: 6,
            background: '#1e293b',
            border: '1px dashed #475569',
            color: '#cbd5e1',
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          {mcu.type === 'arduino_uno' || mcu.type === 'arduino_nano' || mcu.type === 'arduino_mega'
            ? 'Carregar .hex'
            : mcu.type === 'rpi_pico' || mcu.type === 'rpi_pico_w'
              ? 'Carregar .uf2 / .bin / .hex'
              : mcu.type === 'rpi_sbc'
                ? 'Carregar script .py'
                : 'Carregar .wasm (@hdevlop/esp32-wasm)'}
          <input
            type="file"
            accept={
              mcu.type === 'arduino_uno' || mcu.type === 'arduino_nano' || mcu.type === 'arduino_mega'
                ? '.hex'
                : mcu.type === 'rpi_pico' || mcu.type === 'rpi_pico_w'
                  ? '.uf2,.bin,.hex'
                  : mcu.type === 'rpi_sbc'
                    ? '.py'
                    : '.wasm'
            }
            onChange={(e) => handleBinaryUpload(e, mcu)}
            style={{ display: 'none' }}
          />
        </label>

        {activePins.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {activePins.map(([pid, st]) => (
              <span
                key={pid}
                style={{
                  fontSize: 10,
                  padding: '2px 5px',
                  borderRadius: 4,
                  background: st.high ? '#14532d' : '#1e293b',
                  color: st.high ? '#4ade80' : '#94a3b8',
                  border: `1px solid ${st.high ? '#22c55e' : '#334155'}`,
                }}
              >
                {pid}:{st.voltage.toFixed(1)}V
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  const tabs: Array<{ id: PanelTab; label: string; badge?: number; badgeColor?: string }> = [
    { id: 'code', label: 'Código' },
    { id: 'lab', label: 'Lab & IoT' },
    {
      id: 'inspector',
      label: 'Inspetor',
      badge: faultCount > 0 ? faultCount : undefined,
      badgeColor: hasErrorFault ? '#ef4444' : '#f59e0b',
    },
    {
      id: 'serial',
      label: 'Serial',
      badge: telemetry.serialLogs.length > 0 ? telemetry.serialLogs.length : undefined,
      badgeColor: '#0284c7',
    },
  ];

  return (
    <aside
      style={{
        width: 344,
        height: '100%',
        background: '#0f172a',
        borderLeft: '1px solid #1e293b',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Fixed Header: Run Controls + Time Scale + Selected Item Card */}
      <div
        style={{
          padding: '12px 14px 10px',
          borderBottom: '1px solid #1e293b',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            onClick={handlePlayPause}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: 6,
              border: isCodeDirty && !telemetry.running ? '1px solid #f59e0b' : 'none',
              cursor: 'pointer',
              fontWeight: 600,
              background: telemetry.running ? '#dc2626' : '#16a34a',
              color: '#fff',
            }}
          >
            {telemetry.running ? 'Pause' : isCodeDirty ? 'Play (código antigo)' : 'Play'}
          </button>
          <button
            onClick={onReset}
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#e2e8f0',
              cursor: 'pointer',
            }}
          >
            Reset
          </button>
          <button
            onClick={onToggleMute}
            title="Mutar/Ativar Buzzer"
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: '1px solid #334155',
              background: muted ? '#1e293b' : '#4c1d95',
              color: '#e2e8f0',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {muted ? 'Mudo' : 'Som'}
          </button>
        </div>

        {isCodeDirty && (
          <div
            role="status"
            style={{
              padding: '4px 8px',
              borderRadius: 4,
              fontSize: 11,
              background: '#451a03',
              border: '1px solid #f59e0b',
              color: '#fde68a',
            }}
          >
            Código editado ainda não compilado.
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, gap: 6 }}>
          <span style={{ color: '#94a3b8' }}>
            Velocidade:
            {telemetry.running && telemetry.realTimeFactor !== null && (
              <span
                style={{
                  marginLeft: 6,
                  fontSize: 10.5,
                  color: telemetry.slowSimulationWarning ? '#fbbf24' : '#38bdf8',
                }}
              >
                {telemetry.realTimeFactor.toFixed(1)}× tempo real
              </span>
            )}
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            {[0.25, 1.0, 2.0].map((s) => (
              <button
                key={s}
                onClick={() => onTimeScale(s)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 4,
                  border: '1px solid #334155',
                  background: telemetry.timeScale === s ? '#0284c7' : '#1e293b',
                  color: '#f8fafc',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        {telemetry.running && telemetry.slowSimulationWarning && telemetry.realTimeFactor !== null && (
          <div
            role="status"
            style={{
              padding: '6px 8px',
              borderRadius: 6,
              background: '#451a03',
              border: '1px solid #f59e0b',
              color: '#fde68a',
              fontSize: 11,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
            }}
          >
            <span>
              Simulação lenta ({telemetry.realTimeFactor.toFixed(1)}× tempo real). Reduza a velocidade
              {workbenchPhysics ? ' ou desligue a física da bancada.' : '.'}
            </span>
            {workbenchPhysics && (
              <button
                onClick={() => onToggleWorkbenchPhysics(false)}
                style={{
                  padding: '3px 6px',
                  borderRadius: 4,
                  border: '1px solid #f59e0b',
                  background: '#78350f',
                  color: '#fef3c7',
                  fontSize: 10.5,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                Desligar física
              </button>
            )}
          </div>
        )}

        {telemetry.stalled && telemetry.stalledMessage && (
          <div
            role="alert"
            style={{
              padding: 8,
              borderRadius: 6,
              background: '#450a0a',
              border: '1px solid #ef4444',
              color: '#fecaca',
              fontSize: 11,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span>{telemetry.stalledMessage}</span>
            <button
              onClick={onReset}
              style={{
                padding: '4px 8px',
                borderRadius: 4,
                border: '1px solid #f87171',
                background: '#991b1b',
                color: '#fff',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              Reiniciar
            </button>
          </div>
        )}

        {telemetry.error && (
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              background: '#450a0a',
              border: '1px solid #ef4444',
              color: '#fecaca',
              fontSize: 11,
            }}
          >
            {telemetry.error}
          </div>
        )}

        {/* Selected Wire Card */}
        {selectedWire && (
          <div
            style={{
              padding: 9,
              borderRadius: 8,
              background: '#111827',
              border: '1px solid #38bdf8',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: '#f8fafc' }}>
                Fio {selectedWire.fromPinId} ↔ {selectedWire.toPinId}
              </span>
              <button
                onClick={() => onDeleteWire(selectedWire.id)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 4,
                  border: 'none',
                  background: '#dc2626',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                Remover Fio
              </button>
            </div>
            {onUpdateWire && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  {['#ef4444', '#111827', '#3b82f6', '#22c55e', '#eab308', '#a855f7'].map((hex) => (
                    <button
                      key={hex}
                      onClick={() => onUpdateWire(selectedWire.id, { color: hex })}
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        background: hex,
                        border: selectedWire.color === hex ? '2px solid #f8fafc' : '1px solid #475569',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
                <button
                  onClick={() =>
                    onUpdateWire(selectedWire.id, {
                      routeStyle: selectedWire.routeStyle === 'orthogonal' ? 'curved' : 'orthogonal',
                    })
                  }
                  style={{
                    padding: '3px 7px',
                    borderRadius: 4,
                    border: '1px solid #334155',
                    background: '#1e293b',
                    color: '#e2e8f0',
                    fontSize: 10.5,
                    cursor: 'pointer',
                  }}
                >
                  {selectedWire.routeStyle === 'orthogonal' ? 'Modo: 90°' : 'Modo: Curvo'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Selected Component Card (always visible on top) */}
        {selectedComp && (
          <div
            style={{
              padding: 9,
              borderRadius: 8,
              background: '#111827',
              border: '1px solid #38bdf8',
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <strong style={{ color: '#f8fafc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {selectedComp.label}
              </strong>
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button
                  onClick={() =>
                    onUpdateComponent(selectedComp.id, {
                      rotationY: selectedComp.rotationY + Math.PI / 2,
                    })
                  }
                  title="Girar 90° (R)"
                  style={{
                    padding: '3px 7px',
                    borderRadius: 4,
                    border: '1px solid #334155',
                    background: '#1e293b',
                    color: '#e2e8f0',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  90°
                </button>
                <button
                  onClick={() => onDuplicateComponent(selectedComp.id)}
                  title="Duplicar peça (Ctrl+D)"
                  style={{
                    padding: '3px 7px',
                    borderRadius: 4,
                    border: '1px solid #334155',
                    background: '#1e293b',
                    color: '#e2e8f0',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  Dup
                </button>
                <button
                  onClick={() => onDeleteComponent(selectedComp.id)}
                  title="Excluir peça (Delete)"
                  style={{
                    padding: '3px 7px',
                    borderRadius: 4,
                    border: 'none',
                    background: '#dc2626',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  Excluir
                </button>
              </div>
            </div>

            {selectedComp.type === 'resistor' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Resistência:</span>
                <select
                  value={selectedComp.props?.resistanceOhm ?? 220}
                  onChange={(e) =>
                    onUpdateComponent(selectedComp.id, {
                      props: { ...selectedComp.props, resistanceOhm: Number(e.target.value) },
                    })
                  }
                  style={{
                    padding: '4px 6px',
                    borderRadius: 4,
                    background: '#1e293b',
                    color: '#f8fafc',
                    border: '1px solid #334155',
                  }}
                >
                  {[100, 220, 470, 1000, 10000].map((ohm) => (
                    <option key={ohm} value={ohm}>
                      {ohm >= 1000 ? `${ohm / 1000} kΩ` : `${ohm} Ω`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedComp.type === 'led' && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#94a3b8' }}>
                  Corrente:{' '}
                  <strong style={{ color: telemetry.ledStates[selectedComp.id]?.burnedOut ? '#ef4444' : '#4ade80' }}>
                    {telemetry.ledStates[selectedComp.id]?.burnedOut
                      ? 'QUEIMADO!'
                      : `${(telemetry.ledStates[selectedComp.id]?.currentMa ?? 0).toFixed(1)} mA`}
                  </strong>
                </span>
                <select
                  value={selectedComp.props?.color ?? '#ef4444'}
                  onChange={(e) =>
                    onUpdateComponent(selectedComp.id, {
                      props: { ...selectedComp.props, color: e.target.value },
                    })
                  }
                  style={{
                    padding: '3px 6px',
                    borderRadius: 4,
                    background: '#1e293b',
                    color: '#f8fafc',
                    border: '1px solid #334155',
                  }}
                >
                  <option value="#ef4444">Vermelho</option>
                  <option value="#22c55e">Verde</option>
                  <option value="#3b82f6">Azul</option>
                  <option value="#eab308">Amarelo</option>
                </select>
              </div>
            )}

            {selectedComp.type === 'potentiometer' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Posição do Knob:</span>
                  <strong>{Math.round((selectedComp.props?.potValue ?? 0.5) * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedComp.props?.potValue ?? 0.5}
                  onChange={(e) =>
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, potValue: Number(e.target.value) },
                    })
                  }
                />
              </div>
            )}

            {selectedComp.type === 'button' && (
              <button
                onMouseDown={() =>
                  liveUpdate(selectedComp.id, {
                    props: { ...selectedComp.props, pressed: true },
                  })
                }
                onMouseUp={() =>
                  liveUpdate(selectedComp.id, {
                    props: { ...selectedComp.props, pressed: false },
                  })
                }
                onMouseLeave={() => {
                  if (selectedComp.props?.pressed) {
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, pressed: false },
                    });
                  }
                }}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: selectedComp.props?.pressed ? '#ef4444' : '#334155',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                {selectedComp.props?.pressed ? 'Pressionado!' : 'Segure para Pressionar'}
              </button>
            )}

            {selectedComp.type === 'servo' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Ângulo Servo:</span>
                <strong style={{ color: '#38bdf8' }}>
                  {Math.round(telemetry.servoAngles[selectedComp.id] ?? 0)}°
                </strong>
              </div>
            )}

            {selectedComp.type === 'buzzer' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Frequência:</span>
                <strong style={{ color: '#c084fc' }}>
                  {Math.round(telemetry.buzzerFreqs[selectedComp.id] ?? 0)} Hz
                </strong>
              </div>
            )}

            {selectedComp.type === 'robot_chassis' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#94a3b8' }}>Tração:</span>
                  <select
                    value={selectedComp.props?.chassisDrive ?? '2wd'}
                    onChange={(e) =>
                      onUpdateComponent(selectedComp.id, {
                        props: {
                          ...selectedComp.props,
                          chassisDrive: e.target.value as '2wd' | '4wd' | 'tracked',
                        },
                      })
                    }
                    style={{
                      padding: '3px 6px',
                      borderRadius: 4,
                      background: '#1e293b',
                      color: '#f8fafc',
                      border: '1px solid #334155',
                      fontSize: 11,
                    }}
                  >
                    <option value="2wd">2WD Diferencial</option>
                    <option value="4wd">4WD Tração Integral</option>
                    <option value="tracked">Esteira (Tank)</option>
                  </select>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Alimentação (VCC):</span>
                  <strong style={{ color: (telemetry.robotBindings.supplyVoltage ?? 0) >= 3 ? '#4ade80' : '#f87171' }}>
                    {(telemetry.robotBindings.supplyVoltage ?? 0) > 0
                      ? `${telemetry.robotBindings.supplyVoltage!.toFixed(1)} V`
                      : 'Desligado'}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Carga extra:</span>
                  <strong>{(selectedComp.props?.payloadMassKg ?? 0).toFixed(1)} kg</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={selectedComp.props?.payloadMassKg ?? 0}
                  onChange={(e) =>
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, payloadMassKg: Number(e.target.value) },
                    })
                  }
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8' }}>
                  <span>Motores E / D:</span>
                  <span>
                    {Math.round(telemetry.motors.left * 100)}% / {Math.round(telemetry.motors.right * 100)}%
                  </span>
                </div>
              </div>
            )}

            {selectedComp.type === 'ldr' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Luz Ambiente:</span>
                  <strong>{Math.round((selectedComp.props?.lightLevel ?? 0.5) * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedComp.props?.lightLevel ?? 0.5}
                  onChange={(e) =>
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, lightLevel: Number(e.target.value) },
                    })
                  }
                />
              </div>
            )}

            {selectedComp.type === 'mpu6050' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Inclinação X / Z:</span>
                  <strong>
                    {Math.round(selectedComp.props?.tiltX ?? 0)}° / {Math.round(selectedComp.props?.tiltZ ?? 0)}°
                  </strong>
                </div>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  step={2}
                  value={selectedComp.props?.tiltX ?? 0}
                  onChange={(e) =>
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, tiltX: Number(e.target.value) },
                    })
                  }
                />
                <input
                  type="range"
                  min={-60}
                  max={60}
                  step={2}
                  value={selectedComp.props?.tiltZ ?? 0}
                  onChange={(e) =>
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, tiltZ: Number(e.target.value) },
                    })
                  }
                />
              </div>
            )}

            {selectedComp.type === 'relay_5v' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Contato Relé:</span>
                <strong style={{ color: telemetry.relayStates[selectedComp.id] ? '#4ade80' : '#94a3b8' }}>
                  {telemetry.relayStates[selectedComp.id] ? 'Fechado (COM ↔ NO)' : 'Repouso (COM ↔ NC)'}
                </strong>
              </div>
            )}

            {selectedComp.type === 'l298n_module' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Canais A / B:</span>
                <strong style={{ color: '#38bdf8' }}>
                  {Math.round((telemetry.l298nMotors[selectedComp.id]?.left ?? 0) * 100)}% /{' '}
                  {Math.round((telemetry.l298nMotors[selectedComp.id]?.right ?? 0) * 100)}%
                </strong>
              </div>
            )}

            {selectedComp.type === 'oled_ssd1306' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Display I2C 0x3C:</span>
                <strong
                  style={{
                    color: telemetry.i2cBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                      ? '#4ade80'
                      : '#94a3b8',
                  }}
                >
                  {telemetry.i2cBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                    ? 'Ativo'
                    : 'Aguardando I2C/VCC'}
                </strong>
              </div>
            )}

            {selectedComp.type === 'neopixel' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Anel WS2812:</span>
                <strong style={{ color: '#c084fc' }}>8 LEDs Endereçáveis</strong>
              </div>
            )}

            {selectedComp.type === 'battery_lipo' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Pack LiPo:</span>
                <select
                  value={selectedComp.props?.batteryVoltage ?? 7.4}
                  onChange={(e) =>
                    onUpdateComponent(selectedComp.id, {
                      props: {
                        ...selectedComp.props,
                        batteryVoltage: Number(e.target.value) === 11.1 ? 11.1 : 7.4,
                      },
                    })
                  }
                  style={{
                    padding: '4px 6px',
                    borderRadius: 4,
                    background: '#1e293b',
                    color: '#f8fafc',
                    border: '1px solid #334155',
                  }}
                >
                  <option value={7.4}>7.4 V (2S · 2000 mA)</option>
                  <option value={11.1}>11.1 V (3S · 2000 mA)</option>
                </select>
              </div>
            )}

            {selectedComp.type === 'regulator_7805' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Saída Regulada:</span>
                <strong style={{ color: '#4ade80' }}>5.0 V (máx 1000 mA)</strong>
              </div>
            )}

            {selectedComp.type === 'microsd_module' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>MicroSD SPI:</span>
                <strong
                  style={{
                    color: telemetry.spiBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                      ? '#4ade80'
                      : '#94a3b8',
                  }}
                >
                  {telemetry.spiBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                    ? 'Montado (SPI)'
                    : 'Aguardando SPI/VCC'}
                </strong>
              </div>
            )}

            {selectedComp.type === 'nrf24_radio' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>nRF24L01 2.4GHz:</span>
                <strong
                  style={{
                    color: telemetry.spiBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                      ? '#38bdf8'
                      : '#94a3b8',
                  }}
                >
                  {telemetry.spiBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                    ? `Ativo (${telemetry.rfPacketCount} pkts)`
                    : 'Aguardando SPI/3.3V'}
                </strong>
              </div>
            )}

            {selectedComp.type === 'dht22' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>Temp / Umidade:</span>
                  <strong>
                    {(selectedComp.props?.temperatureC ?? 24).toFixed(1)}°C ·{' '}
                    {Math.round(selectedComp.props?.humidityPct ?? 55)}%
                  </strong>
                </div>
                <input
                  type="range"
                  min={-20}
                  max={60}
                  step={0.5}
                  value={selectedComp.props?.temperatureC ?? 24}
                  onChange={(e) =>
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, temperatureC: Number(e.target.value) },
                    })
                  }
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={selectedComp.props?.humidityPct ?? 55}
                  onChange={(e) =>
                    liveUpdate(selectedComp.id, {
                      props: { ...selectedComp.props, humidityPct: Number(e.target.value) },
                    })
                  }
                />
              </div>
            )}

            {selectedComp.type === 'stepper_nema17' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>Ângulo NEMA 17:</span>
                <strong style={{ color: '#f97316' }}>
                  {Math.round(telemetry.stepperAngles[selectedComp.id] ?? 0)}°
                </strong>
              </div>
            )}

            {selectedComp.type === 'lcd_16x2' && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94a3b8' }}>LCD I2C 0x27:</span>
                <strong
                  style={{
                    color: telemetry.i2cBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                      ? '#84cc16'
                      : '#94a3b8',
                  }}
                >
                  {telemetry.i2cBindings.some((b) => b.deviceId === selectedComp.id && b.powered)
                    ? 'Ativo'
                    : 'Aguardando I2C/VCC'}
                </strong>
              </div>
            )}

            {selectedComp.type === 'keypad_4x4' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ color: '#94a3b8', fontSize: 11 }}>
                  Tecla: <strong>{selectedComp.props?.pressedKey ?? 'Nenhuma'}</strong>
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 3 }}>
                  {['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'].map((k) => (
                    <button
                      key={k}
                      onMouseDown={() =>
                        liveUpdate(selectedComp.id, { props: { ...selectedComp.props, pressedKey: k } })
                      }
                      onMouseUp={() =>
                        liveUpdate(selectedComp.id, { props: { ...selectedComp.props, pressedKey: null } })
                      }
                      onMouseLeave={() => {
                        if (selectedComp.props?.pressedKey === k) {
                          liveUpdate(selectedComp.id, { props: { ...selectedComp.props, pressedKey: null } });
                        }
                      }}
                      style={{
                        padding: '3px 0',
                        borderRadius: 4,
                        border: '1px solid #334155',
                        background: selectedComp.props?.pressedKey === k ? '#0284c7' : '#1e293b',
                        color: '#f8fafc',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedComp.type === 'robot_arm_3dof' && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: '#94a3b8' }}>Juntas (B/O/C/G):</span>
                <strong style={{ color: '#38bdf8' }}>
                  {Math.round(telemetry.armAngles[selectedComp.id]?.baseDeg ?? 90)}° /{' '}
                  {Math.round(telemetry.armAngles[selectedComp.id]?.shoulderDeg ?? 90)}° /{' '}
                  {Math.round(telemetry.armAngles[selectedComp.id]?.elbowDeg ?? 90)}° /{' '}
                  {Math.round(telemetry.armAngles[selectedComp.id]?.gripDeg ?? 90)}°
                </strong>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Tab Bar */}
      <div
        role="tablist"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 2,
          padding: '6px 10px',
          background: '#020617',
          borderBottom: '1px solid #1e293b',
          flexShrink: 0,
        }}
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '6px 4px',
                borderRadius: 5,
                border: active ? '1px solid #38bdf8' : '1px solid transparent',
                background: active ? '#1e293b' : 'transparent',
                color: active ? '#f8fafc' : '#94a3b8',
                fontSize: 11,
                fontWeight: active ? 600 : 400,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
              }}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  style={{
                    minWidth: 15,
                    height: 15,
                    padding: '0 4px',
                    borderRadius: 99,
                    background: tab.badgeColor,
                    color: '#fff',
                    fontSize: 9.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Body */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {activeTab === 'code' &&
          (activeMcu ? (
            renderMcuSection(activeMcu)
          ) : (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: '#111827',
                border: '1px dashed #334155',
                color: '#94a3b8',
                fontSize: 12,
                textAlign: 'center',
              }}
            >
              Adicione uma placa (Arduino Uno, Pico ou ESP32) pela paleta à esquerda para editar e compilar código.
            </div>
          ))}

        {activeTab === 'lab' && (
          <Suspense fallback={<div style={{ fontSize: 12, color: '#94a3b8' }}>Carregando instrumentos...</div>}>
            <LabInstrumentsPanel
              components={components}
              wires={wires}
              telemetry={telemetry}
              probeCaptureSlot={probeCaptureSlot}
              probeA={probeA}
              probeB={probeB}
              onProbeAChange={onProbeAChange}
              onProbeBChange={onProbeBChange}
              onRequestProbeCapture={onRequestProbeCapture}
            />
            {components.some(
              (c) =>
                c.type === 'esp32_devkit' ||
                c.type === 'esp32_s3' ||
                c.type === 'rpi_pico_w' ||
                c.type === 'rpi_sbc',
            ) ? (
              <IotTelemetryPanel
                iotLogs={telemetry.iotLogs}
                wsUrl={telemetry.mqttWsUrl}
                wsConnected={telemetry.mqttWsConnected}
                onConnectWs={onConnectMqttWs}
                onPublishMqtt={onPublishMqtt}
              />
            ) : (
              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: '#111827',
                  border: '1px solid #1e293b',
                  color: '#64748b',
                  fontSize: 11.5,
                }}
              >
                Adicione um ESP32, ESP32-S3, Pico W ou Raspberry Pi SBC na bancada para habilitar o broker MQTT / HTTP virtual.
              </div>
            )}
            <ArenaEditorPanel
              arenaConfig={arenaConfig}
              workbenchPhysics={workbenchPhysics}
              onChange={onArenaConfigChange}
              onToggleWorkbenchPhysics={onToggleWorkbenchPhysics}
            />
          </Suspense>
        )}

        {activeTab === 'inspector' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
            {/* Faults summary */}
            <div
              style={{
                padding: 10,
                borderRadius: 8,
                background: '#111827',
                border: `1px solid ${faultCount > 0 ? (hasErrorFault ? '#ef4444' : '#f59e0b') : '#1e293b'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontWeight: 600, color: faultCount > 0 ? '#fca5a5' : '#4ade80' }}>
                Diagnóstico Elétrico ({faultCount})
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8' }}>
                <span>Orçamento de Energia:</span>
                <strong style={{ color: telemetry.powerBudget.overloaded ? '#f87171' : '#38bdf8' }}>
                  {telemetry.powerBudget.totalLoadMa} / {telemetry.powerBudget.maxSupplyMa} mA
                </strong>
              </div>
              {(telemetry.spiBindings.length > 0 || telemetry.uartLinks.length > 0) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8' }}>
                  <span>Barramentos Ativos:</span>
                  <strong style={{ color: '#cbd5e1' }}>
                    SPI: {telemetry.spiBindings.length} · UART: {telemetry.uartLinks.length}
                  </strong>
                </div>
              )}
              {faultCount === 0 ? (
                <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                  Nenhuma falha elétrica detectada no circuito.
                </div>
              ) : (
                telemetry.faults.map((f) => (
                  <div
                    key={f.id}
                    style={{
                      padding: '5px 8px',
                      borderRadius: 5,
                      background: f.severity === 'error' ? 'rgba(153, 27, 27, 0.5)' : 'rgba(146, 64, 14, 0.45)',
                      color: '#fef2f2',
                      fontSize: 11,
                    }}
                  >
                    {f.message}
                  </div>
                ))
              )}
            </div>

            {/* Components list */}
            <div
              style={{
                padding: 10,
                borderRadius: 8,
                background: '#111827',
                border: '1px solid #1e293b',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <div style={{ fontWeight: 600, color: '#38bdf8' }}>
                Peças na Bancada ({components.length})
              </div>
              {components.length === 0 ? (
                <div style={{ fontSize: 11.5, color: '#64748b' }}>Bancada vazia.</div>
              ) : (
                components.map((c) => {
                  const isSel = c.id === selectedComponentId;
                  return (
                    <div
                      key={c.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '4px 6px',
                        borderRadius: 5,
                        background: isSel ? '#1e3a5f' : '#0f172a',
                        border: `1px solid ${isSel ? '#38bdf8' : '#1e293b'}`,
                      }}
                    >
                      <button
                        onClick={() => {
                          onSelectWire(null);
                          onSelectComponent(c.id);
                        }}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          background: 'transparent',
                          border: 'none',
                          color: '#e2e8f0',
                          fontSize: 11.5,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        {c.label}{' '}
                        <span style={{ color: '#64748b', fontSize: 10 }}>
                          ({COMPONENT_CATALOG[c.type].name.split(' ')[0]})
                        </span>
                      </button>
                      <button
                        onClick={() => onDeleteComponent(c.id)}
                        title="Excluir peça"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#f87171',
                          cursor: 'pointer',
                          fontSize: 11,
                          padding: '0 4px',
                        }}
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Wires list */}
            <div
              style={{
                padding: 10,
                borderRadius: 8,
                background: '#111827',
                border: '1px solid #1e293b',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <div style={{ fontWeight: 600, color: '#38bdf8' }}>
                Fios Conectados ({wires.length})
              </div>
              {wires.length === 0 ? (
                <div style={{ fontSize: 11.5, color: '#64748b' }}>Nenhum fio conectado.</div>
              ) : (
                wires.map((w) => {
                  const isSel = w.id === selectedWireId;
                  return (
                    <div
                      key={w.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '4px 6px',
                        borderRadius: 5,
                        background: isSel ? '#1e3a5f' : '#0f172a',
                        border: `1px solid ${isSel ? '#38bdf8' : '#1e293b'}`,
                      }}
                    >
                      <button
                        onClick={() => {
                          onSelectComponent(null);
                          onSelectWire(w.id);
                        }}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          background: 'transparent',
                          border: 'none',
                          color: '#e2e8f0',
                          fontSize: 11,
                          cursor: 'pointer',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: w.color,
                            border: '1px solid #475569',
                            flexShrink: 0,
                          }}
                        />
                        <span>
                          {w.fromPinId} ↔ {w.toPinId}
                        </span>
                      </button>
                      <button
                        onClick={() => onDeleteWire(w.id)}
                        title="Excluir fio"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#f87171',
                          cursor: 'pointer',
                          fontSize: 11,
                          padding: '0 4px',
                        }}
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {activeTab === 'serial' && (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 180 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8' }}>Serial Monitor</span>
              <button
                onClick={onClearSerial}
                style={{
                  background: 'transparent',
                  border: '1px solid #334155',
                  borderRadius: 4,
                  color: '#94a3b8',
                  fontSize: 11,
                  padding: '2px 7px',
                  cursor: 'pointer',
                }}
              >
                Limpar
              </button>
            </div>
            <div
              style={{
                flex: 1,
                padding: 8,
                borderRadius: 6,
                background: '#020617',
                border: '1px solid #1e293b',
                fontFamily: 'monospace',
                fontSize: 11,
                color: '#4ade80',
                overflowY: 'auto',
                whiteSpace: 'pre-wrap',
              }}
            >
              {telemetry.serialLogs.length === 0
                ? 'Aguardando saída serial...'
                : telemetry.serialLogs.slice(-80).join('\n')}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
