import { useMemo, useState } from 'react';
import { COMPONENT_CATALOG, ComponentType, type WireRouteStyle } from '../catalog/components';
import { useI18n } from '../i18n';
import { getComponentDescription, getComponentName } from '../i18n/content';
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
  { namePt: 'Vermelho (VCC)', nameEn: 'Red (VCC)', hex: '#ef4444', bg: 'bg-red-500' },
  { namePt: 'Preto (GND)', nameEn: 'Black (GND)', hex: '#111827', bg: 'bg-gray-900' },
  { namePt: 'Azul', nameEn: 'Blue', hex: '#3b82f6', bg: 'bg-blue-500' },
  { namePt: 'Verde', nameEn: 'Green', hex: '#22c55e', bg: 'bg-green-500' },
  { namePt: 'Amarelo', nameEn: 'Yellow', hex: '#eab308', bg: 'bg-yellow-500' },
  { namePt: 'Roxo', nameEn: 'Purple', hex: '#a855f7', bg: 'bg-purple-500' },
] as const;

const GROUPS: Array<{ id: string; titlePt: string; titleEn: string; types: ComponentType[] }> = [
  {
    id: 'boards',
    titlePt: 'Placas (MCU & SBC)',
    titleEn: 'Boards (MCU & SBC)',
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
    id: 'power',
    titlePt: 'Protoboard & Energia',
    titleEn: 'Breadboard & Power',
    types: ['breadboard', 'resistor', 'capacitor', 'battery_5v', 'battery_lipo', 'regulator_7805', 'regulator_ams1117'],
  },
  {
    id: 'comms',
    titlePt: 'Comunicação & Armazenamento',
    titleEn: 'Comms & Storage',
    types: ['microsd_module', 'nrf24_radio', 'rfid_mfrc522'],
  },
  {
    id: 'inputs',
    titlePt: 'Entradas & Sensores',
    titleEn: 'Inputs & Sensors',
    types: [
      'button',
      'keypad_4x4',
      'potentiometer',
      'joystick',
      'rotary_encoder',
      'dip_switch_8',
      'ldr',
      'dht22',
      'dht11',
      'ds18b20',
      'bme280',
      'pir_sensor',
      'mq2_gas',
      'soil_moisture',
      'hx711_loadcell',
      'mpu6050',
      'hcsr04',
      'ir_sensor',
    ],
  },
  {
    id: 'outputs',
    titlePt: 'Saídas & Displays',
    titleEn: 'Outputs & Displays',
    types: [
      'led',
      'neopixel',
      'max7219_matrix',
      'seven_seg_1',
      'seven_seg_4',
      'tm1637_display',
      'oled_ssd1306',
      'lcd_16x2',
      'lcd_20x4',
      'tft_ili9341',
      'relay_5v',
      'relay_2ch',
      'servo',
      'stepper_nema17',
      'buzzer',
    ],
  },
  {
    id: 'robotics',
    titlePt: 'Robótica & Drivers',
    titleEn: 'Robotics & Drivers',
    types: ['robot_chassis', 'robot_arm_3dof', 'l298n_module', 'tb6612fng', 'dc_motor', 'a4988'],
  },
  {
    id: 'electronics',
    titlePt: 'Eletrônica Digital & Analógica',
    titleEn: 'Digital & Analog ICs',
    types: [
      'ic_74hc595',
      'ic_74hc165',
      'ic_74hc00',
      'ic_74hc04',
      'ic_74hc08',
      'ic_74hc32',
      'ic_74hc86',
      'ic_555',
      'opamp_lm358',
      'transistor_npn',
      'transistor_pnp',
      'mosfet_n',
    ],
  },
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
  const { locale, tr } = useI18n();
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const normalizedQuery = normalizeText(query.trim());

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return GROUPS;
    return GROUPS.map((g) => {
      const groupMatch =
        normalizeText(g.titlePt).includes(normalizedQuery) ||
        normalizeText(g.titleEn).includes(normalizedQuery);
      const types = groupMatch
        ? g.types
        : g.types.filter((type) => {
            const def = COMPONENT_CATALOG[type];
            const locName = getComponentName(type, locale);
            const locDesc = getComponentDescription(type, locale);
            return (
              normalizeText(locName).includes(normalizedQuery) ||
              normalizeText(locDesc).includes(normalizedQuery) ||
              normalizeText(def.name).includes(normalizedQuery) ||
              normalizeText(type).includes(normalizedQuery)
            );
          });
      return { ...g, types };
    }).filter((g) => g.types.length > 0);
  }, [normalizedQuery, locale]);

  const toggleGroup = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <aside
      aria-label={tr('Paleta de peças 3D', '3D parts palette')}
      className="w-[224px] h-full bg-surface-base border-r border-border-subtle p-3 box-border flex flex-col gap-2.5 overflow-y-auto"
    >
      <div>
        <div className="text-[13px] font-bold text-text-primary">{tr('Peças 3D', '3D Parts')}</div>
        <div className="text-[11px] text-text-muted mt-0.5">
          {tr('Clique para adicionar na bancada', 'Click to add to workbench')}
        </div>
      </div>

      {/* Search / filter */}
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr('Buscar peça...', 'Search part...')}
          aria-label={tr('Buscar peça', 'Search part')}
          className="w-full box-border py-1.5 pl-2 pr-6 rounded-md bg-surface-deep border border-border-strong text-text-primary text-xs"
        />
        {query && (
          <IconButton
            variant="ghost"
            size="xs"
            onClick={() => setQuery('')}
            title={tr('Limpar busca', 'Clear search')}
            aria-label={tr('Limpar busca', 'Clear search')}
            className="absolute right-1 top-1/2 -translate-y-1/2 text-[13px] text-text-muted px-1 py-0"
          >
            ×
          </IconButton>
        )}
      </div>

      {/* Wire color & routing style picker */}
      <div className="p-2 rounded-md bg-surface-panel border border-border-subtle flex flex-col gap-1.5">
        <div>
          <div className="text-[11px] text-text-muted mb-1.5">
            {tr('Cor do Fio (Jumper 3D)', 'Wire Color (3D Jumper)')}
          </div>
          <div className="flex gap-1.5 flex-wrap" role="group" aria-label={tr('Cor do fio', 'Wire color')}>
            {WIRE_COLORS.map((c) => {
              const label = tr(c.namePt, c.nameEn);
              return (
                <button
                  key={c.hex}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={wireColor === c.hex}
                  onClick={() => onWireColorChange(c.hex)}
                  className={cn(
                    'w-[22px] h-[22px] rounded-full cursor-pointer',
                    c.bg,
                    wireColor === c.hex ? 'border-2 border-text-primary' : 'border border-slate-600',
                  )}
                />
              );
            })}
          </div>
        </div>
        <div className="flex gap-1">
          {(
            [
              ['curved', tr('Curvo', 'Curved')],
              ['orthogonal', tr('Ortogonal 90°', 'Orthogonal 90°')],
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
          {tr('Nenhuma peça encontrada.', 'No parts found.')}
        </div>
      ) : (
        filteredGroups.map((g) => {
          const isCollapsed = !normalizedQuery && Boolean(collapsed[g.id]);
          const groupTitle = tr(g.titlePt, g.titleEn);
          return (
            <div key={g.id} className="flex flex-col gap-1">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(g.id)}
                className="flex justify-between items-center bg-transparent border-0 py-0.5 text-[11px] font-semibold text-text-muted uppercase cursor-pointer text-left"
              >
                <span>
                  {isCollapsed ? '▸' : '▾'} {groupTitle}
                </span>
                <span className="text-[10px] text-text-muted">{g.types.length}</span>
              </button>
              {!isCollapsed &&
                g.types.map((type) => {
                  const name = getComponentName(type, locale);
                  const desc = getComponentDescription(type, locale);
                  return (
                    <button
                      key={type}
                      type="button"
                      title={desc}
                      onClick={() => onAddComponent(type)}
                      className="flex items-center gap-1.5 text-left px-2 py-1.5 rounded-md border border-border-subtle bg-surface-elevated hover:bg-slate-700/70 text-slate-200 text-[11.5px] cursor-pointer"
                    >
                      <ComponentIcon type={type} />
                      <span className="truncate">{name}</span>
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
