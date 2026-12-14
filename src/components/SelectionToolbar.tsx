import { useEffect, useState } from 'react';
import type { PlacedComponent, WireConnection } from '../catalog/components';
import { useI18n } from '../i18n';
import { MAX_WIRE_LABEL_LEN, sanitizeWireLabel } from '../projects/annotations';
import { Button, cn } from '../ui';

interface SelectionToolbarProps {
  selectedComponent: PlacedComponent | null;
  selectedComponentIds?: string[];
  selectedWire: WireConnection | null;
  onRotate: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onDeleteSelectedComponents?: (ids: string[]) => void;
  onUpdateWire?: (id: string, patch: Partial<WireConnection>) => void;
  onDeleteWire: (id: string) => void;
  onOrganizeWires?: () => void;
}

const WIRE_SWATCHES = [
  { hex: '#ef4444', labelPt: 'Vermelho', labelEn: 'Red', bg: 'bg-red-500' },
  { hex: '#111827', labelPt: 'Preto', labelEn: 'Black', bg: 'bg-gray-900' },
  { hex: '#3b82f6', labelPt: 'Azul', labelEn: 'Blue', bg: 'bg-blue-500' },
  { hex: '#22c55e', labelPt: 'Verde', labelEn: 'Green', bg: 'bg-green-500' },
  { hex: '#eab308', labelPt: 'Amarelo', labelEn: 'Yellow', bg: 'bg-yellow-500' },
  { hex: '#a855f7', labelPt: 'Roxo', labelEn: 'Purple', bg: 'bg-purple-500' },
] as const;

