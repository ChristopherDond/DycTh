import { useMemo, useState } from 'react';
import { COMPONENT_CATALOG, PlacedComponent, WireConnection } from '../catalog/components';
import { measureCircuitNodes } from '../sim/circuitSolver';
import type { SimTelemetry } from '../sim/simBridge';
import { Button, Panel, cn } from '../ui';

interface LabInstrumentsPanelProps {
  components: PlacedComponent[];
  wires: WireConnection[];
  telemetry: SimTelemetry;
  probeCaptureSlot: 'A' | 'B' | null;
  probeA: string;
  probeB: string;
  onProbeAChange: (node: string) => void;
  onProbeBChange: (node: string) => void;
  onRequestProbeCapture: (slot: 'A' | 'B' | null) => void;
}

export function LabInstrumentsPanel({
  components,
  wires,
  telemetry,
  probeCaptureSlot,
  probeA,
  probeB,
  onProbeAChange,
  onProbeBChange,
  onRequestProbeCapture,
}: LabInstrumentsPanelProps) {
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
      // Draw crisp periodic PWM square wave when high-frequency PWM is active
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
    return measureCircuitNodes(components, wires, telemetry.mcuOutputs, nodeA, nodeB);
  }, [components, wires, telemetry.mcuOutputs, nodeA, nodeB]);

  return (
    <Panel className="p-2.5 text-[11.5px]">
      <details open>
        <summary className="cursor-pointer font-semibold text-accent mb-2">
          Instrumentos de Lab (Osciloscópio & Multímetro)
        </summary>

        <div className="flex flex-col gap-2.5">
          {/* Mini Oscilloscope / PWM Analyzer */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-center gap-1.5">
              <span className="text-text-muted font-semibold">Osciloscópio PWM</span>
              <select
                aria-label="Pino do osciloscópio"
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
              aria-label="Forma de onda PWM"
              className="bg-surface-deep rounded border border-border-subtle"
            >
              <line x1="0" y1="24" x2="284" y2="24" stroke="#1e293b" strokeDasharray="3 3" />
              <polyline fill="none" stroke="#22c55e" strokeWidth="1.8" points={wavePoints} />
            </svg>
            <div className="flex justify-between text-text-secondary font-mono text-[10.5px]">
              <span>Freq: {Math.round(scopeDrive?.freqHz ?? 0)} Hz</span>
              <span>Duty: {Math.round((scopeDrive?.duty ?? 0) * 100)}%</span>
              <span>Pulso: {Math.round(scopeDrive?.pulseWidthUs ?? 0)} µs</span>
              <span>{(scopeDrive?.voltage ?? 0).toFixed(1)}V</span>
            </div>
          </div>

          {/* Virtual Multimeter */}
          <div className="border-t border-border-subtle pt-2 flex flex-col gap-1">
            <span className="text-text-muted font-semibold">Multímetro Virtual</span>
            <div className="flex gap-1 items-center">
              <span className="text-danger font-bold w-3.5">+</span>
              <select
                aria-label="Ponta de prova positiva"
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
                aria-label="Capturar ponta positiva na cena 3D"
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
                aria-label="Ponta de prova negativa"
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
                aria-label="Capturar ponta negativa na cena 3D"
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
                  {meter.continuity ? 'BIP (Curto)' : 'Aberto'}
                </span>
                <span className="text-accent">
                  {meter.resistanceOhm !== null ? `${meter.resistanceOhm} Ω` : '∞ Ω'}
                </span>
              </div>
            )}
          </div>
        </div>
      </details>
    </Panel>
  );
}
