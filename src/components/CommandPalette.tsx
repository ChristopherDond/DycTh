import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { COMPONENT_CATALOG, type ComponentType } from '../catalog/components';
import { useI18n } from '../i18n';
import { getComponentDescription, getComponentName } from '../i18n/content';
import { filterCommandPaletteEntries, type PaletteEntry } from '../scene/workbenchSelection';
import { cn } from '../ui';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  running: boolean;
  boxSelectMode: boolean;
  theme: 'dark' | 'light';
  onAddComponent: (type: ComponentType) => void;
  onToggleRun: () => void;
  onResetSimulation: () => void;
  onCameraPreset: (preset: 'perspective' | 'top') => void;
  onOpenSchematic: () => void;
  onAddNote: () => void;
  onOrganizeWires: () => void;
  onToggleBoxSelect: () => void;
  onToggleTheme: () => void;
  onOpenShortcuts: () => void;
}

interface ResolvedPaletteEntry extends PaletteEntry {
  shortcut?: string;
  run: () => void;
}

const CATEGORY_LABELS: Record<string, { pt: string; en: string }> = {
  mcu: { pt: 'Placa MCU', en: 'MCU Board' },
  prototyping: { pt: 'Prototipagem', en: 'Prototyping' },
  output: { pt: 'Saída', en: 'Output' },
  input: { pt: 'Entrada', en: 'Input' },
  sensor: { pt: 'Sensor', en: 'Sensor' },
  robotics: { pt: 'Robótica', en: 'Robotics' },
  power: { pt: 'Energia', en: 'Power' },
};

