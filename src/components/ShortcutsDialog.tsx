import { Dialog } from '../ui';

export interface ShortcutItem {
  keys: string;
  description: string;
}

export const SHORTCUT_ITEMS: readonly ShortcutItem[] = [
  { keys: '?', description: 'Abrir ou fechar este painel de atalhos' },
  { keys: 'R', description: 'Girar peça selecionada em 90°' },
  { keys: 'Ctrl + D', description: 'Duplicar peça selecionada' },
  { keys: 'Delete / Backspace', description: 'Excluir peça ou fio selecionado' },
  { keys: 'Ctrl + Z', description: 'Desfazer última alteração' },
  { keys: 'Ctrl + Y / Ctrl + Shift + Z', description: 'Refazer alteração desfeita' },
  { keys: 'Esc', description: 'Cancelar ligação de fio / captura 3D / limpar seleção' },
  { keys: '↑ / ↓ (lista de peças)', description: 'Navegar e selecionar peças da bancada pelo teclado' },
];

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title="Atalhos de Teclado">
      <div className="flex flex-col gap-2 text-xs">
        <p className="text-text-muted m-0">
          Use os atalhos abaixo para editar a bancada sem depender apenas do mouse.
        </p>
        <ul className="list-none p-0 m-0 flex flex-col gap-1.5">
          {SHORTCUT_ITEMS.map((item) => (
            <li
              key={item.keys}
              className="flex items-center justify-between gap-3 px-2 py-1.5 rounded bg-surface-base border border-border-subtle"
            >
              <span className="text-text-secondary">{item.description}</span>
              <kbd className="px-1.5 py-0.5 rounded bg-surface-elevated border border-border-strong text-[11px] font-mono text-accent shrink-0">
                {item.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
