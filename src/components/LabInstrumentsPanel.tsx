import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPONENT_CATALOG, PlacedComponent, WireConnection } from '../catalog/components';
import { useI18n } from '../i18n';
import { measureCircuitNodes } from '../sim/circuitSolver';
import type { DiagnosticInstrumentKind, SabotageFault } from '../sim/sabotage';
import type { SimTelemetry } from '../sim/simBridge';
import { getThermalParams } from '../sim/thermal';
import { Button, Panel, cn } from '../ui';

interface LabInstrumentsPanelProps {
  components: PlacedComponent[];
  wires: WireConnection[];
  telemetry: SimTelemetry;
  probeCaptureSlot: 'A' | 'B' | null;
  probeA: string;
  probeB: string;
  sabotageFaults?: SabotageFault[];
  speakerPinKey?: string;
  onSpeakerPinChange?: (pinKey: string) => void;
  onInstrumentUsed?: (kind: DiagnosticInstrumentKind) => void;
  onProbeAChange: (node: string) => void;
  onProbeBChange: (node: string) => void;
  onRequestProbeCapture: (slot: 'A' | 'B' | null) => void;
}

const LOGIC_BUFFER_MAX = 60;
const CHANNEL_COLORS = ['#22c55e', '#38bdf8', '#f59e0b', '#ec4899', '#a855f7', '#ef4444', '#14b8a6', '#eab308'];

