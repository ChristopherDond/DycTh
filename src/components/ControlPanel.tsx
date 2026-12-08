import { type ChangeEvent, lazy, Suspense, useMemo } from 'react';
import { COMPONENT_CATALOG, PlacedComponent, WireConnection } from '../catalog/components';
import { ESP32_PRESETS } from '../sim/mcu/esp32Presets';
import { RP2040_PRESETS } from '../sim/mcu/rp2040Presets';
import { FIRMWARE_PRESETS } from '../sim/presets';
import type { SimTelemetry } from '../sim/simBridge';
import { CodeEditorPanel } from './CodeEditorPanel';

const LabInstrumentsPanel = lazy(() =>
  import('./LabInstrumentsPanel').then((m) => ({ default: m.LabInstrumentsPanel })),
);
const IotTelemetryPanel = lazy(() =>
  import('./IotTelemetryPanel').then((m) => ({ default: m.IotTelemetryPanel })),
);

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
  onUpdateComponent: (id: string, patch: Partial<PlacedComponent>) => void;
  onDeleteComponent: (id: string) => void;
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
  onUpdateComponent,
  onDeleteComponent,
  onDeleteWire,
}: ControlPanelProps) {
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

  const handleBinaryUpload = async (e: ChangeEvent<HTMLInputElement>, mcu: PlacedComponent) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'hex') {
      const hex = await file.text();
      onUpdateComponent(mcu.id, {
        props: { ...mcu.props, hexOrBin: hex, binaryFormat: 'hex', firmwarePresetId: undefined },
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

        {mcu.type === 'arduino_uno' && (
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
              board="arduino_uno"
              code={mcu.props?.code ?? ''}
              onChange={(code) =>
                onUpdateComponent(mcu.id, { props: { ...mcu.props, code } })
              }
              onCompiledBinary={(binary, format) =>
                onUpdateComponent(mcu.id, {
                  props: { ...mcu.props, hexOrBin: binary, binaryFormat: format, firmwarePresetId: undefined },
                })
              }
            />
          </>
        )}

        {mcu.type === 'rpi_pico' && (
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
              board="rpi_pico"
              code={mcu.props?.code ?? ''}
              onChange={(code) =>
                onUpdateComponent(mcu.id, { props: { ...mcu.props, code } })
              }
              onCompiledBinary={(binary, format) =>
                onUpdateComponent(mcu.id, {
                  props: { ...mcu.props, hexOrBin: binary, binaryFormat: format, firmwarePresetId: undefined },
                })
              }
            />
          </>
        )}

        {mcu.type === 'esp32_devkit' && (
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
              board="esp32_devkit"
              code={mcu.props?.code ?? ''}
              onChange={(code) =>
                onUpdateComponent(mcu.id, { props: { ...mcu.props, code } })
              }
              onCompiledBinary={(binary, format) =>
                onUpdateComponent(mcu.id, {
                  props: { ...mcu.props, hexOrBin: binary, binaryFormat: format, firmwarePresetId: undefined },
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
          {mcu.type === 'arduino_uno'
            ? 'Carregar .hex'
            : mcu.type === 'rpi_pico'
              ? 'Carregar .uf2 / .bin / .hex'
              : 'Carregar .wasm (@hdevlop/esp32-wasm)'}
          <input
            type="file"
            accept={mcu.type === 'arduino_uno' ? '.hex' : mcu.type === 'rpi_pico' ? '.uf2,.bin,.hex' : '.wasm'}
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

  return (
    <aside
      style={{
        width: 340,
        height: '100%',
        background: '#0f172a',
        borderLeft: '1px solid #1e293b',
        padding: 14,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        overflowY: 'auto',
      }}
    >
      {/* Run Controls */}
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          onClick={onToggleRun}
          style={{
            flex: 1,
            padding: '8px 12px',
            borderRadius: 6,
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            background: telemetry.running ? '#dc2626' : '#16a34a',
            color: '#fff',
          }}
        >
          {telemetry.running ? 'Pause' : 'Play'}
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

      {/* Time scale */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
        <span style={{ color: '#94a3b8' }}>Velocidade:</span>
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

      {/* Selected Wire Inspector */}
      {selectedWire && (
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            background: '#111827',
            border: '1px solid #38bdf8',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 12,
          }}
        >
          <span>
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
      )}

      {/* Selected Component Inspector */}
      {selectedComp && (
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            background: '#111827',
            border: '1px solid #38bdf8',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: '#f8fafc' }}>{selectedComp.label}</strong>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                onClick={() =>
                  onUpdateComponent(selectedComp.id, {
                    rotationY: selectedComp.rotationY + Math.PI / 2,
                  })
                }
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
                onClick={() => onDeleteComponent(selectedComp.id)}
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
                  onUpdateComponent(selectedComp.id, {
                    props: { ...selectedComp.props, potValue: Number(e.target.value) },
                  })
                }
              />
            </div>
          )}

          {selectedComp.type === 'button' && (
            <button
              onMouseDown={() =>
                onUpdateComponent(selectedComp.id, {
                  props: { ...selectedComp.props, pressed: true },
                })
              }
              onMouseUp={() =>
                onUpdateComponent(selectedComp.id, {
                  props: { ...selectedComp.props, pressed: false },
                })
              }
              onMouseLeave={() => {
                if (selectedComp.props?.pressed) {
                  onUpdateComponent(selectedComp.id, {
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
                  onUpdateComponent(selectedComp.id, {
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
                  onUpdateComponent(selectedComp.id, {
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
                  onUpdateComponent(selectedComp.id, {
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
                  onUpdateComponent(selectedComp.id, {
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
              <strong style={{ color: telemetry.i2cBindings.some((b) => b.deviceId === selectedComp.id && b.powered) ? '#4ade80' : '#94a3b8' }}>
                {telemetry.i2cBindings.some((b) => b.deviceId === selectedComp.id && b.powered) ? 'Ativo' : 'Aguardando I2C/VCC'}
              </strong>
            </div>
          )}

          {selectedComp.type === 'neopixel' && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#94a3b8' }}>Anel WS2812:</span>
              <strong style={{ color: '#c084fc' }}>8 LEDs Endereçáveis</strong>
            </div>
          )}
        </div>
      )}

      {/* MCU Firmware Section */}
      {activeMcu && renderMcuSection(activeMcu)}

      {/* Lab Instruments & IoT Telemetry */}
      <Suspense fallback={null}>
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
        {components.some((c) => c.type === 'esp32_devkit') && (
          <IotTelemetryPanel
            iotLogs={telemetry.iotLogs}
            wsUrl={telemetry.mqttWsUrl}
            wsConnected={telemetry.mqttWsConnected}
            onConnectWs={onConnectMqttWs}
            onPublishMqtt={onPublishMqtt}
          />
        )}
      </Suspense>

      {/* Serial Monitor */}
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 110 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 12, color: '#94a3b8' }}>Serial Monitor</span>
          <button
            onClick={onClearSerial}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748b',
              fontSize: 11,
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
            : telemetry.serialLogs.slice(-30).join('\n')}
        </div>
      </div>
    </aside>
  );
}
