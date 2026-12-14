import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import {
  type BlockNode,
  type BlockProgram,
  type BlockTemplateId,
  type CompareOp,
  createBlockTemplate,
  createDefaultBlockProgram,
  generateInoFromBlocks,
  getBoardPinOptions,
} from '../sim/blocks/inoBlockCodegen';
import type { McuBoardType } from '../sim/mcu/types';
import { Button, IconButton, cn } from '../ui';

export interface BlocksEditorPanelProps {
  board: McuBoardType;
  onGeneratedCode: (ino: string) => void;
}

type SectionKey = 'setup' | 'loop';
type BlockType = BlockNode['type'];

const COMPARE_OPS: CompareOp[] = ['==', '!=', '>', '<', '>=', '<='];
const BAUD_RATES = [9600, 19200, 38400, 57600, 115200];

let blockUidCounter = 0;
function nextBlockId(): string {
  blockUidCounter += 1;
  return `blk_${blockUidCounter}`;
}

function createBlock(type: BlockType, board: McuBoardType): BlockNode {
  const pins = getBoardPinOptions(board);
  const defaultDigital =
    board === 'esp32_devkit' || board === 'esp32_s3'
      ? 'G2'
      : board === 'rpi_pico' || board === 'rpi_pico_w'
        ? 'GP25'
        : 'D13';
  const defaultAnalog = pins.analog[0] ?? 'A0';
  const defaultPwm = pins.pwm[0] ?? defaultDigital;
  const id = nextBlockId();

  switch (type) {
    case 'pin_mode':
      return { id, type, pin: defaultDigital, mode: 'OUTPUT' };
    case 'digital_write':
      return { id, type, pin: defaultDigital, level: 'HIGH' };
    case 'digital_read':
      return { id, type, varName: 'estado', pin: pins.digital[2] ?? defaultDigital };
    case 'analog_read':
      return { id, type, varName: 'leitura', pin: defaultAnalog };
    case 'analog_write':
      return { id, type, pin: defaultPwm, value: '128' };
    case 'delay':
      return { id, type, ms: 500 };
    case 'serial_begin':
      return { id, type, baud: 9600 };
    case 'serial_println':
      return { id, type, expr: 'Ola', isString: true };
    case 'if_else':
      return { id, type, left: 'estado', op: '==', right: 'HIGH', thenBlocks: [], elseBlocks: [] };
    case 'repeat':
      return { id, type, count: 3, body: [] };
  }
}

function getBlockTheme(type: BlockType): string {
  if (type === 'serial_begin' || type === 'serial_println') {
    return 'bg-purple-950/90 border-purple-500/70 border-l-purple-400 text-purple-100';
  }
  if (type === 'if_else' || type === 'repeat') {
    return 'bg-amber-950/90 border-amber-500/70 border-l-amber-400 text-amber-100';
  }
  if (type === 'delay') {
    return 'bg-emerald-950/90 border-emerald-500/70 border-l-emerald-400 text-emerald-100';
  }
  return 'bg-sky-950/90 border-sky-500/70 border-l-sky-400 text-sky-100';
}

function getPaletteTheme(type: BlockType): string {
  if (type === 'serial_begin' || type === 'serial_println') {
    return 'bg-purple-950 border-purple-500/70 text-purple-100 hover:bg-purple-900';
  }
  if (type === 'if_else' || type === 'repeat') {
    return 'bg-amber-950 border-amber-500/70 text-amber-100 hover:bg-amber-900';
  }
  if (type === 'delay') {
    return 'bg-emerald-950 border-emerald-500/70 text-emerald-100 hover:bg-emerald-900';
  }
  return 'bg-sky-950 border-sky-500/70 text-sky-100 hover:bg-sky-900';
}

const INPUT_CLS =
  'px-1.5 py-0.5 rounded bg-slate-900 text-slate-100 border border-slate-600 text-[11px] font-mono focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400';

