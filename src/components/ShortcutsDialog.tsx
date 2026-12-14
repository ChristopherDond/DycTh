import { useI18n } from '../i18n';
import { Dialog } from '../ui';

export interface ShortcutItem {
  keys: string;
  description: string;
  descriptionEn?: string;
}

export const SHORTCUT_ITEMS: readonly ShortcutItem[] = [
  { keys: 'Ctrl + K', description: 'Abrir Paleta de Comandos (peças e ações)', descriptionEn: 'Open Command Palette (parts and actions)' },
  { keys: 'Shift + Arrastar', description: 'Selecionar várias peças por caixa (ou Shift + Clique)', descriptionEn: 'Box-select multiple parts (or Shift + Click)' },
  { keys: '?', description: 'Abrir ou fechar este painel de atalhos', descriptionEn: 'Open or close this shortcuts panel' },
  { keys: 'R', description: 'Girar peça selecionada em 90°', descriptionEn: 'Rotate selected part by 90°' },
  { keys: 'Ctrl + D', description: 'Duplicar peça selecionada', descriptionEn: 'Duplicate selected part' },
  { keys: 'Delete / Backspace', description: 'Excluir peça, grupo ou fio selecionado', descriptionEn: 'Delete selected part, group, or wire' },
  { keys: 'Ctrl + Z', description: 'Desfazer última alteração', descriptionEn: 'Undo last change' },
  { keys: 'Ctrl + Y / Ctrl + Shift + Z', description: 'Refazer alteração desfeita', descriptionEn: 'Redo undone change' },
  { keys: 'Esc', description: 'Cancelar ligação de fio / captura 3D / limpar seleção', descriptionEn: 'Cancel wire routing / 3D probe capture / clear selection' },
  { keys: '↑ / ↓ (lista de peças)', description: 'Navegar e selecionar peças da bancada pelo teclado', descriptionEn: 'Navigate and select workbench parts with keyboard' },
];

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  const { isEn, tr } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={tr('Atalhos de Teclado', 'Keyboard Shortcuts')}>
      <div className="flex flex-col gap-2 text-xs">
        <p className="text-text-muted m-0">
          {tr(
            'Use os atalhos abaixo para editar a bancada sem depender apenas do mouse.',
            'Use the shortcuts below to edit the workbench without relying only on the mouse.',
          )}
        </p>
        <ul className="list-none p-0 m-0 flex flex-col gap-1.5">
          {SHORTCUT_ITEMS.map((item) => (
            <li
              key={item.keys}
              className="flex items-center justify-between gap-3 px-2 py-1.5 rounded bg-surface-base border border-border-subtle"
            >
              <span className="text-text-secondary">
                {isEn && item.descriptionEn ? item.descriptionEn : item.description}
              </span>
              <kbd className="px-1.5 py-0.5 rounded bg-surface-elevated border border-border-strong text-[11px] font-mono text-accent shrink-0">
                {isEn && item.keys.includes('lista de peças')
                  ? '↑ / ↓ (parts list)'
                  : isEn && item.keys === 'Shift + Arrastar'
                    ? 'Shift + Drag'
                    : item.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
