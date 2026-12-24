import { type ChangeEvent, type MutableRefObject, Suspense, lazy, useState } from 'react';
import type { PlacedComponent } from '../../catalog/components';
import { type Locale, tr, useI18n } from '../../i18n';
import { getPresetDisplayName, localizeCodeExample } from '../../i18n/content';
import type { McuBoardType } from '../../sim/mcu/types';
import { ESP32_PRESETS } from '../../sim/mcu/esp32Presets';
import { RP2040_PRESETS } from '../../sim/mcu/rp2040Presets';
import { RPI_PYTHON_PRESETS } from '../../sim/mcu/rpiPresets';
import { type BinarySource, FIRMWARE_PRESETS } from '../../sim/presets';
import { getCodeLibraryForBoard } from '../../sim/codeLibrary';
import type { SimTelemetry } from '../../sim/simBridge';
import { cn, Panel } from '../../ui';
import { CodeEditorPanel } from '../CodeEditorPanel';

const BlocksEditorPanel = lazy(() =>
  import('../BlocksEditorPanel').then((m) => ({ default: m.BlocksEditorPanel })),
);

interface CodeTabProps {
  activeMcu: PlacedComponent | null;
  telemetry: SimTelemetry;
  isCodeDirty: boolean;
  binarySource?: BinarySource;
  autoCompileOnRun: boolean;
  onAutoCompileOnRunChange: (enabled: boolean) => void;
  onCompileAvailabilityChange?: (available: boolean) => void;
  compileNowRef: MutableRefObject<(() => Promise<boolean>) | null>;
  onUpdateComponent: (id: string, patch: Partial<PlacedComponent>) => void;
  onLiveUpdate: (id: string, patch: Partial<PlacedComponent>) => void;
}

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

interface PresetOption {
  id: string;
  name: string;
  code: string;
  binary: string;
  format: 'hex' | 'bin' | 'wasm' | 'py';
}

function getPresetConfig(
  mcuType: PlacedComponent['type'],
  locale: Locale,
): {
  board: McuBoardType;
  placeholder: string;
  uploadLabel: string;
  accept: string;
  options: PresetOption[];
} | null {
  if (mcuType === 'arduino_uno' || mcuType === 'arduino_nano' || mcuType === 'arduino_mega') {
    return {
      board: mcuType,
      placeholder: tr('Selecionar preset AVR...', 'Select AVR preset...', locale),
      uploadLabel: tr('Carregar .hex', 'Upload .hex', locale),
      accept: '.hex',
      options: FIRMWARE_PRESETS.map((p) => ({
        id: p.id,
        name: getPresetDisplayName(p.id, p.name, locale),
        code: p.inoSource,
        binary: p.hex,
        format: 'hex',
      })),
    };
  }
  if (mcuType === 'rpi_pico' || mcuType === 'rpi_pico_w') {
    return {
      board: mcuType,
      placeholder: tr('Selecionar preset RP2040...', 'Select RP2040 preset...', locale),
      uploadLabel: tr('Carregar .uf2 / .bin / .hex', 'Upload .uf2 / .bin / .hex', locale),
      accept: '.uf2,.bin,.hex',
      options: Object.values(RP2040_PRESETS).map((p) => ({
        id: p.id,
        name: getPresetDisplayName(p.id, p.name, locale),
        code: p.code,
        binary: p.binBase64,
        format: 'bin',
      })),
    };
  }
  if (mcuType === 'esp32_devkit' || mcuType === 'esp32_s3') {
    return {
      board: mcuType,
      placeholder: tr('Selecionar preset ESP32...', 'Select ESP32 preset...', locale),
      uploadLabel: tr('Carregar .wasm (@hdevlop/esp32-wasm)', 'Upload .wasm (@hdevlop/esp32-wasm)', locale),
      accept: '.wasm',
      options: Object.values(ESP32_PRESETS).map((p) => ({
        id: p.id,
        name: getPresetDisplayName(p.id, p.name, locale),
        code: p.code,
        binary: p.wasmBase64,
        format: 'wasm',
      })),
    };
  }
  if (mcuType === 'rpi_sbc') {
    return {
      board: mcuType,
      placeholder: tr('Selecionar script Python...', 'Select Python script...', locale),
      uploadLabel: tr('Carregar script .py', 'Upload .py script', locale),
      accept: '.py',
      options: Object.values(RPI_PYTHON_PRESETS).map((p) => ({
        id: p.id,
        name: getPresetDisplayName(p.id, p.name, locale),
        code: p.code,
        binary: p.code,
        format: 'py',
      })),
    };
  }
  return null;
}