export function LabInstrumentsPanel({
  components,
  wires,
  telemetry,
  probeCaptureSlot,
  probeA,
  probeB,
  sabotageFaults,
  speakerPinKey = '',
  onSpeakerPinChange,
  onInstrumentUsed,
  onProbeAChange,
  onProbeBChange,
  onRequestProbeCapture,
}: LabInstrumentsPanelProps) {
  const { isEn, tr } = useI18n();
  const mcuPins = useMemo(() => {
    const out: Array<{ key: string; label: string }> = [];
    for (const c of components) {
      if (!COMPONENT_CATALOG[c.type].isMcu) continue;
      for (const p of COMPONENT_CATALOG[c.type].pins) {
        if (p.role === 'power_5v' || p.role === 'power_3v3' || p.role === 'gnd') continue;
        out.push({ key: `${c.id}:${p.id}`, label: `${c.label}:${p.label}` });
      }
    }
    return out;
  }, [components]);

  const activeScopeKeys = useMemo(() => {
    const active: string[] = [];
    for (const [mcuId, pins] of Object.entries(telemetry.mcuOutputs)) {
      for (const [pinId, st] of Object.entries(pins)) {
        if (st.outputActive) active.push(`${mcuId}:${pinId}`);
      }
    }
    return active;
  }, [telemetry.mcuOutputs]);

  const [scopePinKey, setScopePinKey] = useState<string>('');
  const effectiveScopeKey = scopePinKey || activeScopeKeys[0] || mcuPins[0]?.key || '';

  const [scopeMcuId, scopePinId] = effectiveScopeKey.split(':');
  const scopeDrive = scopeMcuId && scopePinId ? telemetry.mcuOutputs[scopeMcuId]?.[scopePinId] : undefined;
  const scopeSamples = telemetry.pwmHistory[effectiveScopeKey] ?? [];

  const wavePoints = useMemo(() => {
    const w = 284;
    const h = 44;
    if (scopeDrive && scopeDrive.freqHz >= 20 && scopeDrive.duty > 0 && scopeDrive.duty < 1) {
      const cycles = 4;
      const pts: string[] = [];
      const period = w / cycles;
      const hiW = period * Math.max(0.05, Math.min(0.95, scopeDrive.duty));
      for (let i = 0; i < cycles; i++) {
        const x0 = i * period;
        pts.push(`${x0},${h - 4}`, `${x0},4`, `${x0 + hiW},4`, `${x0 + hiW},${h - 4}`, `${x0 + period},${h - 4}`);
      }
      return pts.join(' ');
    }
    if (scopeSamples.length === 0) return `0,${h - 4} ${w},${h - 4}`;
    const step = w / Math.max(1, scopeSamples.length - 1);
    const pts: string[] = [];
    scopeSamples.forEach((v, i) => {
      const x = (i * step).toFixed(1);
      const y = (h - 4 - Math.max(0, Math.min(1, v)) * (h - 8)).toFixed(1);
      pts.push(`${x},${y}`);
    });
    return pts.join(' ');
  }, [scopeDrive, scopeSamples]);

  const allNodes = useMemo(() => {
    const nodes: Array<{ key: string; label: string }> = [];
    for (const c of components) {
      if (c.type === 'breadboard') continue;
      for (const p of COMPONENT_CATALOG[c.type].pins) {
        nodes.push({ key: `${c.id}:${p.id}`, label: `${c.label}: ${p.label}` });
      }
    }
    return nodes;
  }, [components]);

  const nodeA = probeA || allNodes[0]?.key || '';
  const nodeB = probeB || allNodes[1]?.key || '';

  const meter = useMemo(() => {
    if (!nodeA || !nodeB) return null;
    return measureCircuitNodes(components, wires, telemetry.mcuOutputs, nodeA, nodeB, sabotageFaults);
  }, [components, wires, telemetry.mcuOutputs, nodeA, nodeB, sabotageFaults]);

  // Report diagnostic instrument usage for Sabotage / Challenge mode (C2)
  useEffect(() => {
    if (probeA && probeB) onInstrumentUsed?.('multimeter');
  }, [probeA, probeB, onInstrumentUsed]);

  useEffect(() => {
    if (scopePinKey) onInstrumentUsed?.('oscilloscope');
  }, [scopePinKey, onInstrumentUsed]);

  // Logic analyzer + voltage over time (zero cost when closed)
  const [analyzerOpen, setAnalyzerOpen] = useState(false);
  const [analyzerPaused, setAnalyzerPaused] = useState(false);
  const [analyzerScale, setAnalyzerScale] = useState<1 | 2 | 5>(1);
  const [selectedChannels, setSelectedChannels] = useState<string[]>([]);
  const [logicBuffer, setLogicBuffer] = useState<Array<{ tMs: number; voltages: Record<string, number> }>>([]);

  const effectiveChannels = useMemo(() => {
    if (selectedChannels.length > 0) return selectedChannels.slice(0, 8);
    return (activeScopeKeys.length > 0 ? activeScopeKeys : mcuPins.map((p) => p.key)).slice(0, 4);
  }, [activeScopeKeys, mcuPins, selectedChannels]);

  useEffect(() => {
    if (analyzerOpen) onInstrumentUsed?.('logic_analyzer');
  }, [analyzerOpen, onInstrumentUsed]);

  useEffect(() => {
    if (!analyzerOpen || analyzerPaused || effectiveChannels.length === 0) return;
    const intervalMs = Math.max(40, Math.round(120 / analyzerScale));
    const timer = window.setInterval(() => {
      const voltages: Record<string, number> = {};
      for (const key of effectiveChannels) {
        const [cid, pid] = key.split(':');
        const drive = telemetry.mcuOutputs[cid]?.[pid];
        if (drive) {
          voltages[key] = drive.voltage;
        } else {
          const m = measureCircuitNodes(components, wires, telemetry.mcuOutputs, key, key, sabotageFaults);
          voltages[key] = m.voltageA ?? 0;
        }
      }
      setLogicBuffer((prev) => [...prev.slice(-(LOGIC_BUFFER_MAX - 1)), { tMs: Date.now(), voltages }]);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [analyzerOpen, analyzerPaused, analyzerScale, components, effectiveChannels, sabotageFaults, telemetry.mcuOutputs, wires]);

  const toggleChannel = (key: string) => {
    setSelectedChannels((prev) => {
      const base = prev.length > 0 ? prev : effectiveChannels;
      if (base.includes(key)) return base.filter((k) => k !== key);
      if (base.length >= 8) return prev;
      return [...base, key];
    });
  };

  const handleExportLogicCsv = () => {
    if (logicBuffer.length === 0) return;
    const t0 = logicBuffer[0].tMs;
    const header = [isEn ? 'time_ms' : 'tempo_ms', ...effectiveChannels];
    const rows = logicBuffer.map((row) => [
      String(row.tMs - t0),
      ...effectiveChannels.map((ch) => (row.voltages[ch] ?? 0).toFixed(2)),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isEn ? 'logic-analyzer.csv' : 'analisador-logico.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Thermal monitor chart (zero cost when closed)
  const [thermalOpen, setThermalOpen] = useState(false);
  const [thermalPaused, setThermalPaused] = useState(false);
  const [thermalHistory, setThermalHistory] = useState<Array<Record<string, number>>>([]);
  const thermalStatesRef = useRef(telemetry.thermalStates);
  thermalStatesRef.current = telemetry.thermalStates;

  const thermalTargets = useMemo(
    () => components.filter((c) => getThermalParams(c.type) !== null).slice(0, 6),
    [components],
  );

  useEffect(() => {
    if (!thermalOpen || thermalPaused || thermalTargets.length === 0) return;
    const sampleNow = () => {
      const snap: Record<string, number> = {};
      const stMap = thermalStatesRef.current;
      for (const c of thermalTargets) {
        snap[c.id] = stMap?.[c.id]?.tempC ?? telemetry.ambientTempC ?? 25;
      }
      setThermalHistory((prev) => [...prev.slice(-(LOGIC_BUFFER_MAX - 1)), snap]);
    };
    sampleNow();
    const timer = window.setInterval(sampleNow, 200);
    return () => window.clearInterval(timer);
  }, [thermalOpen, thermalPaused, thermalTargets, telemetry.ambientTempC]);

  const thermalMaxScale = useMemo(() => {
    let peak = 100;
    for (const sample of thermalHistory) {
      for (const v of Object.values(sample)) {
        if (v > peak) peak = v;
      }
    }
    return Math.ceil(peak / 25) * 25;
  }, [thermalHistory]);

  return (
    <Panel className="p-2.5 text-[11.5px]">
      <details open>
        <summary className="cursor-pointer font-semibold text-accent mb-2">
          {tr('Instrumentos de Lab (Osciloscópio & Multímetro)', 'Lab Instruments (Oscilloscope & Multimeter)')}
        </summary>

        <div className="flex flex-col gap-2.5">
          {/* Mini Oscilloscope / PWM Analyzer */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-center gap-1.5">
              <span className="text-text-muted font-semibold">{tr('Osciloscópio PWM', 'PWM Oscilloscope')}</span>
              <select
                aria-label={tr('Pino do osciloscópio', 'Oscilloscope pin')}
                value={effectiveScopeKey}
                onChange={(e) => setScopePinKey(e.target.value)}
                className="px-1.5 py-0.5 rounded bg-surface-elevated text-text-primary border border-border-strong text-[11px] max-w-[165px]"
              >
                {mcuPins.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <svg
              width="100%"
              height="48"
              viewBox="0 0 284 48"
              role="img"
              aria-label={tr('Forma de onda PWM', 'PWM waveform')}
              className="bg-surface-deep rounded border border-border-subtle"
            >
              <line x1="0" y1="24" x2="284" y2="24" stroke="#1e293b" strokeDasharray="3 3" />
              <polyline fill="none" stroke="#22c55e" strokeWidth="1.8" points={wavePoints} />
            </svg>
            <div className="flex justify-between text-text-secondary font-mono text-[10.5px]">
              <span>Freq: {Math.round(scopeDrive?.freqHz ?? 0)} Hz</span>
              <span>Duty: {Math.round((scopeDrive?.duty ?? 0) * 100)}%</span>
              <span>{tr('Pulso:', 'Pulse:')} {Math.round(scopeDrive?.pulseWidthUs ?? 0)} µs</span>
              <span>{(scopeDrive?.voltage ?? 0).toFixed(1)}V</span>
            </div>
            {onSpeakerPinChange && mcuPins.length > 0 && (
              <div className="flex items-center justify-between gap-1.5 pt-1 text-[10.5px] text-text-muted">
                <span>🔊 {tr('Alto-falante PWM/DAC:', 'PWM/DAC Speaker:')}</span>
                <select
                  aria-label={tr('Pino do alto-falante PWM/DAC', 'PWM/DAC speaker pin')}
                  value={speakerPinKey}
                  onChange={(e) => onSpeakerPinChange(e.target.value)}
                  className="max-w-[145px] px-1 py-0.5 rounded bg-surface-elevated text-text-primary border border-border-strong text-[10.5px]"
                >
                  <option value="">{tr('Desligado', 'Off')}</option>
                  {mcuPins.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Virtual Multimeter */}
          <div className="border-t border-border-subtle pt-2 flex flex-col gap-1">
            <span className="text-text-muted font-semibold">{tr('Multímetro Virtual', 'Virtual Multimeter')}</span>
            <div className="flex gap-1 items-center">
              <span className="text-danger font-bold w-3.5">+</span>
              <select
                aria-label={tr('Ponta de prova positiva', 'Positive probe')}
                value={nodeA}
                onChange={(e) => onProbeAChange(e.target.value)}
                className="flex-1 min-w-0 px-1 py-0.5 rounded bg-surface-elevated text-text-primary border border-border-strong text-[11px]"
              >
                {allNodes.map((n) => (
                  <option key={n.key} value={n.key}>
                    {n.label}
                  </option>
                ))}
              </select>
              <Button
                size="xs"
                variant={probeCaptureSlot === 'A' ? 'danger' : 'default'}
                aria-label={tr('Capturar ponta positiva na cena 3D', 'Pick positive probe in 3D scene')}
                aria-pressed={probeCaptureSlot === 'A'}
                onClick={() => onRequestProbeCapture(probeCaptureSlot === 'A' ? null : 'A')}
                className="text-[10px]"
              >
                3D
              </Button>
            </div>
            <div className="flex gap-1 items-center">
              <span className="text-text-muted font-bold w-3.5">-</span>
              <select
                aria-label={tr('Ponta de prova negativa', 'Negative probe')}
                value={nodeB}
                onChange={(e) => onProbeBChange(e.target.value)}
                className="flex-1 min-w-0 px-1 py-0.5 rounded bg-surface-elevated text-text-primary border border-border-strong text-[11px]"
              >
                {allNodes.map((n) => (
                  <option key={n.key} value={n.key}>
                    {n.label}
                  </option>
                ))}
              </select>
              <Button
                size="xs"
                variant={probeCaptureSlot === 'B' ? 'primary' : 'default'}
                aria-label={tr('Capturar ponta negativa na cena 3D', 'Pick negative probe in 3D scene')}
                aria-pressed={probeCaptureSlot === 'B'}
                onClick={() => onRequestProbeCapture(probeCaptureSlot === 'B' ? null : 'B')}
                className="text-[10px]"
              >
                3D
              </Button>
            </div>
            {meter && (
              <div className="flex justify-between px-2 py-1 rounded bg-surface-deep border border-border-subtle font-mono text-[11px]">
                <strong className="text-amber-400">
                  {meter.voltageDiff !== null ? `${meter.voltageDiff.toFixed(2)} V` : '--- V'}
                </strong>
                <span className={cn(meter.continuity ? 'text-green-400' : 'text-text-muted')}>
                  {meter.continuity ? tr('BIP (Curto)', 'BEEP (Short)') : tr('Aberto', 'Open')}
                </span>
                <span className="text-accent">
                  {meter.resistanceOhm !== null ? `${meter.resistanceOhm} Ω` : '∞ Ω'}
                </span>
              </div>
            )}
          </div>

          {/* 8-Channel Logic Analyzer */}
          <details
            className="border-t border-border-subtle pt-2"
            onToggle={(e) => setAnalyzerOpen(e.currentTarget.open)}
          >
            <summary className="cursor-pointer font-semibold text-text-muted">
              {tr(`Analisador Lógico (${effectiveChannels.length}/8 canais)`, `Logic Analyzer (${effectiveChannels.length}/8 channels)`)}
            </summary>
            <div className="mt-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1 flex-wrap">
                <div className="flex gap-1">
                  {([1, 2, 5] as const).map((s) => (
                    <Button
                      key={s}
                      size="xs"
                      variant={analyzerScale === s ? 'primary' : 'default'}
                      onClick={() => setAnalyzerScale(s)}
                      className="text-[10px]"
                    >
                      {s}x
                    </Button>
                  ))}
                </div>
                <div className="flex gap-1">
                  <Button
                    size="xs"
                    variant={analyzerPaused ? 'warning' : 'default'}
                    onClick={() => setAnalyzerPaused((p) => !p)}
                    className="text-[10px]"
                  >
                    {analyzerPaused ? tr('Retomar', 'Resume') : tr('Pausar', 'Pause')}
                  </Button>
                  <Button
                    size="xs"
                    onClick={handleExportLogicCsv}
                    disabled={logicBuffer.length === 0}
                    className="text-[10px]"
                  >
                    {tr('Exportar CSV', 'Export CSV')}
                  </Button>
                </div>
              </div>

              {mcuPins.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {mcuPins.slice(0, 12).map((p) => {
                    const active = effectiveChannels.includes(p.key);
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => toggleChannel(p.key)}
                        className={cn(
                          'px-1.5 py-0.5 rounded text-[10px] border cursor-pointer',
                          active
                            ? 'bg-sky-900 border-accent text-text-primary'
                            : 'bg-surface-deep border-border-subtle text-text-muted',
                        )}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <svg
                width="100%"
                height={Math.max(40, effectiveChannels.length * 18)}
                viewBox={`0 0 284 ${Math.max(40, effectiveChannels.length * 18)}`}
                role="img"
                aria-label={tr('Analisador lógico multicanal', 'Multi-channel logic analyzer')}
                className="bg-surface-deep rounded border border-border-subtle"
              >
                {effectiveChannels.map((ch, rowIdx) => {
                  const yBase = rowIdx * 18 + 15;
                  const step = 284 / Math.max(1, LOGIC_BUFFER_MAX - 1);
                  const pts =
                    logicBuffer.length > 0
                      ? logicBuffer
                          .map((sample, i) => {
                            const v = Math.max(0, Math.min(5, sample.voltages[ch] ?? 0));
                            const y = yBase - (v / 5) * 11;
                            return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ')
                      : `0,${yBase} 284,${yBase}`;
                  return (
                    <polyline
                      key={ch}
                      fill="none"
                      stroke={CHANNEL_COLORS[rowIdx % CHANNEL_COLORS.length]}
                      strokeWidth="1.4"
                      points={pts}
                    />
                  );
                })}
              </svg>
            </div>
          </details>

          {/* Thermal Monitor Chart (°C) */}
          <details
            className="border-t border-border-subtle pt-2"
            onToggle={(e) => setThermalOpen(e.currentTarget.open)}
          >
            <summary className="cursor-pointer font-semibold text-text-muted">
              {tr('Monitor Térmico (°C)', 'Thermal Monitor (°C)')}
            </summary>
            <div className="mt-2 flex flex-col gap-1.5">
              {thermalTargets.length === 0 ? (
                <div className="text-[11px] text-text-muted">
                  {tr('Nenhum componente dissipador na bancada.', 'No heat-dissipating components on the workbench.')}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] text-text-muted">
                      {tr('Escala:', 'Scale:')} 0–{thermalMaxScale} °C · T_amb {(telemetry.ambientTempC ?? 25).toFixed(0)} °C
                    </span>
                    <div className="flex gap-1">
                      <Button
                        size="xs"
                        variant={thermalPaused ? 'warning' : 'default'}
                        onClick={() => setThermalPaused((p) => !p)}
                        className="text-[10px]"
                      >
                        {thermalPaused ? tr('Retomar', 'Resume') : tr('Pausar', 'Pause')}
                      </Button>
                      <Button
                        size="xs"
                        onClick={() => setThermalHistory([])}
                        disabled={thermalHistory.length === 0}
                        className="text-[10px]"
                      >
                        {tr('Limpar', 'Clear')}
                      </Button>
                    </div>
                  </div>

                  <svg
                    width="100%"
                    height="68"
                    viewBox="0 0 284 68"
                    role="img"
                    aria-label={tr('Gráfico de temperatura dos componentes', 'Component temperature chart')}
                    className="bg-surface-deep rounded border border-border-subtle"
                  >
                    {thermalTargets.map((comp, idx) => {
                      const step = 284 / Math.max(1, LOGIC_BUFFER_MAX - 1);
                      const pts =
                        thermalHistory.length > 0
                          ? thermalHistory
                              .map((sample, i) => {
                                const t = Math.max(0, Math.min(thermalMaxScale, sample[comp.id] ?? 25));
                                const y = 64 - (t / thermalMaxScale) * 58;
                                return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
                              })
                              .join(' ')
                          : `0,54 284,54`;
                      return (
                        <polyline
                          key={comp.id}
                          fill="none"
                          stroke={CHANNEL_COLORS[idx % CHANNEL_COLORS.length]}
                          strokeWidth="1.6"
                          points={pts}
                        />
                      );
                    })}
                  </svg>

                  <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] font-mono">
                    {thermalTargets.map((comp, idx) => {
                      const st = telemetry.thermalStates?.[comp.id];
                      const temp = st?.tempC ?? telemetry.ambientTempC ?? 25;
                      return (
                        <span key={comp.id} className="inline-flex items-center gap-1 text-text-secondary">
                          <span
                            className="w-2 h-2 rounded-full inline-block"
                            style={{ backgroundColor: CHANNEL_COLORS[idx % CHANNEL_COLORS.length] }}
                          />
                          {comp.label}: {temp.toFixed(1)}°C
                        </span>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </details>
        </div>
      </details>
    </Panel>
  );
}
