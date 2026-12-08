import { useMemo, useState } from 'react';
import { COMPONENT_CATALOG, PlacedComponent, WireConnection } from '../catalog/components';
import { measureCircuitNodes } from '../sim/circuitSolver';
import type { SimTelemetry } from '../sim/simBridge';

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
    <details
      open
      style={{
        padding: 10,
        borderRadius: 8,
        background: '#111827',
        border: '1px solid #1e293b',
        fontSize: 11.5,
      }}
    >
      <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#38bdf8', marginBottom: 8 }}>
        Instrumentos de Lab (Osciloscópio & Multímetro)
      </summary>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Mini Oscilloscope / PWM Analyzer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <span style={{ color: '#94a3b8', fontWeight: 600 }}>Osciloscópio PWM</span>
            <select
              value={effectiveScopeKey}
              onChange={(e) => setScopePinKey(e.target.value)}
              style={{
                padding: '2px 6px',
                borderRadius: 4,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                fontSize: 11,
                maxWidth: 165,
              }}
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
            style={{ background: '#020617', borderRadius: 4, border: '1px solid #1e293b' }}
          >
            <line x1="0" y1="24" x2="284" y2="24" stroke="#1e293b" strokeDasharray="3 3" />
            <polyline fill="none" stroke="#22c55e" strokeWidth="1.8" points={wavePoints} />
          </svg>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1', fontFamily: 'monospace', fontSize: 10.5 }}>
            <span>Freq: {Math.round(scopeDrive?.freqHz ?? 0)} Hz</span>
            <span>Duty: {Math.round((scopeDrive?.duty ?? 0) * 100)}%</span>
            <span>Pulso: {Math.round(scopeDrive?.pulseWidthUs ?? 0)} µs</span>
            <span>{(scopeDrive?.voltage ?? 0).toFixed(1)}V</span>
          </div>
        </div>

        {/* Virtual Multimeter */}
        <div style={{ borderTop: '1px solid #1e293b', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ color: '#94a3b8', fontWeight: 600 }}>Multímetro Virtual</span>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span style={{ color: '#ef4444', fontWeight: 700, width: 14 }}>+</span>
            <select
              value={nodeA}
              onChange={(e) => onProbeAChange(e.target.value)}
              style={{
                flex: 1,
                padding: '3px 5px',
                borderRadius: 4,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                fontSize: 11,
              }}
            >
              {allNodes.map((n) => (
                <option key={n.key} value={n.key}>
                  {n.label}
                </option>
              ))}
            </select>
            <button
              onClick={() => onRequestProbeCapture(probeCaptureSlot === 'A' ? null : 'A')}
              style={{
                padding: '3px 6px',
                borderRadius: 4,
                border: '1px solid #334155',
                background: probeCaptureSlot === 'A' ? '#dc2626' : '#1e293b',
                color: '#f8fafc',
                fontSize: 10,
                cursor: 'pointer',
              }}
            >
              3D
            </button>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span style={{ color: '#64748b', fontWeight: 700, width: 14 }}>-</span>
            <select
              value={nodeB}
              onChange={(e) => onProbeBChange(e.target.value)}
              style={{
                flex: 1,
                padding: '3px 5px',
                borderRadius: 4,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                fontSize: 11,
              }}
            >
              {allNodes.map((n) => (
                <option key={n.key} value={n.key}>
                  {n.label}
                </option>
              ))}
            </select>
            <button
              onClick={() => onRequestProbeCapture(probeCaptureSlot === 'B' ? null : 'B')}
              style={{
                padding: '3px 6px',
                borderRadius: 4,
                border: '1px solid #334155',
                background: probeCaptureSlot === 'B' ? '#0284c7' : '#1e293b',
                color: '#f8fafc',
                fontSize: 10,
                cursor: 'pointer',
              }}
            >
              3D
            </button>
          </div>
          {meter && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '5px 8px',
                borderRadius: 4,
                background: '#020617',
                border: '1px solid #1e293b',
                fontFamily: 'monospace',
                fontSize: 11,
              }}
            >
              <strong style={{ color: '#fbbf24' }}>
                {meter.voltageDiff !== null ? `${meter.voltageDiff.toFixed(2)} V` : '--- V'}
              </strong>
              <span style={{ color: meter.continuity ? '#4ade80' : '#64748b' }}>
                {meter.continuity ? 'BIP (Curto)' : 'Aberto'}
              </span>
              <span style={{ color: '#38bdf8' }}>
                {meter.resistanceOhm !== null ? `${meter.resistanceOhm} Ω` : '∞ Ω'}
              </span>
            </div>
          )}
        </div>
      </div>
    </details>
  );
}