export function CommandPalette({
  open,
  onClose,
  running,
  boxSelectMode,
  theme,
  onAddComponent,
  onToggleRun,
  onResetSimulation,
  onCameraPreset,
  onOpenSchematic,
  onAddNote,
  onOrganizeWires,
  onToggleBoxSelect,
  onToggleTheme,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const { locale, tr } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const listboxId = useId();

  const entries = useMemo<ResolvedPaletteEntry[]>(() => {
    const actions: ResolvedPaletteEntry[] = [
      {
        id: 'action:toggle-run',
        category: 'action',
        label: running ? tr('Pausar Simulação', 'Pause Simulation') : tr('Iniciar Simulação', 'Run Simulation'),
        subtitle: tr('Ação da simulação', 'Simulation action'),
        keywords: 'run play pause start stop simulacao simulation executar',
        run: onToggleRun,
      },
      {
        id: 'action:reset-sim',
        category: 'action',
        label: tr('Resetar Simulação', 'Reset Simulation'),
        subtitle: tr('Reinicia MCUs e física', 'Resets MCUs and physics'),
        keywords: 'reset restart reiniciar simulacao simulation',
        run: onResetSimulation,
      },
      {
        id: 'action:cam-perspective',
        category: 'action',
        label: tr('Câmera Perspectiva 3D', 'Camera 3D Perspective'),
        subtitle: tr('Vista da bancada', 'Workbench view'),
        keywords: 'camera perspective perspectiva 3d vista view',
        run: () => onCameraPreset('perspective'),
      },
      {
        id: 'action:cam-top',
        category: 'action',
        label: tr('Câmera Topo 2D', 'Camera Top 2D'),
        subtitle: tr('Vista superior ortogonal', 'Top-down workbench view'),
        keywords: 'camera top topo 2d overhead vista view',
        run: () => onCameraPreset('top'),
      },
      {
        id: 'action:open-schematic',
        category: 'action',
        label: tr('Abrir Esquemático 2D', 'Open 2D Schematic'),
        subtitle: tr('Diagrama SVG / PNG sincronizado', 'Synchronized SVG / PNG diagram'),
        keywords: 'esquematico schematic 2d diagram svg png',
        run: onOpenSchematic,
      },
      {
        id: 'action:add-note',
        category: 'action',
        label: tr('Adicionar Nota 3D', 'Add 3D Note'),
        subtitle: tr('Anotação na bancada 3D', 'Sticky note on 3D workbench'),
        keywords: 'nota note 3d postit sticky annotation comentario',
        run: onAddNote,
      },
      {
        id: 'action:organize-wires',
        category: 'action',
        label: tr('Organizar fios', 'Organize all wires'),
        subtitle: tr('Recalcula rotas 90° e separa vias paralelas', 'Recalculates 90° routes and separates parallel lanes'),
        keywords: 'organizar fios wires auto route autoroute arrumar cabos',
        run: onOrganizeWires,
      },
      {
        id: 'action:toggle-box-select',
        category: 'action',
        label: boxSelectMode
          ? tr('Desativar Seleção por Caixa', 'Disable Box Select Mode')
          : tr('Ativar Seleção por Caixa', 'Enable Box Select Mode'),
        subtitle: tr('Arraste para selecionar várias peças (Shift+Arrastar)', 'Drag to multi-select parts (Shift+Drag)'),
        keywords: 'caixa box select multi selecionar selecao marquee shift',
        shortcut: 'Shift+Drag',
        run: onToggleBoxSelect,
      },
      {
        id: 'action:toggle-theme',
        category: 'action',
        label:
          theme === 'dark'
            ? tr('Alternar Tema para Claro', 'Switch Theme to Light')
            : tr('Alternar Tema para Escuro', 'Switch Theme to Dark'),
        subtitle: tr('Aparência da interface', 'Interface appearance'),
        keywords: 'tema theme dark light claro escuro',
        run: onToggleTheme,
      },
      {
        id: 'action:shortcuts',
        category: 'action',
        label: tr('Atalhos de Teclado', 'Keyboard Shortcuts'),
        subtitle: tr('Lista de teclas rápidas', 'Quick keyboard reference'),
        keywords: 'atalhos shortcuts teclado keyboard ajuda help',
        shortcut: '?',
        run: onOpenShortcuts,
      },
    ];

    const catalogTypes = Object.keys(COMPONENT_CATALOG) as ComponentType[];
    const components: ResolvedPaletteEntry[] = catalogTypes.map((type) => {
      const def = COMPONENT_CATALOG[type];
      const cat = CATEGORY_LABELS[def.category];
      const ptName = def.name;
      const enName = getComponentName(type, 'en');
      const enDesc = getComponentDescription(type, 'en');
      const displayName = getComponentName(type, locale);
      const extraAlias =
        type === 'button' ? 'botao push switch tactil' : type === 'breadboard' ? 'protoboard matriz' : '';
      return {
        id: `component:${type}`,
        category: 'component',
        label: displayName,
        subtitle: cat ? tr(cat.pt, cat.en) : def.category,
        keywords: `${ptName} ${enName} ${def.description} ${enDesc} ${def.category} ${extraAlias}`,
        run: () => onAddComponent(type),
      };
    });

    return [...actions, ...components];
  }, [
    running,
    boxSelectMode,
    theme,
    locale,
    tr,
    onToggleRun,
    onResetSimulation,
    onCameraPreset,
    onOpenSchematic,
    onAddNote,
    onOrganizeWires,
    onToggleBoxSelect,
    onToggleTheme,
    onOpenShortcuts,
    onAddComponent,
  ]);

  const filtered = useMemo(() => filterCommandPaletteEntries(entries, query), [entries, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onWinKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onWinKey, true);
    return () => window.removeEventListener('keydown', onWinKey, true);
  }, [open, onClose]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const itemEl = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    itemEl?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open, filtered.length]);

  if (!open) return null;

  const clampedIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : -1;
  const activeEntry = clampedIndex >= 0 ? filtered[clampedIndex] : null;
  const activeOptionId = activeEntry ? `${listboxId}-opt-${clampedIndex}` : undefined;

  const executeEntry = (entry: ResolvedPaletteEntry) => {
    onClose();
    entry.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('Paleta de Comandos', 'Command Palette')}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (filtered.length > 0) {
              setActiveIndex((i) => (i + 1) % filtered.length);
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (filtered.length > 0) {
              setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length);
            }
          } else if (e.key === 'Enter' && activeEntry) {
            e.preventDefault();
            executeEntry(activeEntry);
          }
        }}
        className="w-full max-w-xl rounded-xl border border-border-strong bg-surface-base shadow-2xl text-text-primary overflow-hidden flex flex-col"
      >
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border-subtle bg-surface-deep">
          <span className="text-accent text-xs font-mono shrink-0" aria-hidden="true">
            ⌘K
          </span>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label={tr('Buscar peça ou comando', 'Search part or command')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(
              'Buscar peças (69) ou comandos rápidos (ex.: resistor, esquemático, organizar)...',
              'Search parts (69) or quick commands (e.g. resistor, schematic, organize)...',
            )}
            className="flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-muted outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-surface-elevated border border-border-strong text-[10px] font-mono text-text-muted">
            Esc
          </kbd>
        </div>

        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label={tr('Resultados da paleta de comandos', 'Command palette results')}
          className="list-none m-0 p-1.5 max-h-[54vh] overflow-y-auto flex flex-col gap-0.5"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-text-muted">
              {tr('Nenhum comando ou peça encontrado.', 'No matching commands or parts found.')}
            </li>
          ) : (
            filtered.map((entry, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <li
                  key={entry.id}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    executeEntry(entry);
                  }}
                  className={cn(
                    'flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg cursor-pointer text-xs border transition-colors',
                    isActive
                      ? 'bg-accent-solid/20 border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-surface-elevated',
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide shrink-0',
                        entry.category === 'action'
                          ? 'bg-sky-900 text-sky-100 border border-sky-700'
                          : 'bg-emerald-900 text-emerald-100 border border-emerald-700',
                      )}
                    >
                      {entry.category === 'action' ? tr('Ação', 'Action') : tr('Peça', 'Part')}
                    </span>
                    <span className="font-medium text-text-primary truncate">{entry.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {entry.subtitle && (
                      <span className="text-[11px] text-text-muted hidden sm:inline">{entry.subtitle}</span>
                    )}
                    {entry.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded bg-surface-elevated border border-border-strong text-[10px] font-mono text-accent">
                        {entry.shortcut}
                      </kbd>
                    )}
                  </div>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between px-3 py-1.5 border-t border-border-subtle bg-surface-deep text-[10.5px] text-text-muted">
          <span>
            {filtered.length} {tr('itens', 'items')}
          </span>
          <span>
            {tr('↑↓ navegar · Enter executar · Esc fechar', '↑↓ navigate · Enter run · Esc close')}
          </span>
        </div>
      </div>
    </div>
  );
}
