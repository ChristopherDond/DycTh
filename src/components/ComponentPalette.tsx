import { useMemo, useState } from 'react';
import { COMPONENT_CATALOG, ComponentType, type WireRouteStyle } from '../catalog/components';
import { Button, IconButton, cn } from '../ui';
import { ComponentIcon } from './ComponentIcon';

interface ComponentPaletteProps {
  wireColor: string;
  wireRouteStyle: WireRouteStyle;
  onWireColorChange: (color: string) => void;
  onWireRouteStyleChange: (style: WireRouteStyle) => void;
  onAddComponent: (type: ComponentType) => void;
}

const WIRE_COLORS = [
  { name: 'Vermelho (VCC)', hex: '#ef4444', bg: 'bg-red-500' },
  { name: 'Preto (GND)', hex: '#111827', bg: 'bg-gray-900' },
  { name: 'Azul', hex: '#3b82f6', bg: 'bg-blue-500' },
  { name: 'Verde', hex: '#22c55e', bg: 'bg-green-500' },
  { name: 'Amarelo', hex: '#eab308', bg: 'bg-yellow-500' },
  { name: 'Roxo', hex: '#a855f7', bg: 'bg-purple-500' },
] as const;

const GROUPS: Array<{ title: string; types: ComponentType[] }> = [
  {
    title: 'Placas (MCU & SBC)',
    types: [
      'arduino_uno',
      'arduino_nano',
      'arduino_mega',
      'rpi_pico',
      'rpi_pico_w',
      'esp32_devkit',
      'esp32_s3',
      'rpi_sbc',
    ],
  },
  {
    title: 'Protoboard & Energia',
    types: ['breadboard', 'resistor', 'battery_5v', 'battery_lipo', 'regulator_7805'],
  },
  {
    title: 'Comunicação & Armazenamento',
    types: ['microsd_module', 'nrf24_radio'],
  },
  { title: 'Entradas & Sensores', types: ['button', 'keypad_4x4', 'potentiometer', 'ldr', 'dht22', 'mpu6050', 'hcsr04', 'ir_sensor'] },
  { title: 'Saídas & Displays', types: ['led', 'neopixel', 'oled_ssd1306', 'lcd_16x2', 'relay_5v', 'servo', 'stepper_nema17', 'buzzer'] },
  { title: 'Robótica & Drivers', types: ['robot_chassis', 'robot_arm_3dof', 'l298n_module', 'a4988'] },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function ComponentPalette({
  wireColor,
  wireRouteStyle,
  onWireColorChange,
  onWireRouteStyleChange,
  onAddComponent,
}: ComponentPaletteProps) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const normalizedQuery = normalizeText(query.trim());

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return GROUPS;
    return GROUPS.map((g) => {
      const groupMatch = normalizeText(g.title).includes(normalizedQuery);
      const types = groupMatch
        ? g.types
        : g.types.filter((type) => {
            const def = COMPONENT_CATALOG[type];
            return (
              normalizeText(def.name).includes(normalizedQuery) ||
              normalizeText(def.description).includes(normalizedQuery) ||
              normalizeText(type).includes(normalizedQuery)
            );
          });
      return { ...g, types };
    }).filter((g) => g.types.length > 0);
  }, [normalizedQuery]);

  const toggleGroup = (title: string) => {
    setCollapsed((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  return (
    <aside
      aria-label="Paleta de peças 3D"
      className="w-[224px] h-full bg-surface-base border-r border-border-subtle p-3 box-border flex flex-col gap-2.5 overflow-y-auto"
    >
      <div>
        <div className="text-[13px] font-bold text-text-primary">Peças 3D</div>
        <div className="text-[11px] text-text-muted mt-0.5">
          Clique para adicionar na bancada
        </div>
      </div>

      {/* Search / filter */}
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar peça..."
          aria-label="Buscar peça"
          className="w-full box-border py-1.5 pl-2 pr-6 rounded-md bg-surface-deep border border-border-strong text-text-primary text-xs"
        />
        {query && (
          <IconButton
            variant="ghost"
            size="xs"
            onClick={() => setQuery('')}
            title="Limpar busca"
            aria-label="Limpar busca"
            className="absolute right-1 top-1/2 -translate-y-1/2 text-[13px] text-text-muted px-1 py-0"
          >
            ×
          </IconButton>
        )}
      </div>

      {/* Wire color & routing style picker */}
      <div className="p-2 rounded-md bg-surface-panel border border-border-subtle flex flex-col gap-1.5">
        <div>
          <div className="text-[11px] text-text-muted mb-1.5">Cor do Fio (Jumper 3D)</div>
          <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Cor do fio">
            {WIRE_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                aria-label={c.name}
                aria-pressed={wireColor === c.hex}
                onClick={() => onWireColorChange(c.hex)}
                className={cn(
                  'w-[22px] h-[22px] rounded-full cursor-pointer',
                  c.bg,
                  wireColor === c.hex ? 'border-2 border-text-primary' : 'border border-slate-600',
                )}
              />
            ))}
          </div>
        </div>
        <div className="flex gap-1">
          {(
            [
              ['curved', 'Curvo'],
              ['orthogonal', 'Ortogonal 90°'],
            ] as const
          ).map(([st, lbl]) => (
            <Button
              key={st}
              size="xs"
              aria-pressed={wireRouteStyle === st}
              onClick={() => onWireRouteStyleChange(st)}
              className={cn(
                'flex-1 text-[10.5px]',
                wireRouteStyle === st && 'border-accent bg-sky-700 text-text-primary',
              )}
            >
              {lbl}
            </Button>
          ))}
        </div>
      </div>

      {filteredGroups.length === 0 ? (
        <div className="text-xs text-text-muted text-center py-3 px-1">
          Nenhuma peça encontrada.
        </div>
      ) : (
        filteredGroups.map((g) => {
          const isCollapsed = !normalizedQuery && Boolean(collapsed[g.title]);
          return (
            <div key={g.title} className="flex flex-col gap-1">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(g.title)}
                className="flex justify-between items-center bg-transparent border-0 py-0.5 text-[11px] font-semibold text-text-muted uppercase cursor-pointer text-left"
              >
                <span>
                  {isCollapsed ? '▸' : '▾'} {g.title}
                </span>
                <span className="text-[10px] text-text-muted">{g.types.length}</span>
              </button>
              {!isCollapsed &&
                g.types.map((type) => {
                  const def = COMPONENT_CATALOG[type];
                  return (
                    <button
                      key={type}
                      type="button"
                      title={def.description}
                      onClick={() => onAddComponent(type)}
                      className="flex items-center gap-1.5 text-left px-2 py-1.5 rounded-md border border-border-subtle bg-surface-elevated hover:bg-slate-700/70 text-slate-200 text-[11.5px] cursor-pointer"
                    >
                      <ComponentIcon type={type} />
                      <span className="truncate">{def.name}</span>
                    </button>
                  );
                })}
            </div>
          );
        })
      )}
    </aside>
  );
}