interface BlockListProps {
  blocks: BlockNode[];
  board: McuBoardType;
  pinOptions: { digital: string[]; analog: string[]; pwm: string[] };
  emptyLabel: string;
  onChange: (next: BlockNode[]) => void;
}

function withCurrentPin(options: string[], current: string): string[] {
  return options.includes(current) ? options : [current, ...options];
}

function BlockList({ blocks, board, pinOptions, emptyLabel, onChange }: BlockListProps) {
  const { tr } = useI18n();

  const blockTypeLabels: Array<{ type: BlockType; label: string }> = [
    { type: 'pin_mode', label: 'pinMode' },
    { type: 'digital_write', label: 'digitalWrite' },
    { type: 'digital_read', label: 'digitalRead' },
    { type: 'analog_read', label: 'analogRead' },
    { type: 'analog_write', label: 'analogWrite' },
    { type: 'delay', label: 'delay' },
    { type: 'serial_begin', label: 'Serial.begin' },
    { type: 'serial_println', label: 'Serial.println' },
    { type: 'if_else', label: tr('Se / Senão', 'If / Else') },
    { type: 'repeat', label: tr('Repetir', 'Repeat') },
  ];

  const replaceAt = (index: number, nextBlock: BlockNode) => {
    const next = blocks.slice();
    next[index] = nextBlock;
    onChange(next);
  };

  const moveAt = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const next = blocks.slice();
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange(next);
  };

  const removeAt = (index: number) => {
    onChange(blocks.filter((_, i) => i !== index));
  };

  if (blocks.length === 0) {
    return (
      <div className="px-2 py-2 rounded border border-dashed border-slate-700 text-[10.5px] text-slate-400 text-center">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {blocks.map((block, index) => (
        <div
          key={block.id}
          className={cn(
            'rounded-md border border-l-4 px-2 py-1.5 text-[11px] flex flex-col gap-1.5',
            getBlockTheme(block.type),
          )}
        >
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap flex-1 min-w-0">
              {block.type === 'pin_mode' && (
                <>
                  <span className="font-semibold font-mono">pinMode</span>
                  <select
                    aria-label={tr('Pino para pinMode', 'Pin for pinMode')}
                    value={block.pin}
                    onChange={(e) => replaceAt(index, { ...block, pin: e.target.value })}
                    className={INPUT_CLS}
                  >
                    {withCurrentPin(pinOptions.digital, block.pin).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={tr('Modo do pino', 'Pin mode')}
                    value={block.mode}
                    onChange={(e) =>
                      replaceAt(index, {
                        ...block,
                        mode: e.target.value as 'OUTPUT' | 'INPUT' | 'INPUT_PULLUP',
                      })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="OUTPUT">OUTPUT</option>
                    <option value="INPUT">INPUT</option>
                    <option value="INPUT_PULLUP">INPUT_PULLUP</option>
                  </select>
                </>
              )}

              {block.type === 'digital_write' && (
                <>
                  <span className="font-semibold font-mono">digitalWrite</span>
                  <select
                    aria-label={tr('Pino para digitalWrite', 'Pin for digitalWrite')}
                    value={block.pin}
                    onChange={(e) => replaceAt(index, { ...block, pin: e.target.value })}
                    className={INPUT_CLS}
                  >
                    {withCurrentPin(pinOptions.digital, block.pin).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={tr('Nível lógico', 'Logic level')}
                    value={block.level}
                    onChange={(e) =>
                      replaceAt(index, { ...block, level: e.target.value as 'HIGH' | 'LOW' })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="HIGH">HIGH</option>
                    <option value="LOW">LOW</option>
                  </select>
                </>
              )}

              {block.type === 'digital_read' && (
                <>
                  <span className="font-semibold font-mono">int</span>
                  <input
                    type="text"
                    aria-label={tr('Variável de leitura digital', 'Digital read variable')}
                    value={block.varName}
                    onChange={(e) => replaceAt(index, { ...block, varName: e.target.value })}
                    className={cn(INPUT_CLS, 'w-20')}
                  />
                  <span className="font-mono">= digitalRead</span>
                  <select
                    aria-label={tr('Pino para digitalRead', 'Pin for digitalRead')}
                    value={block.pin}
                    onChange={(e) => replaceAt(index, { ...block, pin: e.target.value })}
                    className={INPUT_CLS}
                  >
                    {withCurrentPin(pinOptions.digital, block.pin).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {block.type === 'analog_read' && (
                <>
                  <span className="font-semibold font-mono">int</span>
                  <input
                    type="text"
                    aria-label={tr('Variável de leitura analógica', 'Analog read variable')}
                    value={block.varName}
                    onChange={(e) => replaceAt(index, { ...block, varName: e.target.value })}
                    className={cn(INPUT_CLS, 'w-20')}
                  />
                  <span className="font-mono">= analogRead</span>
                  <select
                    aria-label={tr('Pino analógico', 'Analog pin')}
                    value={block.pin}
                    onChange={(e) => replaceAt(index, { ...block, pin: e.target.value })}
                    className={INPUT_CLS}
                  >
                    {withCurrentPin(pinOptions.analog, block.pin).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {block.type === 'analog_write' && (
                <>
                  <span className="font-semibold font-mono">analogWrite</span>
                  <select
                    aria-label={tr('Pino PWM', 'PWM pin')}
                    value={block.pin}
                    onChange={(e) => replaceAt(index, { ...block, pin: e.target.value })}
                    className={INPUT_CLS}
                  >
                    {withCurrentPin(pinOptions.pwm, block.pin).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label={tr('Valor PWM (0-255 ou variável)', 'PWM value (0-255 or variable)')}
                    value={block.value}
                    onChange={(e) => replaceAt(index, { ...block, value: e.target.value })}
                    className={cn(INPUT_CLS, 'w-16')}
                    placeholder="0..255"
                  />
                </>
              )}

              {block.type === 'delay' && (
                <>
                  <span className="font-semibold font-mono">delay</span>
                  <input
                    type="number"
                    min={0}
                    max={600000}
                    step={50}
                    aria-label={tr('Tempo de espera em milissegundos', 'Delay in milliseconds')}
                    value={block.ms}
                    onChange={(e) =>
                      replaceAt(index, { ...block, ms: Number(e.target.value) || 0 })
                    }
                    className={cn(INPUT_CLS, 'w-20')}
                  />
                  <span className="text-[10px] opacity-90">ms</span>
                </>
              )}

              {block.type === 'serial_begin' && (
                <>
                  <span className="font-semibold font-mono">Serial.begin</span>
                  <select
                    aria-label={tr('Velocidade Serial (baud)', 'Serial baud rate')}
                    value={block.baud}
                    onChange={(e) =>
                      replaceAt(index, { ...block, baud: Number(e.target.value) || 9600 })
                    }
                    className={INPUT_CLS}
                  >
                    {BAUD_RATES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {block.type === 'serial_println' && (
                <>
                  <span className="font-semibold font-mono">Serial.println</span>
                  <button
                    type="button"
                    aria-pressed={block.isString}
                    aria-label={tr('Alternar entre texto e variável', 'Toggle between text and variable')}
                    onClick={() => replaceAt(index, { ...block, isString: !block.isString })}
                    className="px-1.5 py-0.5 rounded bg-purple-900 border border-purple-400/70 text-[10px] text-purple-100 cursor-pointer hover:bg-purple-800"
                  >
                    {block.isString ? tr('Texto', 'Text') : tr('Var', 'Var')}
                  </button>
                  <input
                    type="text"
                    aria-label={tr('Conteúdo para Serial.println', 'Content for Serial.println')}
                    value={block.expr}
                    onChange={(e) => replaceAt(index, { ...block, expr: e.target.value })}
                    className={cn(INPUT_CLS, 'w-28')}
                  />
                </>
              )}

              {block.type === 'if_else' && (
                <>
                  <span className="font-semibold">{tr('Se', 'If')}</span>
                  <input
                    type="text"
                    aria-label={tr('Lado esquerdo da condição', 'Condition left operand')}
                    value={block.left}
                    onChange={(e) => replaceAt(index, { ...block, left: e.target.value })}
                    className={cn(INPUT_CLS, 'w-16')}
                  />
                  <select
                    aria-label={tr('Operador de comparação', 'Comparison operator')}
                    value={block.op}
                    onChange={(e) =>
                      replaceAt(index, { ...block, op: e.target.value as CompareOp })
                    }
                    className={INPUT_CLS}
                  >
                    {COMPARE_OPS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label={tr('Lado direito da condição', 'Condition right operand')}
                    value={block.right}
                    onChange={(e) => replaceAt(index, { ...block, right: e.target.value })}
                    className={cn(INPUT_CLS, 'w-16')}
                  />
                </>
              )}

              {block.type === 'repeat' && (
                <>
                  <span className="font-semibold">{tr('Repetir', 'Repeat')}</span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    aria-label={tr('Número de repetições', 'Repeat count')}
                    value={block.count}
                    onChange={(e) =>
                      replaceAt(index, { ...block, count: Number(e.target.value) || 0 })
                    }
                    className={cn(INPUT_CLS, 'w-16')}
                  />
                  <span className="text-[10px] opacity-90">{tr('vezes', 'times')}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <IconButton
                aria-label={tr('Mover bloco para cima', 'Move block up')}
                disabled={index === 0}
                onClick={() => moveAt(index, -1)}
                className="text-slate-200 hover:bg-slate-800"
              >
                ↑
              </IconButton>
              <IconButton
                aria-label={tr('Mover bloco para baixo', 'Move block down')}
                disabled={index === blocks.length - 1}
                onClick={() => moveAt(index, 1)}
                className="text-slate-200 hover:bg-slate-800"
              >
                ↓
              </IconButton>
              <IconButton
                aria-label={tr('Remover bloco', 'Remove block')}
                onClick={() => removeAt(index)}
                className="text-red-300 hover:bg-red-950"
              >
                ×
              </IconButton>
            </div>
          </div>

          {block.type === 'if_else' && (
            <div className="pl-2 border-l-2 border-amber-500/50 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                  {tr('Então', 'Then')}
                </span>
                <select
                  aria-label={tr('Adicionar bloco no ramo Então', 'Add block to Then branch')}
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const child = createBlock(e.target.value as BlockType, board);
                    replaceAt(index, { ...block, thenBlocks: [...block.thenBlocks, child] });
                  }}
                  className={cn(INPUT_CLS, 'text-[10px]')}
                >
                  <option value="">{tr('+ bloco', '+ block')}</option>
                  {blockTypeLabels.map((item) => (
                    <option key={item.type} value={item.type}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <BlockList
                blocks={block.thenBlocks}
                board={board}
                pinOptions={pinOptions}
                emptyLabel={tr('Nenhum bloco em Então', 'No blocks in Then')}
                onChange={(nextThen) => replaceAt(index, { ...block, thenBlocks: nextThen })}
              />

              <div className="flex items-center justify-between gap-1 pt-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                  {tr('Senão (opcional)', 'Else (optional)')}
                </span>
                <select
                  aria-label={tr('Adicionar bloco no ramo Senão', 'Add block to Else branch')}
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const child = createBlock(e.target.value as BlockType, board);
                    replaceAt(index, { ...block, elseBlocks: [...block.elseBlocks, child] });
                  }}
                  className={cn(INPUT_CLS, 'text-[10px]')}
                >
                  <option value="">{tr('+ bloco', '+ block')}</option>
                  {blockTypeLabels.map((item) => (
                    <option key={item.type} value={item.type}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <BlockList
                blocks={block.elseBlocks}
                board={board}
                pinOptions={pinOptions}
                emptyLabel={tr('Opcional: vazio omite else', 'Optional: empty omits else')}
                onChange={(nextElse) => replaceAt(index, { ...block, elseBlocks: nextElse })}
              />
            </div>
          )}

          {block.type === 'repeat' && (
            <div className="pl-2 border-l-2 border-amber-500/50 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                  {tr('Corpo do laço', 'Loop body')}
                </span>
                <select
                  aria-label={tr('Adicionar bloco no laço Repetir', 'Add block to Repeat loop')}
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const child = createBlock(e.target.value as BlockType, board);
                    replaceAt(index, { ...block, body: [...block.body, child] });
                  }}
                  className={cn(INPUT_CLS, 'text-[10px]')}
                >
                  <option value="">{tr('+ bloco', '+ block')}</option>
                  {blockTypeLabels.map((item) => (
                    <option key={item.type} value={item.type}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <BlockList
                blocks={block.body}
                board={board}
                pinOptions={pinOptions}
                emptyLabel={tr('Nenhum bloco no laço', 'No blocks in loop')}
                onChange={(nextBody) => replaceAt(index, { ...block, body: nextBody })}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function BlocksEditorPanel({ board, onGeneratedCode }: BlocksEditorPanelProps) {
  const { tr } = useI18n();
  const [program, setProgram] = useState<BlockProgram>(() => createDefaultBlockProgram(board));
  const [targetSection, setTargetSection] = useState<SectionKey>('loop');
  const [templateId, setTemplateId] = useState<BlockTemplateId>('blink');
  const onGeneratedCodeRef = useRef(onGeneratedCode);
  onGeneratedCodeRef.current = onGeneratedCode;

  const pinOptions = useMemo(() => getBoardPinOptions(board), [board]);

  useEffect(() => {
    setProgram(createDefaultBlockProgram(board));
    setTemplateId('blink');
  }, [board]);

  const applyProgram = (next: BlockProgram) => {
    setProgram(next);
    onGeneratedCodeRef.current(generateInoFromBlocks(next, board));
  };

  const handleSyncNow = () => {
    onGeneratedCodeRef.current(generateInoFromBlocks(program, board));
  };

  const handleTemplateChange = (nextTemplate: BlockTemplateId) => {
    setTemplateId(nextTemplate);
    applyProgram(createBlockTemplate(nextTemplate, board));
  };

  const handleReset = () => {
    setTemplateId('blink');
    applyProgram(createDefaultBlockProgram(board));
  };

  const handleAddBlock = (type: BlockType) => {
    const node = createBlock(type, board);
    applyProgram({
      ...program,
      [targetSection]: [...program[targetSection], node],
    });
  };

  const paletteItems: Array<{ type: BlockType; label: string }> = [
    { type: 'pin_mode', label: 'pinMode' },
    { type: 'digital_write', label: 'digitalWrite' },
    { type: 'digital_read', label: 'digitalRead' },
    { type: 'analog_read', label: 'analogRead' },
    { type: 'analog_write', label: 'analogWrite' },
    { type: 'delay', label: 'delay' },
    { type: 'serial_begin', label: 'Serial.begin' },
    { type: 'serial_println', label: 'Serial.println' },
    { type: 'if_else', label: tr('Se / Senão', 'If / Else') },
    { type: 'repeat', label: tr('Repetir', 'Repeat') },
  ];

  return (
    <div
      className="rounded-lg bg-surface-base border border-border-strong p-2.5 flex flex-col gap-2"
      role="region"
      aria-label={tr('Editor visual em blocos', 'Visual blocks editor')}
    >
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <span className="text-[11px] font-semibold text-sky-300">
          {tr('Modo Blocos (.ino)', 'Blocks Mode (.ino)')}
        </span>
        <div className="flex items-center gap-1 flex-wrap">
          <select
            aria-label={tr('Modelo inicial de blocos', 'Starter block template')}
            value={templateId}
            onChange={(e) => handleTemplateChange(e.target.value as BlockTemplateId)}
            className={INPUT_CLS}
          >
            <option value="blink">{tr('Piscar LED', 'Blink LED')}</option>
            <option value="button_led">{tr('Botão + LED', 'Button + LED')}</option>
            <option value="sensor_serial">{tr('Sensor + Serial', 'Sensor + Serial')}</option>
          </select>
          <Button
            size="xs"
            variant="default"
            onClick={handleReset}
            aria-label={tr('Resetar blocos para o padrão', 'Reset blocks to default')}
          >
            {tr('Resetar', 'Reset')}
          </Button>
          <Button
            size="xs"
            variant="primary"
            onClick={handleSyncNow}
            aria-label={tr('Sincronizar blocos com o código .ino', 'Sync blocks to .ino code')}
          >
            {tr('Sincronizar código', 'Sync code')}
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <span className="text-[10.5px] text-text-secondary">
          {tr('Adicionar bloco em:', 'Add block to:')}
        </span>
        <div
          className="inline-flex rounded-md border border-border-strong overflow-hidden"
          role="group"
          aria-label={tr('Seção alvo para novos blocos', 'Target section for new blocks')}
        >
          {(['setup', 'loop'] as const).map((sec) => (
            <button
              key={sec}
              type="button"
              aria-pressed={targetSection === sec}
              onClick={() => setTargetSection(sec)}
              className={cn(
                'px-2 py-0.5 text-[10.5px] font-mono cursor-pointer transition-colors',
                targetSection === sec
                  ? 'bg-accent-solid text-white font-semibold'
                  : 'bg-surface-elevated text-text-secondary hover:bg-slate-700',
              )}
            >
              {sec}()
            </button>
          ))}
        </div>
      </div>

      <div
        className="flex flex-wrap gap-1"
        role="group"
        aria-label={tr('Paleta de blocos', 'Block palette')}
      >
        {paletteItems.map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => handleAddBlock(item.type)}
            aria-label={tr(
              `Adicionar bloco ${item.label} em ${targetSection}()`,
              `Add ${item.label} block to ${targetSection}()`,
            )}
            className={cn(
              'px-1.5 py-0.5 rounded border text-[10.5px] font-medium cursor-pointer transition-colors',
              getPaletteTheme(item.type),
            )}
          >
            + {item.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 max-h-80 overflow-y-auto pr-0.5">
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setTargetSection('setup')}
            className={cn(
              'text-left text-[10.5px] font-mono font-semibold px-1.5 py-0.5 rounded cursor-pointer',
              targetSection === 'setup'
                ? 'bg-sky-950/80 text-sky-300 border border-sky-500/60'
                : 'text-text-secondary hover:bg-surface-elevated',
            )}
          >
            void setup()
          </button>
          <BlockList
            blocks={program.setup}
            board={board}
            pinOptions={pinOptions}
            emptyLabel={tr('Arraste/adicione blocos de configuração aqui', 'Add setup blocks here')}
            onChange={(nextSetup) => applyProgram({ ...program, setup: nextSetup })}
          />
        </div>

        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setTargetSection('loop')}
            className={cn(
              'text-left text-[10.5px] font-mono font-semibold px-1.5 py-0.5 rounded cursor-pointer',
              targetSection === 'loop'
                ? 'bg-sky-950/80 text-sky-300 border border-sky-500/60'
                : 'text-text-secondary hover:bg-surface-elevated',
            )}
          >
            void loop()
          </button>
          <BlockList
            blocks={program.loop}
            board={board}
            pinOptions={pinOptions}
            emptyLabel={tr('Adicione blocos de repetição contínua aqui', 'Add main loop blocks here')}
            onChange={(nextLoop) => applyProgram({ ...program, loop: nextLoop })}
          />
        </div>
      </div>
    </div>
  );
}
