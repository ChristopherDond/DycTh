import { useMemo, useState } from 'react';
import { COMPONENT_CATALOG, ComponentType, type WireRouteStyle } from '../catalog/components';
import { ComponentIcon } from './ComponentIcon';

interface ComponentPaletteProps {
  wireColor: string;
  wireRouteStyle: WireRouteStyle;
  onWireColorChange: (color: string) => void;
  onWireRouteStyleChange: (style: WireRouteStyle) => void;
  onAddComponent: (type: ComponentType) => void;
}

const WIRE_COLORS = [
  { name: 'Vermelho (VCC)', hex: '#ef4444' },
  { name: 'Preto (GND)', hex: '#111827' },
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Verde', hex: '#22c55e' },
  { name: 'Amarelo', hex: '#eab308' },
  { name: 'Roxo', hex: '#a855f7' },
];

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
      style={{
        width: 224,
        height: '100%',
        background: '#0f172a',
        borderRight: '1px solid #1e293b',
        padding: 12,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        overflowY: 'auto',
      }}
    >
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>Peças 3D</div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
          Clique para adicionar na bancada
        </div>
      </div>

      {/* Search / filter */}
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar peça..."
          aria-label="Buscar peça"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '6px 24px 6px 8px',
            borderRadius: 6,
            background: '#020617',
            border: '1px solid #334155',
            color: '#f8fafc',
            fontSize: 12,
          }}
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            title="Limpar busca"
            style={{
              position: 'absolute',
              right: 4,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              fontSize: 13,
              padding: '0 4px',
            }}
          >
            ×
          </button>
        )}
      </div>

      {/* Wire color & routing style picker */}
      <div
        style={{
          padding: 8,
          borderRadius: 6,
          background: '#111827',
          border: '1px solid #1e293b',
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>Cor do Fio (Jumper 3D)</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {WIRE_COLORS.map((c) => (
              <button
                key={c.hex}
                title={c.name}
                onClick={() => onWireColorChange(c.hex)}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: c.hex,
                  border: wireColor === c.hex ? '2px solid #f8fafc' : '1px solid #475569',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {(
            [
              ['curved', 'Curvo'],
              ['orthogonal', 'Ortogonal 90°'],
            ] as const
          ).map(([st, lbl]) => (
            <button
              key={st}
              onClick={() => onWireRouteStyleChange(st)}
              style={{
                flex: 1,
                padding: '3px 5px',
                borderRadius: 4,
                border: `1px solid ${wireRouteStyle === st ? '#38bdf8' : '#334155'}`,
                background: wireRouteStyle === st ? '#0369a1' : '#1e293b',
                color: '#f8fafc',
                fontSize: 10.5,
                cursor: 'pointer',
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {filteredGroups.length === 0 ? (
        <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center', padding: '12px 4px' }}>
          Nenhuma peça encontrada.
        </div>
      ) : (
        filteredGroups.map((g) => {
          const isCollapsed = !normalizedQuery && Boolean(collapsed[g.title]);
          return (
            <div key={g.title} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <button
                onClick={() => toggleGroup(g.title)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: 'transparent',
                  border: 'none',
                  padding: '2px 0',
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#94a3b8',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span>
                  {isCollapsed ? '▸' : '▾'} {g.title}
                </span>
                <span style={{ fontSize: 10, color: '#475569' }}>{g.types.length}</span>
              </button>
              {!isCollapsed &&
                g.types.map((type) => {
                  const def = COMPONENT_CATALOG[type];
                  return (
                    <button
                      key={type}
                      title={def.description}
                      onClick={() => onAddComponent(type)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        textAlign: 'left',
                        padding: '5px 7px',
                        borderRadius: 6,
                        border: '1px solid #1e293b',
                        background: '#1e293b',
                        color: '#e2e8f0',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      <ComponentIcon type={type} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {def.name}
                      </span>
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
