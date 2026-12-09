import type { PlacedComponent, WireConnection } from '../catalog/components';

interface SelectionToolbarProps {
  selectedComponent: PlacedComponent | null;
  selectedWire: WireConnection | null;
  onRotate: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onUpdateWire?: (id: string, patch: Partial<WireConnection>) => void;
  onDeleteWire: (id: string) => void;
}

const btnStyle = {
  padding: '5px 10px',
  borderRadius: 5,
  border: '1px solid #334155',
  background: '#1e293b',
  color: '#f8fafc',
  fontSize: 11.5,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
} as const;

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
      style={{
        position: 'absolute',
        bottom: 14,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 20,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 10px',
        borderRadius: 8,
        background: 'rgba(15, 23, 42, 0.94)',
        border: '1px solid #38bdf8',
        boxShadow: '0 8px 24px rgba(2, 6, 23, 0.6)',
        color: '#f8fafc',
        fontSize: 12,
      }}
    >
      {selectedComponent ? (
        <>
          <span style={{ fontWeight: 600, color: '#38bdf8', paddingRight: 4, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedComponent.label}
          </span>
          <button
            onClick={() => onRotate(selectedComponent.id)}
            title="Girar 90° (R)"
            style={btnStyle}
          >
            Girar 90° <kbd style={{ fontSize: 10, color: '#94a3b8' }}>R</kbd>
          </button>
          <button
            onClick={() => onDuplicate(selectedComponent.id)}
            title="Duplicar peça (Ctrl+D)"
            style={btnStyle}
          >
            Duplicar <kbd style={{ fontSize: 10, color: '#94a3b8' }}>Ctrl+D</kbd>
          </button>
          <button
            onClick={() => onDeleteComponent(selectedComponent.id)}
            title="Excluir peça e seus fios (Delete)"
            style={{ ...btnStyle, background: '#dc2626', border: '1px solid #ef4444' }}
          >
            Excluir <kbd style={{ fontSize: 10, color: '#fecaca' }}>Del</kbd>
          </button>
        </>
      ) : selectedWire ? (
        <>
          <span style={{ fontWeight: 600, color: '#38bdf8', paddingRight: 4 }}>
            Fio {selectedWire.fromPinId} ↔ {selectedWire.toPinId}
          </span>
          {onUpdateWire && (
            <>
              <button
                onClick={() =>
                  onUpdateWire(selectedWire.id, {
                    routeStyle: selectedWire.routeStyle === 'orthogonal' ? 'curved' : 'orthogonal',
                  })
                }
                title="Alternar estilo do fio (Curvo / 90°)"
                style={btnStyle}
              >
                {selectedWire.routeStyle === 'orthogonal' ? 'Curvo' : '90°'}
              </button>
              <div style={{ display: 'flex', gap: 3 }}>
                {['#ef4444', '#111827', '#3b82f6', '#22c55e', '#eab308', '#a855f7'].map((hex) => (
                  <button
                    key={hex}
                    onClick={() => onUpdateWire(selectedWire.id, { color: hex })}
                    title="Alterar cor do fio"
                    style={{
                      width: 15,
                      height: 15,
                      borderRadius: '50%',
                      background: hex,
                      border: selectedWire.color === hex ? '2px solid #f8fafc' : '1px solid #475569',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </>
          )}
          <button
            onClick={() => onDeleteWire(selectedWire.id)}
            title="Excluir fio selecionado (Delete)"
            style={{ ...btnStyle, background: '#dc2626', border: '1px solid #ef4444' }}
          >
            Excluir <kbd style={{ fontSize: 10, color: '#fecaca' }}>Del</kbd>
          </button>
        </>
      ) : null}
    </div>
  );
}
