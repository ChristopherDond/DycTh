import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  type CapabilitiesStatus,
  type CompileCapabilities,
  compileSketchRemote,
  getInitialCapabilitiesSnapshot,
  loadCapabilitiesOnce,
} from '../sim/compileClient';
import { computeSourceHash, sha256Hex } from '../sim/hash';
import type { McuBoardType } from '../sim/mcu/types';
import type { BinarySource } from '../sim/presets';
import { Button, IconButton, cn } from '../ui';

export interface EditorCompileState {
  isRpi: boolean;
  isEsp32: boolean;
  capabilitiesState: CapabilitiesStatus;
  compileUnavailable: boolean;
  boardUnavailable: boolean;
  allowExtraFiles: boolean;
  unavailableMessage: string | null;
  unavailableReason: string | null;
}

export function deriveEditorCompileState(
  board: McuBoardType,
  capabilitiesState: CapabilitiesStatus,
  capabilities: CompileCapabilities | null,
  capabilitiesReason: string | null,
): EditorCompileState {
  const isRpi = board === 'rpi_sbc';
  const isEsp32 = board === 'esp32_devkit' || board === 'esp32_s3';
  if (isRpi) {
    return {
      isRpi: true,
      isEsp32: false,
      capabilitiesState,
      compileUnavailable: false,
      boardUnavailable: false,
      allowExtraFiles: true,
      unavailableMessage: null,
      unavailableReason: null,
    };
  }

  if (capabilitiesState === 'loading') {
    return {
      isRpi: false,
      isEsp32,
      capabilitiesState,
      compileUnavailable: true,
      boardUnavailable: false,
      allowExtraFiles: !isEsp32,
      unavailableMessage: 'Verificando disponibilidade do compilador...',
      unavailableReason: null,
    };
  }

  if (capabilitiesState === 'unreachable') {
    return {
      isRpi: false,
      isEsp32,
      capabilitiesState,
      compileUnavailable: true,
      boardUnavailable: false,
      allowExtraFiles: !isEsp32,
      unavailableMessage: 'Compilador não configurado ou indisponível neste ambiente',
      unavailableReason: capabilitiesReason,
    };
  }

  const boardCap = capabilities?.boards[board];
  const boardUnavailable = boardCap?.available === false;
  return {
    isRpi: false,
    isEsp32,
    capabilitiesState,
    compileUnavailable: boardUnavailable,
    boardUnavailable,
    allowExtraFiles: !isEsp32 && (boardCap?.supportsExtraFiles ?? true),
    unavailableMessage: boardUnavailable
      ? (boardCap?.reason ?? 'Compilação indisponível para esta placa neste servidor.')
      : null,
    unavailableReason: null,
  };
}

interface CodeEditorPanelProps {
  board?: McuBoardType;
  mcuId?: string;
  binaryPayload?: string;
  code: string;
  files?: Record<string, string>;
  isDirty?: boolean;
  binarySource?: BinarySource;
  autoCompileOnRun?: boolean;
  onAutoCompileOnRunChange?: (enabled: boolean) => void;
  onCompileAvailabilityChange?: (available: boolean) => void;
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
  mcuId,
  binaryPayload,
  code,
  files = {},
  isDirty = false,
  binarySource,
  autoCompileOnRun = false,
  onAutoCompileOnRunChange,
  onCompileAvailabilityChange,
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
  const [capsSnapshot, setCapsSnapshot] = useState(getInitialCapabilitiesSnapshot);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const lastCompiledBinaryRef = useRef<string | undefined>(undefined);

