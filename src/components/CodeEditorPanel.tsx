import { useEffect, useState } from 'react';
import type { McuBoardType } from '../sim/mcu/types';

interface CodeEditorPanelProps {
  board?: McuBoardType;
  code: string;
  files?: Record<string, string>;
  onChange: (code: string) => void;
  onFilesChange?: (files: Record<string, string>) => void;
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
  files = {},
  onChange,
  onFilesChange,
  onCompiledBinary,
}: CodeEditorPanelProps) {
  const mainFileName = board === 'rpi_sbc' ? 'main.py' : 'sketch.ino';
  const extraNames = Object.keys(files);
  const [activeFile, setActiveFile] = useState<string>(mainFileName);
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [compiling, setCompiling] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (activeFile !== mainFileName && !(activeFile in files)) {
      setActiveFile(mainFileName);
    }
  }, [activeFile, mainFileName, files]);

  const isMainActive = activeFile === mainFileName;
  const activeContent = isMainActive ? code : (files[activeFile] ?? '');

  const handleEditorChange = (nextText: string) => {
    if (isMainActive) {
      onChange(nextText);
    } else if (onFilesChange) {
      onFilesChange({ ...files, [activeFile]: nextText });
    }
  };

  const handleCreateExtraFile = () => {
    if (!onFilesChange) return;
    const raw = newFileName.trim();
    if (!raw) return;
    const defaultExt = board === 'rpi_sbc' ? '.py' : '.h';
    const fname = raw.includes('.') ? raw : `${raw}${defaultExt}`;
    const valid =
      board === 'rpi_sbc'
        ? /^[a-zA-Z0-9_]+\.py$/.test(fname)
        : /^[a-zA-Z0-9._-]+\.(h|hpp|cpp|c)$/.test(fname);
    if (!valid || fname === mainFileName) {
      setStatus({
        ok: false,
        text:
          board === 'rpi_sbc'
            ? 'Nome inválido. Use ex: helpers.py'
            : 'Nome inválido. Use ex: config.h ou sensors.cpp',
      });
      return;
    }
    const starter =
      board === 'rpi_sbc'
        ? `# Módulo auxiliar ${fname}\ndef helper(x):\n    return x\n`
        : `#pragma once\n// Header auxiliar ${fname}\n`;
    onFilesChange({ ...files, [fname]: files[fname] ?? starter });
    setActiveFile(fname);
    setNewFileName('');
    setAddingFile(false);
    setStatus(null);
  };

  const handleRemoveExtraFile = (fname: string) => {
    if (!onFilesChange) return;
    const copy = { ...files };
    delete copy[fname];
    onFilesChange(copy);
    if (activeFile === fname) setActiveFile(mainFileName);
  };

  const handleCompile = async () => {
    if (board === 'rpi_sbc') {
      onCompiledBinary(code, 'py');
      setStatus({ ok: true, text: 'Script Python (+ módulos) carregado na Raspberry Pi SBC' });
      return;
    }
    setCompiling(true);
    setStatus(null);
    const t0 = performance.now();
    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, board, files: extraNames.length > 0 ? files : undefined }),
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

      {/* Multi-file tab bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
        <button
          onClick={() => setActiveFile(mainFileName)}
          style={{
            padding: '3px 7px',
            borderRadius: 4,
            border: `1px solid ${isMainActive ? '#38bdf8' : '#334155'}`,
            background: isMainActive ? '#1e293b' : '#020617',
            color: isMainActive ? '#f8fafc' : '#94a3b8',
            fontSize: 10.5,
            fontFamily: 'monospace',
            cursor: 'pointer',
          }}
        >
          {mainFileName}
        </button>
        {extraNames.map((fname) => {
          const active = activeFile === fname;
          return (
            <span
              key={fname}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                padding: '2px 5px',
                borderRadius: 4,
                border: `1px solid ${active ? '#38bdf8' : '#334155'}`,
                background: active ? '#1e293b' : '#020617',
              }}
            >
              <button
                onClick={() => setActiveFile(fname)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: active ? '#f8fafc' : '#94a3b8',
                  fontSize: 10.5,
                  fontFamily: 'monospace',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                {fname}
              </button>
              {onFilesChange && (
                <button
                  onClick={() => handleRemoveExtraFile(fname)}
                  title={`Remover ${fname}`}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#f87171',
                    fontSize: 10,
                    cursor: 'pointer',
                    padding: '0 2px',
                  }}
                >
                  ×
                </button>
              )}
            </span>
          );
        })}
        {onFilesChange && !addingFile && (
          <button
            onClick={() => setAddingFile(true)}
            title={board === 'rpi_sbc' ? 'Adicionar módulo .py' : 'Adicionar arquivo .h / .cpp'}
            style={{
              padding: '3px 6px',
              borderRadius: 4,
              border: '1px dashed #475569',
              background: 'transparent',
              color: '#94a3b8',
              fontSize: 10.5,
              cursor: 'pointer',
            }}
          >
            + Arquivo
          </button>
        )}
      </div>

      {addingFile && (
        <div style={{ display: 'flex', gap: 4 }}>
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateExtraFile();
              if (e.key === 'Escape') setAddingFile(false);
            }}
            placeholder={board === 'rpi_sbc' ? 'helpers.py' : 'config.h'}
            style={{
              flex: 1,
              padding: '3px 6px',
              borderRadius: 4,
              background: '#020617',
              border: '1px solid #38bdf8',
              color: '#f8fafc',
              fontSize: 11,
              fontFamily: 'monospace',
            }}
          />
          <button
            onClick={handleCreateExtraFile}
            style={{
              padding: '3px 7px',
              borderRadius: 4,
              border: 'none',
              background: '#0284c7',
              color: '#fff',
              fontSize: 10.5,
              cursor: 'pointer',
            }}
          >
            Criar
          </button>
          <button
            onClick={() => setAddingFile(false)}
            style={{
              padding: '3px 6px',
              borderRadius: 4,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#94a3b8',
              fontSize: 10.5,
              cursor: 'pointer',
            }}
          >
            ×
          </button>
        </div>
      )}

      <textarea
        value={activeContent}
        onChange={(e) => handleEditorChange(e.target.value)}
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
