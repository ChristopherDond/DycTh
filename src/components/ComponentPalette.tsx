import { COMPONENT_CATALOG, ComponentType } from '../catalog/components';

interface ComponentPaletteProps {
  wireColor: string;
  onWireColorChange: (color: string) => void;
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
  { title: 'Placas (MCU)', types: ['arduino_uno', 'rpi_pico', 'esp32_devkit'] },
  { title: 'Protoboard & Energia', types: ['breadboard', 'resistor', 'battery_5v'] },
  { title: 'Entradas & Sensores', types: ['button', 'potentiometer', 'ldr', 'mpu6050', 'hcsr04', 'ir_sensor'] },
  { title: 'Saídas & Displays', types: ['led', 'neopixel', 'oled_ssd1306', 'relay_5v', 'servo', 'buzzer'] },
  { title: 'Robótica & Drivers', types: ['robot_chassis', 'l298n_module'] },
];

export function ComponentPalette({
  wireColor,
  onWireColorChange,
  onAddComponent,
}: ComponentPaletteProps) {
  return (
    <aside
      style={{
        width: 220,
        height: '100%',
        background: '#0f172a',
        borderRight: '1px solid #1e293b',
        padding: 12,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        overflowY: 'auto',
      }}
    >
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>Peças 3D</div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
          Clique para adicionar na bancada
        </div>
      </div>

      {/* Wire color picker */}
      <div
        style={{
          padding: 8,
          borderRadius: 6,
          background: '#111827',
          border: '1px solid #1e293b',
        }}
      >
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

      {GROUPS.map((g) => (
        <div key={g.title} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            {g.title}
          </div>
          {g.types.map((type) => {
            const def = COMPONENT_CATALOG[type];
            return (
              <button
                key={type}
                title={def.description}
                onClick={() => onAddComponent(type)}
                style={{
                  textAlign: 'left',
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid #1e293b',
                  background: '#1e293b',
                  color: '#e2e8f0',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                + {def.name}
              </button>
            );
          })}
        </div>
      ))}
    </aside>
  );
}
