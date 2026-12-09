import { useState } from 'react';
import type { McuBoardType } from '../sim/mcu/types';

interface CodeEditorPanelProps {
  board?: McuBoardType;
  code: string;
  onChange: (code: string) => void;
  onCompiledBinary: (binary: string, format: 'hex' | 'uf2' | 'bin' | 'wasm' | 'py') => void;
}

const BOARD_LABELS: Record<McuBoardType, string> = {
  arduino_uno: 'Código Arduino Uno (.ino → .hex)',
  arduino_nano: 'Código Arduino Nano (.ino → .hex)',
  arduino_mega: 'Código Arduino Mega 2560 (.ino → .hex)',
  rpi_pico: 'Código Raspberry Pi Pico (.ino → .uf2)',
  rpi_pico_w: 'Código Raspberry Pi Pico W (.ino → .uf2)',
  esp32_devkit: 'Código ESP32 (.ino → .wasm)',
  esp32_s3: 'Código ESP32-S3 (.ino → .wasm)',
  rpi_sbc: 'Script Python Raspberry Pi (offline)',
};

export function CodeEditorPanel({
  board = 'arduino_uno',
  code,
  onChange,
  onCompiledBinary,
}: CodeEditorPanelProps) {
  const [compiling, setCompiling] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const handleCompile = async () => {
    if (board === 'rpi_sbc') {
      onCompiledBinary(code, 'py');
      setStatus({ ok: true, text: 'Script Python carregado na Raspberry Pi SBC' });
      return;
    }
    setCompiling(true);
    setStatus(null);
    const t0 = performance.now();
    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, board }),
      });
      const data = (await res.json()) as {
        binary?: string;
        hex?: string;
        format?: 'hex' | 'uf2' | 'bin' | 'wasm';
        cached?: boolean;
        error?: string;
      };
      const payload = data.binary ?? data.hex;
      const fmt = data.format ?? 'hex';
      if (!res.ok || !payload) {
        setStatus({ ok: false, text: data.error ?? `Erro HTTP ${res.status}` });
        return;
      }
      const ms = Math.round(performance.now() - t0);
      onCompiledBinary(payload, fmt);
      setStatus({
        ok: true,
        text: data.cached
          ? `Carregado do cache SHA-256 em ${ms} ms`
          : `Compilado (${fmt.toUpperCase()}) em ${ms} ms`,
      });
    } catch (err) {
      setStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Falha ao conectar em /api/compile',
      });
    } finally {
      setCompiling(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 11, color: '#94a3b8' }}>{BOARD_LABELS[board]}</span>
        <button
          onClick={handleCompile}
          disabled={compiling}
          style={{
            padding: '4px 10px',
            borderRadius: 4,
            border: 'none',
            background: compiling ? '#334155' : '#0284c7',
            color: '#f8fafc',
            fontSize: 11,
            fontWeight: 600,
            cursor: compiling ? 'wait' : 'pointer',
          }}
        >
          {compiling ? 'Compilando...' : board === 'rpi_sbc' ? 'Aplicar Python' : 'Compilar & Carregar'}
        </button>
      </div>
      <textarea
        value={code}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        rows={8}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          padding: 8,
          borderRadius: 6,
          background: '#020617',
          border: '1px solid #1e293b',
          color: '#e2e8f0',
          fontFamily: 'monospace',
          fontSize: 11,
          lineHeight: 1.4,
          resize: 'vertical',
        }}
      />
      {status && (
        <div
          style={{
            padding: '5px 8px',
            borderRadius: 4,
            fontSize: 11,
            background: status.ok ? '#052e16' : '#450a0a',
            border: `1px solid ${status.ok ? '#16a34a' : '#ef4444'}`,
            color: status.ok ? '#86efac' : '#fecaca',
            whiteSpace: 'pre-wrap',
          }}
        >
          {status.text}
        </div>
      )}
    </div>
  );
}
