import { useState } from 'react';
import { Html } from '@react-three/drei';
import type { PlacedComponent } from '../catalog/components';
import { useI18n } from '../i18n';
import {
  MAX_NOTE_TEXT_LEN,
  NOTE_COLORS,
  resolveNoteWorldPosition,
} from '../projects/annotations';
import type { Note3D } from '../projects/projectStore';

interface Note3DMeshProps {
  note: Note3D;
  components: PlacedComponent[];
  onUpdateNote: (id: string, patch: Partial<Note3D>) => void;
  onDeleteNote: (id: string) => void;
}

const NOTE_COLOR_LABELS: Record<string, [string, string]> = {
  '#fef08a': ['Amarelo', 'Yellow'],
  '#bae6fd': ['Azul', 'Blue'],
  '#bbf7d0': ['Verde', 'Green'],
  '#fecdd3': ['Rosa', 'Pink'],
  '#e9d5ff': ['Lilás', 'Lavender'],
};

export function Note3DMesh({
  note,
  components,
  onUpdateNote,
  onDeleteNote,
}: Note3DMeshProps) {
  const { tr } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(note.text);
  const [draftColor, setDraftColor] = useState(note.color ?? NOTE_COLORS[0]);

  const pos = resolveNoteWorldPosition(note, components);
  const cardPos: [number, number, number] = [pos[0], pos[1] + 0.014, pos[2]];
  const bottomY = Math.max(0, pos[1] - 0.025);
  const stemHeight = Math.max(0.004, cardPos[1] - bottomY);
  const stemMidY = bottomY + stemHeight / 2;
  const cardBg = editing ? draftColor : (note.color ?? NOTE_COLORS[0]);

  const handleOpenEdit = () => {
    setDraftText(note.text);
    setDraftColor(note.color ?? NOTE_COLORS[0]);
    setEditing(true);
  };

  const handleSave = () => {
    const cleaned = draftText.trim().slice(0, MAX_NOTE_TEXT_LEN);
    if (!cleaned) return;
    onUpdateNote(note.id, { text: cleaned, color: draftColor });
    setEditing(false);
  };

  return (
    <group>
      {/* Decorative vertical stem & anchor dot: never intercept pin or breadboard raycasts */}
      <mesh position={[pos[0], stemMidY, pos[2]]} raycast={() => null}>
        <cylinderGeometry args={[0.0006, 0.0006, stemHeight, 8]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.5} />
      </mesh>
      <mesh position={[pos[0], bottomY, pos[2]]} raycast={() => null}>
        <sphereGeometry args={[0.0016, 8, 8]} />
        <meshStandardMaterial color={cardBg} roughness={0.4} />
      </mesh>

      <Html position={cardPos} center distanceFactor={0.65} zIndexRange={[15, 0]}>
        {editing ? (
          <div
            role="dialog"
            aria-label={tr('Editar nota 3D', 'Edit 3D note')}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              background: cardBg,
              color: '#0f172a',
              border: '1px solid #334155',
              borderRadius: 6,
              padding: 6,
              width: 190,
              boxShadow: '0 6px 18px rgba(2, 6, 23, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              fontSize: 11,
            }}
          >
            <textarea
              aria-label={tr('Texto da nota 3D', '3D note text')}
              value={draftText}
              maxLength={MAX_NOTE_TEXT_LEN}
              rows={3}
              autoFocus
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSave();
                }
              }}
              style={{
                width: '100%',
                resize: 'vertical',
                borderRadius: 4,
                border: '1px solid #64748b',
                background: '#ffffff',
                color: '#0f172a',
                padding: '3px 5px',
                fontSize: 11,
                fontFamily: 'inherit',
                boxSizing: 'border-box',
              }}
            />
            <div
              role="group"
              aria-label={tr('Cor da nota', 'Note color')}
              style={{ display: 'flex', alignItems: 'center', gap: 4 }}
            >
              {NOTE_COLORS.map((hex) => {
                const [pt, en] = NOTE_COLOR_LABELS[hex] ?? [hex, hex];
                const label = tr(pt, en);
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={tr(`Cor da nota: ${label}`, `Note color: ${label}`)}
                    aria-pressed={draftColor === hex}
                    onClick={() => setDraftColor(hex)}
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      background: hex,
                      border: draftColor === hex ? '2px solid #0f172a' : '1px solid #64748b',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  />
                );
              })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
              <button
                type="button"
                onClick={() => onDeleteNote(note.id)}
                aria-label={tr('Excluir nota 3D', 'Delete 3D note')}
                style={{
                  background: '#b91c1c',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 4,
                  padding: '3px 6px',
                  fontSize: 10.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {tr('Excluir', 'Delete')}
              </button>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  style={{
                    background: '#334155',
                    color: '#f8fafc',
                    border: 'none',
                    borderRadius: 4,
                    padding: '3px 6px',
                    fontSize: 10.5,
                    cursor: 'pointer',
                  }}
                >
                  {tr('Cancelar', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={!draftText.trim()}
                  onClick={handleSave}
                  style={{
                    background: '#0f172a',
                    color: '#f8fafc',
                    border: 'none',
                    borderRadius: 4,
                    padding: '3px 7px',
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: draftText.trim() ? 'pointer' : 'not-allowed',
                    opacity: draftText.trim() ? 1 : 0.55,
                  }}
                >
                  {tr('Salvar', 'Save')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            aria-label={`${tr('Editar nota 3D', 'Edit 3D note')}: ${note.text}`}
            title={tr('Clique para editar ou excluir esta nota 3D', 'Click to edit or delete this 3D note')}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              handleOpenEdit();
            }}
            style={{
              background: cardBg,
              color: '#0f172a',
              border: '1px solid rgba(15, 23, 42, 0.35)',
              borderRadius: 5,
              padding: '3px 7px',
              fontSize: 10.5,
              fontWeight: 600,
              lineHeight: 1.3,
              width: 'max-content',
              minWidth: 44,
              maxWidth: 180,
              textAlign: 'left',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'break-word',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(2, 6, 23, 0.4)',
            }}
          >
            {note.text}
          </button>
        )}
      </Html>
    </group>
  );
}
