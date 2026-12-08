import { useState } from 'react';

interface CodeEditorPanelProps {
  code: string;
  onChange: (code: string) => void;
  onCompiledHex: (hex: string) => void;
}

export function CodeEditorPanel({ code, onChange, onCompiledHex }: CodeEditorPanelProps) {
  const [compiling, setCompiling] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const handleCompile = async () => {
    setCompiling(true);
    setStatus(null);
    const t0 = performance.now();
    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as { hex?: string; error?: string };
      if (!res.ok || !data.hex) {
        setStatus({ ok: false, text: data.error ?? `Erro HTTP ${res.status}` });
        return;
      }
      const ms = Math.round(performance.now() - t0);
      onCompiledHex(data.hex);
      setStatus({ ok: true, text: `Compilado e carregado em ${ms} ms` });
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: '#94a3b8' }}>Código Arduino (.ino)</span>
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
          {compiling ? 'Compilando...' : 'Compilar & Carregar'}
        </button>
      </div>
      <textarea
        value={code}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        rows={9}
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