  const capabilitiesState = capsSnapshot.status;
  const capabilities = capsSnapshot.capabilities;
  const capabilitiesReason = capsSnapshot.reason;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (board === 'rpi_sbc' || capabilitiesState !== 'loading') return;
    let active = true;
    loadCapabilitiesOnce().then((result) => {
      if (!active || !mountedRef.current) return;
      if (result.status === 'ready') {
        setCapsSnapshot({ status: 'ready', capabilities: result.capabilities, reason: null });
      } else {
        setCapsSnapshot({ status: 'unreachable', capabilities: null, reason: result.reason });
      }
    });
    return () => {
      active = false;
    };
  }, [board, capabilitiesState]);

  const {
    isRpi,
    compileUnavailable,
    boardUnavailable,
    allowExtraFiles,
    unavailableMessage,
    unavailableReason,
  } = deriveEditorCompileState(board, capabilitiesState, capabilities, capabilitiesReason);

  const handleRetryCapabilities = useCallback(() => {
    setCapsSnapshot({ status: 'loading', capabilities: null, reason: null });
    loadCapabilitiesOnce({ force: true }).then((result) => {
      if (!mountedRef.current) return;
      if (result.status === 'ready') {
        setCapsSnapshot({ status: 'ready', capabilities: result.capabilities, reason: null });
      } else {
        setCapsSnapshot({ status: 'unreachable', capabilities: null, reason: result.reason });
      }
    });
  }, []);

  useEffect(() => {
    onCompileAvailabilityChange?.(!isRpi && capabilitiesState === 'ready' && !compileUnavailable);
  }, [capabilitiesState, compileUnavailable, isRpi, onCompileAvailabilityChange]);

  useEffect(() => {
    if (binaryPayload !== lastCompiledBinaryRef.current) {
      setStatus(null);
      lastCompiledBinaryRef.current = undefined;
    }
  }, [board, mcuId, binaryPayload]);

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
    if (capabilitiesState !== 'ready' || compileUnavailable) {
      setStatus({
        ok: false,
        text: unavailableReason ?? unavailableMessage ?? 'Compilação indisponível neste servidor.',
      });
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
      lastCompiledBinaryRef.current = result.binary;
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
  }, [board, capabilitiesState, code, compileUnavailable, files, onCompiledBinary, unavailableMessage, unavailableReason]);

  useEffect(() => {
    if (!compileNowRef) return;
    compileNowRef.current = !isRpi && capabilitiesState === 'ready' && !compileUnavailable ? handleCompile : null;
    return () => {
      compileNowRef.current = null;
    };
  }, [capabilitiesState, compileNowRef, compileUnavailable, handleCompile, isRpi]);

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
            disabled={!isRpi && (compiling || compileUnavailable)}
            title={
              !isRpi && compileUnavailable
                ? (unavailableReason ? `${unavailableMessage}: ${unavailableReason}` : (unavailableMessage ?? undefined))
                : undefined
            }
            className={cn(
              'text-[11px] font-semibold',
              compiling && 'cursor-wait',
              !isRpi && (compiling || compileUnavailable) && 'bg-border-strong text-text-muted border-transparent',
            )}
          >
            {compiling ? 'Compilando...' : board === 'rpi_sbc' ? 'Aplicar Python' : 'Compilar & Carregar'}
          </Button>
        </div>
      </div>

      {!isRpi && capabilitiesState === 'loading' && (
        <div
          role="status"
          className="px-2 py-1 rounded text-[11px] bg-surface-elevated border border-slate-600 text-text-secondary"
        >
          Verificando disponibilidade do compilador...
        </div>
      )}

      {!isRpi && capabilitiesState === 'unreachable' && (
        <div
          role="status"
          className="px-2 py-1.5 rounded text-[11px] bg-surface-elevated border border-slate-600 text-text-secondary flex flex-col gap-1"
        >
          <div className="font-medium text-text-primary">
            Compilador não configurado ou indisponível neste ambiente
          </div>
          {capabilitiesReason && (
            <div className="text-[10.5px] text-text-muted">{capabilitiesReason}</div>
          )}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10.5px] text-text-muted">
              Presets e carregamento manual continuam disponíveis.
            </span>
            <Button size="xs" onClick={handleRetryCapabilities}>
              Tentar novamente
            </Button>
          </div>
        </div>
      )}

      {!isRpi && capabilitiesState === 'ready' && boardUnavailable && unavailableMessage && (
        <div
          role="status"
          className="px-2 py-1 rounded text-[11px] bg-surface-elevated border border-slate-600 text-text-secondary"
        >
          {unavailableMessage}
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
        <label
          className={cn(
            'flex items-center gap-1.5 text-[11px] text-text-muted',
            compileUnavailable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          )}
        >
          <input
            type="checkbox"
            checked={compileUnavailable ? false : autoCompileOnRun}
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
