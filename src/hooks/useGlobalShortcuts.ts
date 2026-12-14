import { useEffect } from 'react';

export function isEditableElement(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

interface UseGlobalShortcutsOptions {
  enabled?: boolean;
  selectedComponentId: string | null;
  selectedComponentIds?: string[];
  selectedWireId: string | null;
  undo: () => void;
  redo: () => void;
  onDuplicateComponent: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onDeleteSelectedComponents?: (ids: string[]) => void;
  onDeleteWire: (id: string) => void;
  onRotateComponent: (id: string) => void;
  onEscape: () => void;
  onToggleShortcutsHelp?: () => void;
  onOpenCommandPalette?: () => void;
}

export function useGlobalShortcuts({
  enabled = true,
  selectedComponentId,
  selectedComponentIds,
  selectedWireId,
  undo,
  redo,
  onDuplicateComponent,
  onDeleteComponent,
  onDeleteSelectedComponents,
  onDeleteWire,
  onRotateComponent,
  onEscape,
  onToggleShortcutsHelp,
  onOpenCommandPalette,
}: UseGlobalShortcutsOptions) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onEscape();
        return;
      }
      if (isEditableElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && !e.altKey && key === 'k' && onOpenCommandPalette) {
        e.preventDefault();
        onOpenCommandPalette();
        return;
      }

      if (!mod && !e.altKey && (e.key === '?' || (e.shiftKey && key === '/')) && onToggleShortcutsHelp) {
        e.preventDefault();
        onToggleShortcutsHelp();
        return;
      }

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((mod && key === 'y') || (mod && e.shiftKey && key === 'z')) {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'd') {
        if (selectedComponentId) {
          e.preventDefault();
          onDuplicateComponent(selectedComponentId);
        }
        return;
      }
      if (!mod && !e.altKey && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (selectedComponentIds && selectedComponentIds.length > 1 && onDeleteSelectedComponents) {
          e.preventDefault();
          onDeleteSelectedComponents(selectedComponentIds);
        } else if (selectedComponentId) {
          e.preventDefault();
          onDeleteComponent(selectedComponentId);
        } else if (selectedWireId) {
          e.preventDefault();
          onDeleteWire(selectedWireId);
        }
        return;
      }
      if (!mod && !e.altKey && key === 'r' && selectedComponentId) {
        e.preventDefault();
        onRotateComponent(selectedComponentId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    enabled,
    selectedComponentId,
    selectedComponentIds,
    selectedWireId,
    undo,
    redo,
    onDuplicateComponent,
    onDeleteComponent,
    onDeleteSelectedComponents,
    onDeleteWire,
    onRotateComponent,
    onEscape,
    onToggleShortcutsHelp,
    onOpenCommandPalette,
  ]);
}
