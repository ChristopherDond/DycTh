import type { PlacedComponent, WireConnection } from '../catalog/components';
import { Button, cn } from '../ui';

interface SelectionToolbarProps {
  selectedComponent: PlacedComponent | null;
  selectedWire: WireConnection | null;
  onRotate: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onUpdateWire?: (id: string, patch: Partial<WireConnection>) => void;
  onDeleteWire: (id: string) => void;
}

const WIRE_SWATCHES = [
  { hex: '#ef4444', label: 'Vermelho', bg: 'bg-red-500' },
  { hex: '#111827', label: 'Preto', bg: 'bg-gray-900' },
  { hex: '#3b82f6', label: 'Azul', bg: 'bg-blue-500' },
  { hex: '#22c55e', label: 'Verde', bg: 'bg-green-500' },
  { hex: '#eab308', label: 'Amarelo', bg: 'bg-yellow-500' },
  { hex: '#a855f7', label: 'Roxo', bg: 'bg-purple-500' },
] as const;

export function SelectionToolbar({
  selectedComponent,
  selectedWire,
  onRotate,
  onDuplicate,
  onDeleteComponent,
  onUpdateWire,
  onDeleteWire,
}: SelectionToolbarProps) {
  if (!selectedComponent && !selectedWire) return null;

  return (
    <div
      role="toolbar"
      aria-label="Ações da seleção"
      className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-surface-base/95 border border-accent shadow-[0_8px_24px_rgba(2,6,23,0.6)] text-text-primary text-xs"
    >
      {selectedComponent ? (
        <>
          <span className="font-semibold text-accent pr-1 max-w-[160px] truncate">
            {selectedComponent.label}
          </span>
          <Button
            size="xs"
            onClick={() => onRotate(selectedComponent.id)}
            title="Girar 90° (R)"
            className="gap-1.5 text-[11.5px]"
          >
            Girar 90° <kbd className="text-[10px] text-text-muted">R</kbd>
          </Button>
          <Button
            size="xs"
            onClick={() => onDuplicate(selectedComponent.id)}
            title="Duplicar peça (Ctrl+D)"
            className="gap-1.5 text-[11.5px]"
          >
            Duplicar <kbd className="text-[10px] text-text-muted">Ctrl+D</kbd>
          </Button>
          <Button
            variant="danger"
            size="xs"
            onClick={() => onDeleteComponent(selectedComponent.id)}
            title="Excluir peça e seus fios (Delete)"
            className="gap-1.5 text-[11.5px]"
          >
            Excluir <kbd className="text-[10px] text-red-200">Del</kbd>
          </Button>
        </>
      ) : selectedWire ? (
        <>
          <span className="font-semibold text-accent pr-1">
            Fio {selectedWire.fromPinId} ↔ {selectedWire.toPinId}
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
                title="Alternar estilo do fio (Curvo / 90°)"
                className="text-[11.5px]"
              >
                {selectedWire.routeStyle === 'orthogonal' ? 'Curvo' : '90°'}
              </Button>
              <div className="flex gap-1" role="group" aria-label="Cor do fio">
                {WIRE_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={`Cor ${swatch.label}`}
                    aria-pressed={selectedWire.color === swatch.hex}
                    onClick={() => onUpdateWire(selectedWire.id, { color: swatch.hex })}
                    title={`Alterar cor para ${swatch.label}`}
                    className={cn(
                      'w-[15px] h-[15px] rounded-full cursor-pointer',
                      swatch.bg,
                      selectedWire.color === swatch.hex
                        ? 'border-2 border-text-primary'
                        : 'border border-slate-600',
                    )}
                  />
                ))}
              </div>
            </>
          )}
          <Button
            variant="danger"
            size="xs"
            onClick={() => onDeleteWire(selectedWire.id)}
            title="Excluir fio selecionado (Delete)"
            className="gap-1.5 text-[11.5px]"
          >
            Excluir <kbd className="text-[10px] text-red-200">Del</kbd>
          </Button>
        </>
      ) : null}
    </div>
  );
}