export function SelectionToolbar({
  selectedComponent,
  selectedComponentIds = [],
  selectedWire,
  onRotate,
  onDuplicate,
  onDeleteComponent,
  onDeleteSelectedComponents,
  onUpdateWire,
  onDeleteWire,
  onOrganizeWires,
}: SelectionToolbarProps) {
  const { tr } = useI18n();
  const [labelDraft, setLabelDraft] = useState(selectedWire?.label ?? '');

  useEffect(() => {
    setLabelDraft(selectedWire?.label ?? '');
  }, [selectedWire?.id, selectedWire?.label]);

  const commitLabel = () => {
    if (!selectedWire) return;
    const next = sanitizeWireLabel(labelDraft);
    setLabelDraft(next ?? '');
    if (next !== selectedWire.label) {
      onUpdateWire?.(selectedWire.id, { label: next });
    }
  };

  const isMultiSelect = selectedComponentIds.length > 1;
  if (!isMultiSelect && !selectedComponent && !selectedWire) return null;

  return (
    <div
      role="toolbar"
      aria-label={tr('Ações da seleção', 'Selection actions')}
      className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 max-w-[96%] px-2.5 py-1.5 rounded-lg bg-surface-base/95 border border-accent shadow-[0_8px_24px_rgba(2,6,23,0.6)] text-text-primary text-xs"
    >
      {isMultiSelect ? (
        <>
          <span className="font-semibold text-accent pr-1 whitespace-nowrap">
            {tr(
              `${selectedComponentIds.length} peças selecionadas`,
              `${selectedComponentIds.length} parts selected`,
            )}
          </span>
          {onOrganizeWires && (
            <Button
              size="xs"
              onClick={onOrganizeWires}
              title={tr('Recalcular rotas e separar vias paralelas dos fios selecionados', 'Recalculate routes and separate parallel lanes for selected wires')}
              className="text-[11.5px]"
            >
              {tr('Organizar fios', 'Organize wires')}
            </Button>
          )}
          {onDeleteSelectedComponents && (
            <Button
              variant="danger"
              size="xs"
              onClick={() => onDeleteSelectedComponents(selectedComponentIds)}
              title={tr('Excluir peças selecionadas e seus fios (Delete)', 'Delete selected parts and their wires (Delete)')}
              className="gap-1.5 text-[11.5px]"
            >
              {tr('Excluir grupo', 'Delete group')} <kbd className="text-[10px] text-white">Del</kbd>
            </Button>
          )}
        </>
      ) : selectedComponent ? (
        <>
          <span className="font-semibold text-accent pr-1 max-w-[160px] truncate">
            {selectedComponent.label}
          </span>
          <Button
            size="xs"
            onClick={() => onRotate(selectedComponent.id)}
            title={tr('Girar 90° (R)', 'Rotate 90° (R)')}
            className="gap-1.5 text-[11.5px]"
          >
            {tr('Girar 90°', 'Rotate 90°')} <kbd className="text-[10px] text-text-muted">R</kbd>
          </Button>
          <Button
            size="xs"
            onClick={() => onDuplicate(selectedComponent.id)}
            title={tr('Duplicar peça (Ctrl+D)', 'Duplicate part (Ctrl+D)')}
            className="gap-1.5 text-[11.5px]"
          >
            {tr('Duplicar', 'Duplicate')} <kbd className="text-[10px] text-text-muted">Ctrl+D</kbd>
          </Button>
          {onOrganizeWires && (
            <Button
              size="xs"
              onClick={onOrganizeWires}
              title={tr('Organizar fios ligados a esta peça', 'Organize wires attached to this part')}
              className="text-[11.5px]"
            >
              {tr('Organizar fios', 'Organize wires')}
            </Button>
          )}
          <Button
            variant="danger"
            size="xs"
            onClick={() => onDeleteComponent(selectedComponent.id)}
            title={tr('Excluir peça e seus fios (Delete)', 'Delete part and its wires (Delete)')}
            className="gap-1.5 text-[11.5px]"
          >
            {tr('Excluir', 'Delete')} <kbd className="text-[10px] text-white">Del</kbd>
          </Button>
        </>
      ) : selectedWire ? (
        <>
          <span className="font-semibold text-accent pr-1 whitespace-nowrap shrink-0">
            {tr('Fio', 'Wire')} {selectedWire.fromPinId} ↔ {selectedWire.toPinId}
          </span>
          {onUpdateWire && (
            <>
              <Button
                size="xs"
                onClick={() =>
                  onUpdateWire(selectedWire.id, {
                    routeStyle: selectedWire.routeStyle === 'orthogonal' ? 'curved' : 'orthogonal',
                  })
                }
                title={tr('Alternar estilo do fio (Curvo / 90°)', 'Toggle wire style (Curved / 90°)')}
                className="text-[11.5px]"
              >
                {selectedWire.routeStyle === 'orthogonal' ? tr('Curvo', 'Curved') : '90°'}
              </Button>
              {onOrganizeWires && (
                <Button
                  size="xs"
                  onClick={onOrganizeWires}
                  title={tr('Organizar este fio automaticamente', 'Auto-organize this wire')}
                  className="text-[11.5px]"
                >
                  {tr('Organizar fios', 'Organize wires')}
                </Button>
              )}
              <div className="flex gap-1" role="group" aria-label={tr('Cor do fio', 'Wire color')}>
                {WIRE_SWATCHES.map((swatch) => {
                  const colorLabel = tr(swatch.labelPt, swatch.labelEn);
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      aria-label={tr(`Cor ${colorLabel}`, `Color ${colorLabel}`)}
                      aria-pressed={selectedWire.color === swatch.hex}
                      onClick={() => onUpdateWire(selectedWire.id, { color: swatch.hex })}
                      title={tr(`Alterar cor para ${colorLabel}`, `Change color to ${colorLabel}`)}
                      className={cn(
                        'w-[15px] h-[15px] rounded-full cursor-pointer',
                        swatch.bg,
                        selectedWire.color === swatch.hex
                          ? 'border-2 border-text-primary'
                          : 'border border-slate-600',
                      )}
                    />
                  );
                })}
              </div>
              <input
                type="text"
                aria-label={tr('Rótulo do fio', 'Wire label')}
                placeholder="I2C SDA / 5V..."
                maxLength={MAX_WIRE_LABEL_LEN}
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                onBlur={commitLabel}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitLabel();
                  } else if (e.key === 'Escape') {
                    e.stopPropagation();
                    setLabelDraft(selectedWire.label ?? '');
                  }
                }}
                className="w-28 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[11px]"
              />
            </>
          )}
          <Button
            variant="danger"
            size="xs"
            onClick={() => onDeleteWire(selectedWire.id)}
            title={tr('Excluir fio selecionado (Delete)', 'Delete selected wire (Delete)')}
            className="gap-1.5 text-[11.5px]"
          >
            {tr('Excluir', 'Delete')} <kbd className="text-[10px] text-white">Del</kbd>
          </Button>
        </>
      ) : null}
    </div>
  );
}