export function CodeTab({
  activeMcu,
  telemetry,
  isCodeDirty,
  binarySource,
  autoCompileOnRun,
  onAutoCompileOnRunChange,
  onCompileAvailabilityChange,
  compileNowRef,
  onUpdateComponent,
  onLiveUpdate,
}: CodeTabProps) {
  const { locale, tr: t } = useI18n();
  const [editorMode, setEditorMode] = useState<'code' | 'blocks'>('code');
  if (!activeMcu) {
    return (
      <div className="p-3.5 rounded-lg bg-surface-panel border border-dashed border-border-strong text-text-muted text-xs text-center">
        {t(
          'Adicione uma placa (Arduino Uno, Pico ou ESP32) pela paleta à esquerda para editar e compilar código.',
          'Add a board (Arduino Uno, Pico, or ESP32) from the left palette to edit and compile code.',
        )}
      </div>
    );
  }

  const presetCfg = getPresetConfig(activeMcu.type, locale);
  const mcuDrive = telemetry.mcuOutputs[activeMcu.id] ?? {};
  const activePins = Object.entries(mcuDrive).filter(([, v]) => v.outputActive);
  const isRpi = activeMcu.type === 'rpi_sbc';

  const handleBinaryUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'hex') {
      const hex = await file.text();
      onUpdateComponent(activeMcu.id, {
        props: { ...activeMcu.props, hexOrBin: hex, binaryFormat: 'hex', firmwarePresetId: undefined },
      });
    } else if (ext === 'py') {
      const py = await file.text();
      onUpdateComponent(activeMcu.id, {
        props: { ...activeMcu.props, code: py, hexOrBin: py, binaryFormat: 'py', firmwarePresetId: undefined },
      });
    } else if (ext === 'uf2' || ext === 'bin' || ext === 'wasm') {
      const buf = await file.arrayBuffer();
      onUpdateComponent(activeMcu.id, {
        props: {
          ...activeMcu.props,
          hexOrBin: bufferToBase64(buf),
          binaryFormat: ext,
          firmwarePresetId: undefined,
        },
      });
    }
    e.target.value = '';
  };

  return (
    <Panel>
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-accent">Firmware: {activeMcu.label}</div>
        {presetCfg && !isRpi && (
          <div
            className="inline-flex rounded-md border border-border-strong overflow-hidden shrink-0"
            role="group"
            aria-label={t('Modo de edição de código', 'Code editing mode')}
          >
            <button
              type="button"
              aria-pressed={editorMode === 'code'}
              onClick={() => setEditorMode('code')}
              className={cn(
                'px-2 py-0.5 text-[10.5px] cursor-pointer transition-colors',
                editorMode === 'code'
                  ? 'bg-accent-solid text-white font-semibold'
                  : 'bg-surface-elevated text-text-secondary hover:bg-slate-700',
              )}
            >
              {t('Código', 'Code')}
            </button>
            <button
              type="button"
              aria-pressed={editorMode === 'blocks'}
              onClick={() => setEditorMode('blocks')}
              className={cn(
                'px-2 py-0.5 text-[10.5px] cursor-pointer transition-colors',
                editorMode === 'blocks'
                  ? 'bg-accent-solid text-white font-semibold'
                  : 'bg-surface-elevated text-text-secondary hover:bg-slate-700',
              )}
            >
              {t('Blocos', 'Blocks')}
            </button>
          </div>
        )}
      </div>

      {presetCfg && (
        <select
          aria-label={presetCfg.placeholder}
          value={activeMcu.props?.firmwarePresetId ?? ''}
          onChange={(e) => {
            const p = presetCfg.options.find((x) => x.id === e.target.value);
            if (!p) return;
            onUpdateComponent(activeMcu.id, {
              props: {
                ...activeMcu.props,
                firmwarePresetId: p.id,
                code: p.code,
                hexOrBin: p.binary,
                binaryFormat: p.format,
              },
            });
          }}
          className="px-2 py-1.5 rounded-md bg-surface-elevated text-text-primary border border-border-strong text-xs"
        >
          <option value="" disabled>
            {presetCfg.placeholder}
          </option>
          {presetCfg.options.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}

      {presetCfg && (
        <select
          aria-label={t('Biblioteca de exemplos comentados', 'Annotated code examples library')}
          defaultValue=""
          onChange={(e) => {
            const raw = getCodeLibraryForBoard(presetCfg.board).find((x) => x.id === e.target.value);
            if (!raw) return;
            const ex = localizeCodeExample(raw, locale);
            onUpdateComponent(activeMcu.id, {
              props: {
                ...activeMcu.props,
                firmwarePresetId: ex.presetId,
                code: ex.code,
                hexOrBin: ex.hexOrBin,
                binaryFormat: ex.binaryFormat,
              },
            });
            e.target.value = '';
          }}
          className="px-2 py-1 rounded-md bg-surface-base text-text-secondary border border-border-subtle text-[11px]"
        >
          <option value="" disabled>
            {t('Biblioteca de Código Didático...', 'Annotated Code Library...')}
          </option>
          {getCodeLibraryForBoard(presetCfg.board).map((raw) => {
            const ex = localizeCodeExample(raw, locale);
            return (
              <option key={ex.id} value={ex.id}>
                {ex.title} — {ex.description}
              </option>
            );
          })}
        </select>
      )}

      {presetCfg && !isRpi && editorMode === 'blocks' && (
        <Suspense
          fallback={
            <div className="p-3 rounded-lg bg-surface-base border border-border-subtle text-text-muted text-[11px] text-center">
              {t('Carregando editor de blocos...', 'Loading blocks editor...')}
            </div>
          }
        >
          <BlocksEditorPanel
            key={activeMcu.id}
            board={presetCfg.board}
            onGeneratedCode={(ino) => onLiveUpdate(activeMcu.id, { props: { ...activeMcu.props, code: ino } })}
          />
        </Suspense>
      )}

      <CodeEditorPanel
        board={presetCfg?.board ?? 'arduino_uno'}
        mcuId={activeMcu.id}
        binaryPayload={activeMcu.props?.hexOrBin}
        binaryFormat={activeMcu.props?.binaryFormat}
        code={activeMcu.props?.code ?? ''}
        files={activeMcu.props?.files}
        isDirty={isRpi ? undefined : isCodeDirty}
        binarySource={isRpi ? undefined : binarySource}
        autoCompileOnRun={isRpi ? undefined : autoCompileOnRun}
        onAutoCompileOnRunChange={isRpi ? undefined : onAutoCompileOnRunChange}
        onCompileAvailabilityChange={isRpi ? undefined : onCompileAvailabilityChange}
        compileNowRef={isRpi ? undefined : compileNowRef}
        onChange={(code) => onLiveUpdate(activeMcu.id, { props: { ...activeMcu.props, code } })}
        onFilesChange={(files) => onLiveUpdate(activeMcu.id, { props: { ...activeMcu.props, files } })}
        onCompiledBinary={(binary, format, sourceHash, binaryHash) =>
          onUpdateComponent(activeMcu.id, {
            props: {
              ...activeMcu.props,
              ...(isRpi ? { code: binary } : {}),
              hexOrBin: binary,
              binaryFormat: format,
              ...(sourceHash ? { sourceHash } : {}),
              ...(binaryHash ? { binaryHash } : {}),
              firmwarePresetId: undefined,
            },
          })
        }
      />

      {presetCfg && (
        <label className="block text-center px-2 py-1.5 rounded-md bg-surface-elevated border border-dashed border-slate-600 text-text-secondary text-[11px] cursor-pointer hover:bg-slate-700">
          {presetCfg.uploadLabel}
          <input type="file" accept={presetCfg.accept} onChange={handleBinaryUpload} className="hidden" />
        </label>
      )}

      {activePins.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {activePins.map(([pid, st]) => (
            <span
              key={pid}
              className={cn(
                'text-[10px] px-1.5 py-0.5 rounded border',
                st.high
                  ? 'bg-green-950 text-green-400 border-green-500'
                  : 'bg-surface-elevated text-text-muted border-border-strong',
              )}
            >
              {pid}:{st.voltage.toFixed(1)}V
            </span>
          ))}
        </div>
      )}
    </Panel>
  );
}
