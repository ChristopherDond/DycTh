import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { compileSketchRemote, fetchCapabilities, type CompileCapabilities } from '../sim/compileClient';
import { computeSourceHash, sha256Hex } from '../sim/hash';
import type { McuBoardType } from '../sim/mcu/types';
import type { BinarySource } from '../sim/presets';
import { Button, IconButton, cn } from '../ui';

interface CodeEditorPanelProps {
  board?: McuBoardType;
  code: string;
  files?: Record<string, string>;
  isDirty?: boolean;
  binarySource?: BinarySource;
  autoCompileOnRun?: boolean;
  onAutoCompileOnRunChange?: (enabled: boolean) => void;
  compileNowRef?: MutableRefObject<(() => Promise<boolean>) | null>;
  onChange: (code: string) => void;
  onFilesChange?: (files: Record<string, string>) => void;
  onCompiledBinary: (
    binary: string,
    format: 'hex' | 'uf2' | 'bin' | 'wasm' | 'py',
    sourceHash?: string,
    binaryHash?: string,
  ) => void;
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
  isDirty = false,
  binarySource,
  autoCompileOnRun = false,
  onAutoCompileOnRunChange,
  compileNowRef,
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
  const [capabilities, setCapabilities] = useState<CompileCapabilities | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchCapabilities(controller.signal).then((caps) => {
      if (!controller.signal.aborted && caps) setCapabilities(caps);
    });
    return () => controller.abort();
  }, []);

  const isEsp32 = board === 'esp32_devkit' || board === 'esp32_s3';
  const boardCap = board !== 'rpi_sbc' ? capabilities?.boards[board] : undefined;
  const compileUnavailable = board !== 'rpi_sbc' && (boardCap ? !boardCap.available : false);
  const allowExtraFiles = !isEsp32 && (boardCap?.supportsExtraFiles ?? true);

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

  const handleCancelCompile = () => {
    abortRef.current?.abort();
  };

  const handleCompile = useCallback(async (): Promise<boolean> => {
    if (board === 'rpi_sbc') {
      const [srcHash, binHash] = await Promise.all([computeSourceHash(code, files), sha256Hex(code)]);
      onCompiledBinary(code, 'py', srcHash, binHash);
      setStatus({ ok: true, text: 'Script Python (+ módulos) carregado na Raspberry Pi SBC' });
      return true;
    }
    if (compileUnavailable) {
      setStatus({ ok: false, text: boardCap?.reason ?? 'Compilação indisponível para esta placa neste servidor.' });
      return false;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setCompiling(true);
    setStatus(null);
    const t0 = performance.now();
    try {
      const result = await compileSketchRemote(
        { board, code, files: Object.keys(files).length > 0 ? files : undefined },
        controller.signal,
      );
      if (!result.ok) {
        setStatus({ ok: false, text: result.message });
        return false;
      }
      const [srcHash, binHash] = await Promise.all([computeSourceHash(code, files), sha256Hex(result.binary)]);
      const ms = Math.round(performance.now() - t0);
      onCompiledBinary(result.binary, result.format, srcHash, binHash);
      setStatus({
        ok: true,
        text: result.cached
          ? `Carregado do cache SHA-256 em ${ms} ms`
          : `Compilado (${result.format.toUpperCase()}) em ${ms} ms`,
      });
      return true;
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setCompiling(false);
    }
  }, [board, boardCap?.reason, code, compileUnavailable, files, onCompiledBinary]);

  useEffect(() => {
    if (compileNowRef) compileNowRef.current = handleCompile;
    return () => {
      if (compileNowRef) compileNowRef.current = null;
    };
  }, [compileNowRef, handleCompile]);

  useEffect(() => () => abortRef.current?.abort(), []);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between items-center gap-1.5">
        <span className="text-[11px] text-text-muted">{BOARD_LABELS[board]}</span>
        <div className="flex gap-1">
          {compiling && (
            <Button
              size="xs"
              onClick={handleCancelCompile}
              className="border-danger bg-red-950 text-red-200 text-[11px]"
            >
              Cancelar
            </Button>
          )}
          <Button
            size="xs"
            variant={compiling || compileUnavailable ? 'default' : isDirty ? 'warning' : 'primary'}
            onClick={handleCompile}
            disabled={compiling || compileUnavailable}
            title={compileUnavailable ? boardCap?.reason : undefined}
            className={cn(
              'text-[11px] font-semibold',
              compiling && 'cursor-wait',
              (compiling || compileUnavailable) && 'bg-border-strong text-text-muted border-transparent',
            )}
          >
            {compiling ? 'Compilando...' : board === 'rpi_sbc' ? 'Aplicar Python' : 'Compilar & Carregar'}
          </Button>
        </div>
      </div>

      {compileUnavailable && (
        <div
          role="status"
          className="px-2 py-1 rounded text-[11px] bg-surface-elevated border border-slate-600 text-text-secondary"
        >
          {boardCap?.reason ?? 'Compilação indisponível neste servidor; use um preset.'}
        </div>
      )}

      {binarySource === 'handwritten' && !isDirty && (
        <div className="px-2 py-1 rounded text-[11px] bg-blue-950 border border-blue-700 text-blue-200">
          Preset com binário manual (equivalente didático ao código abaixo).
        </div>
      )}

      {isDirty && board !== 'rpi_sbc' && (
        <div
          role="status"
          className="px-2 py-1.5 rounded text-[11px] bg-amber-950 border border-warning text-amber-200"
        >
          Você editou o código. Compile para executar a versão nova.
        </div>
      )}

      {/* Multi-file tab bar */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setActiveFile(mainFileName)}
          className={cn(
            'px-1.5 py-0.5 rounded text-[10.5px] font-mono cursor-pointer border',
            isMainActive
              ? 'border-accent bg-surface-elevated text-text-primary'
              : 'border-border-strong bg-surface-deep text-text-muted',
          )}
        >
          {mainFileName}
        </button>
        {extraNames.map((fname) => {
          const active = activeFile === fname;
          return (
            <span
              key={fname}
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 rounded border',
                active
                  ? 'border-accent bg-surface-elevated'
                  : 'border-border-strong bg-surface-deep',
              )}
            >
              <button
                type="button"
                onClick={() => setActiveFile(fname)}
                className={cn(
                  'bg-transparent border-0 text-[10.5px] font-mono cursor-pointer p-0',
                  active ? 'text-text-primary' : 'text-text-muted',
                )}
              >
                {fname}
              </button>
              {onFilesChange && (
                <IconButton
                  variant="ghost"
                  size="xs"
                  onClick={() => handleRemoveExtraFile(fname)}
                  title={`Remover ${fname}`}
                  aria-label={`Remover ${fname}`}
                  className="text-red-400 text-[10px] px-0.5 py-0"
                >
                  ×
                </IconButton>
              )}
            </span>
          );
        })}
        {onFilesChange && allowExtraFiles && !addingFile && (
          <button
            type="button"
            onClick={() => setAddingFile(true)}
            title={board === 'rpi_sbc' ? 'Adicionar módulo .py' : 'Adicionar arquivo .h / .cpp'}
            className="px-1.5 py-0.5 rounded border border-dashed border-slate-600 bg-transparent text-text-muted text-[10.5px] cursor-pointer"
          >
            + Arquivo
          </button>
        )}
      </div>

      {addingFile && (
        <div className="flex gap-1">
          <input
            type="text"
            aria-label="Nome do novo arquivo"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateExtraFile();
              if (e.key === 'Escape') setAddingFile(false);
            }}
            placeholder={board === 'rpi_sbc' ? 'helpers.py' : 'config.h'}
            className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-accent text-text-primary text-[11px] font-mono"
          />
          <Button variant="primary" size="xs" onClick={handleCreateExtraFile} className="text-[10.5px]">
            Criar
          </Button>
          <IconButton
            size="xs"
            onClick={() => setAddingFile(false)}
            aria-label="Cancelar novo arquivo"
            className="text-[10.5px] text-text-muted"
          >
            ×
          </IconButton>
        </div>
      )}

      <textarea
        aria-label={`Editor de código (${activeFile})`}
        value={activeContent}
        onChange={(e) => handleEditorChange(e.target.value)}
        spellCheck={false}
        rows={8}
        className="w-full box-border p-2 rounded-md bg-surface-deep border border-border-subtle text-slate-200 font-mono text-[11px] leading-[1.4] resize-y"
      />
      {board !== 'rpi_sbc' && onAutoCompileOnRunChange && (
        <label className="flex items-center gap-1.5 text-[11px] text-text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={autoCompileOnRun}
            disabled={compileUnavailable}
            onChange={(e) => onAutoCompileOnRunChange(e.target.checked)}
          />
          Compilar automaticamente ao rodar
        </label>
      )}
      {status && (
        <div
          role={status.ok ? 'status' : 'alert'}
          className={cn(
            'px-2 py-1.5 rounded text-[11px] border whitespace-pre-wrap',
            status.ok
              ? 'bg-green-950 border-green-600 text-green-300'
              : 'bg-red-950 border-danger text-red-200',
          )}
        >
          {status.text}
        </div>
      )}
    </div>
  );
}
