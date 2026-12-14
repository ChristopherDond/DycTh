import type { ComponentType } from '../catalog/components';

/**
 * Crisp inline SVG miniature icons for every component in the 3D workbench palette.
 */
export function ComponentIcon({ type }: { type: ComponentType }) {
  const s = { width: 28, height: 20, flexShrink: 0 } as const;

  switch (type) {
    case 'arduino_uno':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="2" width="24" height="16" rx="2" fill="#00748f" stroke="#38bdf8" strokeWidth="0.8" />
          <rect x="1" y="4" width="5" height="5" rx="0.5" fill="#cbd5e1" />
          <rect x="1" y="12" width="4.5" height="3.5" rx="0.5" fill="#0f172a" />
          <rect x="11" y="8" width="11" height="4.5" rx="0.6" fill="#0f172a" />
          <rect x="7" y="2.5" width="16" height="1.8" fill="#1e293b" />
          <rect x="8" y="15.7" width="15" height="1.8" fill="#1e293b" />
        </svg>
      );
    case 'arduino_nano':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="5" width="24" height="10" rx="1.5" fill="#00748f" stroke="#38bdf8" strokeWidth="0.8" />
          <rect x="1" y="7.5" width="4" height="5" rx="0.5" fill="#cbd5e1" />
          <rect x="12" y="7.5" width="4.5" height="4.5" transform="rotate(45 14.2 9.8)" fill="#0f172a" />
          <line x1="6" y1="6.3" x2="24" y2="6.3" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="1.5 1" />
          <line x1="6" y1="13.7" x2="24" y2="13.7" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="1.5 1" />
        </svg>
      );
    case 'arduino_mega':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="1" y="2" width="26" height="16" rx="1.8" fill="#005f7a" stroke="#38bdf8" strokeWidth="0.8" />
          <rect x="0.5" y="4" width="4.5" height="4.5" fill="#cbd5e1" />
          <rect x="0.5" y="12" width="4" height="3.5" fill="#0f172a" />
          <rect x="11" y="7" width="6" height="6" rx="0.6" fill="#0f172a" />
          <rect x="22.5" y="4" width="3.5" height="12" fill="#0f172a" />
          <rect x="6" y="2.4" width="15" height="1.6" fill="#1e293b" />
          <rect x="6" y="16" width="15" height="1.6" fill="#1e293b" />
        </svg>
      );
    case 'rpi_pico':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="5" width="24" height="10" rx="1.5" fill="#15803d" stroke="#4ade80" strokeWidth="0.8" />
          <rect x="1" y="7.5" width="3.5" height="5" fill="#cbd5e1" />
          <rect x="12" y="7.5" width="4.5" height="5" rx="0.5" fill="#0f172a" />
          <circle cx="8" cy="10" r="1.4" fill="#f8fafc" />
          <line x1="5" y1="6.3" x2="24" y2="6.3" stroke="#fbbf24" strokeWidth="1.1" strokeDasharray="1.3 1" />
          <line x1="5" y1="13.7" x2="24" y2="13.7" stroke="#fbbf24" strokeWidth="1.1" strokeDasharray="1.3 1" />
        </svg>
      );
    case 'rpi_pico_w':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="5" width="24" height="10" rx="1.5" fill="#15803d" stroke="#4ade80" strokeWidth="0.8" />
          <rect x="1" y="7.5" width="3.5" height="5" fill="#cbd5e1" />
          <rect x="10" y="7.5" width="4" height="5" fill="#0f172a" />
          <rect x="16" y="6.8" width="5.5" height="6.4" rx="0.6" fill="#cbd5e1" />
          <polygon points="22.5,10 25.5,7 25.5,13" fill="#f59e0b" />
        </svg>
      );
    case 'esp32_devkit':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="4" width="24" height="12" rx="1.5" fill="#111827" stroke="#64748b" strokeWidth="0.8" />
          <rect x="1" y="7.5" width="3.5" height="5" fill="#cbd5e1" />
          <rect x="14" y="5.5" width="8.5" height="9" rx="0.8" fill="#cbd5e1" />
          <rect x="23" y="6" width="2.2" height="8" fill="#f59e0b" />
          <circle cx="7.5" cy="12" r="1.1" fill="#38bdf8" />
        </svg>
      );
    case 'esp32_s3':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="4" width="24" height="12" rx="1.5" fill="#0f172a" stroke="#a855f7" strokeWidth="0.8" />
          <rect x="1" y="5.5" width="3.5" height="3.5" rx="0.6" fill="#cbd5e1" />
          <rect x="1" y="11" width="3.5" height="3.5" rx="0.6" fill="#cbd5e1" />
          <rect x="14" y="5.5" width="8.5" height="9" rx="0.8" fill="#e2e8f0" />
          <rect x="23" y="6" width="2.2" height="8" fill="#f59e0b" />
          <circle cx="9.5" cy="10" r="1.4" fill="#c084fc" />
        </svg>
      );
    case 'rpi_sbc':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="2" width="24" height="16" rx="2" fill="#15803d" stroke="#4ade80" strokeWidth="0.8" />
          <rect x="4" y="3" width="14" height="2.4" fill="#0f172a" />
          <line x1="4.8" y1="4.2" x2="17.2" y2="4.2" stroke="#fbbf24" strokeWidth="1" strokeDasharray="1.2 1" />
          <rect x="8" y="8" width="6" height="6" rx="0.6" fill="#cbd5e1" />
          <rect x="21" y="3" width="5.5" height="4.5" fill="#cbd5e1" />
          <rect x="21" y="8.5" width="5.5" height="3.8" fill="#e2e8f0" />
          <rect x="21" y="13.2" width="5.5" height="3.8" fill="#e2e8f0" />
        </svg>
      );
    case 'breadboard':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="3" width="24" height="14" rx="1.5" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="0.8" />
          <line x1="4" y1="5" x2="24" y2="5" stroke="#ef4444" strokeWidth="0.9" />
          <line x1="4" y1="15" x2="24" y2="15" stroke="#3b82f6" strokeWidth="0.9" />
          <line x1="4" y1="10" x2="24" y2="10" stroke="#cbd5e1" strokeWidth="1.4" />
          <line x1="5" y1="7.5" x2="23" y2="7.5" stroke="#334155" strokeWidth="1.2" strokeDasharray="1.2 1.8" />
          <line x1="5" y1="12.5" x2="23" y2="12.5" stroke="#334155" strokeWidth="1.2" strokeDasharray="1.2 1.8" />
        </svg>
      );
    case 'led':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <line x1="11.5" y1="13" x2="11.5" y2="19" stroke="#cbd5e1" strokeWidth="1.4" />
          <line x1="16.5" y1="13" x2="16.5" y2="18" stroke="#cbd5e1" strokeWidth="1.4" />
          <path d="M9,12 V7 A5,5 0 0,1 19,7 V12 Z" fill="#ef4444" stroke="#fca5a5" strokeWidth="0.8" />
          <rect x="8" y="11.5" width="12" height="2" rx="0.6" fill="#dc2626" />
        </svg>
      );
    case 'resistor':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <line x1="2" y1="10" x2="26" y2="10" stroke="#cbd5e1" strokeWidth="1.6" />
          <rect x="7" y="6.5" width="14" height="7" rx="3" fill="#f5deb3" stroke="#d4a373" strokeWidth="0.8" />
          <rect x="9.5" y="6.8" width="1.8" height="6.4" fill="#dc2626" />
          <rect x="12.5" y="6.8" width="1.8" height="6.4" fill="#dc2626" />
          <rect x="15.5" y="6.8" width="1.8" height="6.4" fill="#78350f" />
          <rect x="18.2" y="6.8" width="1.4" height="6.4" fill="#eab308" />
        </svg>
      );
    case 'button':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="7" y="3" width="14" height="14" rx="2" fill="#334155" stroke="#94a3b8" strokeWidth="0.9" />
          <circle cx="14" cy="10" r="4.2" fill="#dc2626" stroke="#fca5a5" strokeWidth="0.8" />
          <circle cx="9.2" cy="5.2" r="0.8" fill="#cbd5e1" />
          <circle cx="18.8" cy="5.2" r="0.8" fill="#cbd5e1" />
          <circle cx="9.2" cy="14.8" r="0.8" fill="#cbd5e1" />
          <circle cx="18.8" cy="14.8" r="0.8" fill="#cbd5e1" />
        </svg>
      );
    case 'potentiometer':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="7" y="3" width="14" height="13" rx="2" fill="#0284c7" />
          <circle cx="14" cy="9.5" r="5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="14" y1="9.5" x2="17" y2="6.5" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="10" y1="16" x2="10" y2="19" stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1="14" y1="16" x2="14" y2="19" stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1="18" y1="16" x2="18" y2="19" stroke="#cbd5e1" strokeWidth="1.2" />
        </svg>
      );
    case 'buzzer':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <circle cx="14" cy="10" r="7.5" fill="#111827" stroke="#64748b" strokeWidth="1" />
          <circle cx="14" cy="10" r="2.2" fill="#cbd5e1" />
          <path d="M18,5.5 A4,4 0 0,1 18,14.5" fill="none" stroke="#c084fc" strokeWidth="1" />
        </svg>
      );
    case 'servo':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="5" y="5" width="14" height="11" rx="1.4" fill="#0284c7" stroke="#38bdf8" strokeWidth="0.8" />
          <circle cx="15" cy="9.5" r="3" fill="#f8fafc" />
          <rect x="14.5" y="8.2" width="10" height="2.6" rx="1.2" fill="#f8fafc" />
        </svg>
      );
    case 'hcsr04':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="3" width="24" height="13" rx="1.5" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="0.8" />
          <circle cx="8.5" cy="9.5" r="4.6" fill="#cbd5e1" stroke="#475569" strokeWidth="0.9" />
          <circle cx="8.5" cy="9.5" r="2.6" fill="#1e293b" />
          <circle cx="19.5" cy="9.5" r="4.6" fill="#cbd5e1" stroke="#475569" strokeWidth="0.9" />
          <circle cx="19.5" cy="9.5" r="2.6" fill="#1e293b" />
          <rect x="11" y="16" width="6" height="2.5" fill="#fbbf24" />
        </svg>
      );
    case 'ir_sensor':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="5" y="4" width="18" height="12" rx="1.4" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="0.8" />
          <circle cx="21" cy="7.5" r="2.2" fill="#0f172a" stroke="#64748b" strokeWidth="0.7" />
          <circle cx="21" cy="12.5" r="2.2" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.7" />
          <rect x="8" y="7" width="6" height="6" rx="0.8" fill="#0284c7" />
        </svg>
      );
    case 'oled_ssd1306':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="2" width="20" height="16" rx="1.5" fill="#0369a1" />
          <rect x="6" y="5" width="16" height="10" rx="1" fill="#020617" />
          <line x1="8" y1="7.5" x2="18" y2="7.5" stroke="#facc15" strokeWidth="1.2" />
          <line x1="8" y1="10.5" x2="20" y2="10.5" stroke="#38bdf8" strokeWidth="1.2" />
          <line x1="8" y1="13" x2="15" y2="13" stroke="#38bdf8" strokeWidth="1.2" />
        </svg>
      );
    case 'mpu6050':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="4" width="20" height="12" rx="1.5" fill="#0284c7" stroke="#38bdf8" strokeWidth="0.8" />
          <rect x="11" y="7" width="6" height="6" rx="0.6" fill="#0f172a" />
          <path d="M6,10 H10 M8,8 V12" stroke="#f8fafc" strokeWidth="1" />
        </svg>
      );
    case 'ldr':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <circle cx="14" cy="10" r="6.5" fill="#d97706" stroke="#fde047" strokeWidth="0.9" />
          <path d="M9.5,8 L18.5,8 L9.5,10 L18.5,10 L9.5,12 L18.5,12" fill="none" stroke="#fef3c7" strokeWidth="1" />
        </svg>
      );
    case 'neopixel':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <circle cx="14" cy="10" r="7.5" fill="none" stroke="#1e293b" strokeWidth="3.5" />
          {['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899'].map((col, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <circle key={i} cx={14 + Math.cos(a) * 6.8} cy={10 + Math.sin(a) * 6.8} r="1.4" fill={col} />;
          })}
        </svg>
      );
    case 'relay_5v':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="3" y="3" width="22" height="14" rx="1.4" fill="#1d4ed8" />
          <rect x="6" y="4.5" width="11" height="11" rx="1" fill="#0284c7" stroke="#7dd3fc" strokeWidth="0.7" />
          <rect x="19" y="4.5" width="4.5" height="11" rx="0.6" fill="#15803d" />
        </svg>
      );
    case 'l298n_module':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="2" width="20" height="16" rx="1.5" fill="#dc2626" />
          <rect x="9.5" y="4" width="9" height="9" fill="#0f172a" />
          <rect x="4.5" y="6" width="3.5" height="7" fill="#1d4ed8" />
          <rect x="20" y="6" width="3.5" height="7" fill="#1d4ed8" />
        </svg>
      );
    case 'microsd_module':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="3" width="20" height="14" rx="1.5" fill="#1d4ed8" />
          <rect x="8" y="4.5" width="12" height="10" rx="0.8" fill="#e2e8f0" />
          <rect x="10" y="2" width="8" height="3" fill="#0f172a" />
        </svg>
      );
    case 'nrf24_radio':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="4" width="24" height="12" rx="1.2" fill="#0f172a" stroke="#475569" strokeWidth="0.8" />
          <rect x="7" y="7" width="6" height="6" fill="#334155" />
          <path d="M18,6 H23 V8 H18 V10 H23 V12 H18 V14 H23" fill="none" stroke="#f59e0b" strokeWidth="1.2" />
        </svg>
      );
    case 'battery_5v':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="4" width="18" height="12" rx="2" fill="#1e293b" stroke="#64748b" strokeWidth="0.9" />
          <rect x="22" y="7.5" width="2.5" height="5" rx="0.5" fill="#cbd5e1" />
          <text x="8" y="13" fill="#22c55e" fontSize="7.5" fontWeight="bold" fontFamily="monospace">5V</text>
        </svg>
      );
    case 'battery_lipo':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="3" y="4" width="22" height="12" rx="2" fill="#334155" stroke="#eab308" strokeWidth="1" />
          <rect x="6" y="7.5" width="16" height="5" fill="#eab308" />
          <text x="7.5" y="12" fill="#0f172a" fontSize="5.8" fontWeight="bold" fontFamily="monospace">LiPo</text>
        </svg>
      );
    case 'regulator_7805':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="9" y="2" width="10" height="5" fill="#cbd5e1" />
          <circle cx="14" cy="4.2" r="1.3" fill="#0f172a" />
          <rect x="9" y="7" width="10" height="7" rx="0.8" fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
          <line x1="11" y1="14" x2="11" y2="19" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="14" y1="14" x2="14" y2="19" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="17" y1="14" x2="17" y2="19" stroke="#cbd5e1" strokeWidth="1.3" />
        </svg>
      );
    case 'stepper_nema17':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="6" y="2" width="16" height="16" rx="2" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1" />
          <circle cx="14" cy="10" r="5" fill="#94a3b8" />
          <circle cx="14" cy="10" r="2" fill="#e2e8f0" />
          <line x1="14" y1="10" x2="19" y2="10" stroke="#f97316" strokeWidth="1.5" />
        </svg>
      );
    case 'a4988':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="6" y="3" width="16" height="14" rx="1.2" fill="#dc2626" />
          <rect x="10" y="6" width="8" height="8" rx="0.8" fill="#cbd5e1" />
          <circle cx="14" cy="4.8" r="1.1" fill="#f8fafc" />
        </svg>
      );
    case 'dht22':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="7" y="2" width="14" height="14" rx="1.6" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.8" />
          <rect x="9.5" y="4.5" width="9" height="8" fill="#cbd5e1" stroke="#475569" strokeWidth="0.6" strokeDasharray="2 1" />
          <line x1="11" y1="16" x2="11" y2="19.5" stroke="#cbd5e1" strokeWidth="1.1" />
          <line x1="14" y1="16" x2="14" y2="19.5" stroke="#cbd5e1" strokeWidth="1.1" />
          <line x1="17" y1="16" x2="17" y2="19.5" stroke="#cbd5e1" strokeWidth="1.1" />
        </svg>
      );
    case 'lcd_16x2':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="1.5" y="3" width="25" height="14" rx="1.5" fill="#15803d" />
          <rect x="3.5" y="5" width="21" height="10" rx="0.8" fill="#0f172a" />
          <rect x="4.8" y="6.2" width="18.4" height="7.6" fill="#84cc16" />
          <line x1="6.5" y1="8.8" x2="19" y2="8.8" stroke="#0f172a" strokeWidth="1.2" />
          <line x1="6.5" y1="11.5" x2="15" y2="11.5" stroke="#0f172a" strokeWidth="1.2" />
        </svg>
      );
    case 'keypad_4x4':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="5" y="1.5" width="18" height="17" rx="1.5" fill="#1e293b" stroke="#475569" strokeWidth="0.8" />
          {[0, 1, 2, 3].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <rect
                key={`${r}-${c}`}
                x={6.8 + c * 3.8}
                y={3 + r * 3.8}
                width="2.8"
                height="2.8"
                rx="0.4"
                fill={c === 3 ? '#dc2626' : '#2563eb'}
              />
            )),
          )}
        </svg>
      );
    case 'robot_arm_3dof':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="5" y="15" width="10" height="3.5" rx="1" fill="#334155" />
          <line x1="10" y1="15" x2="14" y2="7" stroke="#f59e0b" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="14" y1="7" x2="21" y2="9" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M21,7 L25,5.5 M21,11 L25,12.5" stroke="#e2e8f0" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'robot_chassis':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="7" y="4" width="14" height="12" rx="2" fill="#334155" stroke="#64748b" strokeWidth="0.8" />
          <rect x="3" y="5.5" width="3.5" height="9" rx="1" fill="#eab308" stroke="#0f172a" strokeWidth="0.8" />
          <rect x="21.5" y="5.5" width="3.5" height="9" rx="1" fill="#eab308" stroke="#0f172a" strokeWidth="0.8" />
          <rect x="11" y="7" width="6" height="5" rx="0.6" fill="#dc2626" />
        </svg>
      );
    case 'max7219_matrix':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="6" y="2" width="16" height="16" rx="1.2" fill="#1e293b" stroke="#64748b" strokeWidth="0.8" />
          {[0, 1, 2, 3].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <circle key={`${r}-${c}`} cx={9 + c * 3.3} cy={5 + r * 3.3} r="1" fill={r === c || r + c === 3 ? '#ef4444' : '#450a0a'} />
            )),
          )}
        </svg>
      );
    case 'seven_seg_1':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="8" y="2" width="12" height="16" rx="1.2" fill="#0f172a" stroke="#64748b" strokeWidth="0.8" />
          <path d="M11 4.5 H17 M11 10 H17 M11 15.5 H17 M11 4.5 V10 M17 4.5 V15.5 M11 10 V15.5" stroke="#ef4444" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'seven_seg_4':
    case 'tm1637_display':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="4" width="24" height="12" rx="1.2" fill={type === 'tm1637_display' ? '#1e3a8a' : '#0f172a'} stroke="#64748b" strokeWidth="0.8" />
          <rect x="4" y="6" width="20" height="8" rx="0.6" fill="#0f172a" />
          {[6, 10.5, 16, 20.5].map((x) => (
            <rect key={x} x={x} y="7.5" width="2.4" height="5" fill="none" stroke="#ef4444" strokeWidth="0.9" />
          ))}
          <circle cx="14.5" cy="9" r="0.6" fill="#ef4444" />
          <circle cx="14.5" cy="11" r="0.6" fill="#ef4444" />
        </svg>
      );
    case 'lcd_20x4':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="1.5" y="2" width="25" height="16" rx="1.5" fill="#15803d" stroke="#4ade80" strokeWidth="0.8" />
          <rect x="3.5" y="4" width="21" height="12" rx="0.8" fill="#84cc16" />
          {[6, 8.5, 11, 13.5].map((y) => (
            <line key={y} x1="5" y1={y} x2="22" y2={y} stroke="#14532d" strokeWidth="1" />
          ))}
        </svg>
      );
    case 'tft_ili9341':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="2" width="24" height="16" rx="1.5" fill="#dc2626" stroke="#f87171" strokeWidth="0.8" />
          <rect x="4.5" y="4" width="19" height="12" rx="0.8" fill="#0f172a" />
          <rect x="6" y="5.5" width="5" height="9" fill="#38bdf8" />
          <rect x="11.5" y="5.5" width="5" height="9" fill="#22c55e" />
          <rect x="17" y="5.5" width="5" height="9" fill="#f59e0b" />
        </svg>
      );
    case 'dht11':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="7" y="2.5" width="14" height="12.5" rx="1.2" fill="#0284c7" stroke="#38bdf8" strokeWidth="0.8" />
          <path d="M10 5 V12 M14 5 V12 M18 5 V12 M9 7.5 H19 M9 10.5 H19" stroke="#e0f2fe" strokeWidth="0.7" />
          <line x1="11" y1="15" x2="11" y2="18.5" stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1="14" y1="15" x2="14" y2="18.5" stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1="17" y1="15" x2="17" y2="18.5" stroke="#cbd5e1" strokeWidth="1.2" />
        </svg>
      );
    case 'ds18b20':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <path d="M9 11 V6 A5 4 0 0 1 19 6 V11 Z" fill="#1e293b" stroke="#64748b" strokeWidth="0.8" />
          <line x1="10.5" y1="11" x2="10.5" y2="18" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="14" y1="11" x2="14" y2="18" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="17.5" y1="11" x2="17.5" y2="18" stroke="#cbd5e1" strokeWidth="1.3" />
        </svg>
      );
    case 'bme280':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="6" y="3" width="16" height="14" rx="1.5" fill="#6d28d9" stroke="#a78bfa" strokeWidth="0.8" />
          <rect x="11" y="7" width="6" height="6" rx="0.6" fill="#cbd5e1" />
          <circle cx="14" cy="10" r="1" fill="#0f172a" />
        </svg>
      );
    case 'pir_sensor':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="4" width="20" height="12" rx="1.5" fill="#15803d" stroke="#4ade80" strokeWidth="0.8" />
          <circle cx="14" cy="10" r="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.8" />
          <circle cx="14" cy="10" r="3" fill="none" stroke="#94a3b8" strokeWidth="0.6" />
        </svg>
      );
    case 'mq2_gas':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="3" y="4" width="22" height="12" rx="1.5" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="0.8" />
          <circle cx="11" cy="10" r="5" fill="#cbd5e1" stroke="#475569" strokeWidth="0.8" />
          <circle cx="11" cy="10" r="2.8" fill="#64748b" />
          <rect x="18" y="7" width="4.5" height="6" fill="#0ea5e9" />
        </svg>
      );
    case 'soil_moisture':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <path d="M5 4 H23 V10 L19 17 H16 V11 H12 V17 H9 L5 10 Z" fill="#1e293b" stroke="#f59e0b" strokeWidth="0.9" />
          <line x1="8" y1="11" x2="8" y2="15" stroke="#fbbf24" strokeWidth="1.2" />
          <line x1="20" y1="11" x2="20" y2="15" stroke="#fbbf24" strokeWidth="1.2" />
        </svg>
      );
    case 'rfid_mfrc522':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="3" y="2" width="22" height="16" rx="1.5" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="0.8" />
          <rect x="6" y="4.5" width="16" height="11" rx="1" fill="none" stroke="#e2e8f0" strokeWidth="1.1" />
          <path d="M12 10 A2 2 0 0 1 16 10 M10.5 10 A3.5 3.5 0 0 1 17.5 10" fill="none" stroke="#93c5fd" strokeWidth="0.9" />
        </svg>
      );
    case 'hx711_loadcell':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="7" width="24" height="6" rx="1" fill="#cbd5e1" stroke="#64748b" strokeWidth="0.8" />
          <circle cx="12" cy="10" r="1.5" fill="#0f172a" />
          <circle cx="16" cy="10" r="1.5" fill="#0f172a" />
          <rect x="2" y="2" width="10" height="4" rx="0.6" fill="#15803d" />
        </svg>
      );
    case 'joystick':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="3" width="20" height="14" rx="1.5" fill="#1e293b" stroke="#64748b" strokeWidth="0.8" />
          <circle cx="14" cy="10" r="5.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.9" />
          <circle cx="14" cy="10" r="2.2" fill="#475569" />
        </svg>
      );
    case 'rotary_encoder':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="5" y="3" width="18" height="14" rx="1.5" fill="#1e293b" stroke="#64748b" strokeWidth="0.8" />
          <circle cx="14" cy="10" r="5" fill="#cbd5e1" stroke="#475569" strokeWidth="0.8" />
          <line x1="14" y1="10" x2="14" y2="5.5" stroke="#0f172a" strokeWidth="1.4" />
        </svg>
      );
    case 'dip_switch_8':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="5" width="24" height="10" rx="1" fill="#dc2626" stroke="#fca5a5" strokeWidth="0.8" />
          {[4, 7, 10, 13, 16, 19, 22].map((x, idx) => (
            <rect key={x} x={x} y={idx % 2 === 0 ? 6.5 : 10} width="1.8" height="3.5" fill="#f8fafc" />
          ))}
        </svg>
      );
    case 'relay_2ch':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="2" y="2" width="24" height="16" rx="1.5" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="0.8" />
          <rect x="4" y="4" width="9" height="11" rx="0.8" fill="#0284c7" />
          <rect x="15" y="4" width="9" height="11" rx="0.8" fill="#0284c7" />
        </svg>
      );
    case 'tb6612fng':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="5" y="2.5" width="18" height="15" rx="1.5" fill="#dc2626" stroke="#fca5a5" strokeWidth="0.8" />
          <rect x="10" y="6" width="8" height="8" rx="0.6" fill="#0f172a" />
          <line x1="6" y1="4" x2="22" y2="4" stroke="#fbbf24" strokeWidth="1" strokeDasharray="1.5 1" />
          <line x1="6" y1="16" x2="22" y2="16" stroke="#fbbf24" strokeWidth="1" strokeDasharray="1.5 1" />
        </svg>
      );
    case 'dc_motor':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="3" y="5" width="14" height="10" rx="1.5" fill="#eab308" stroke="#fef08a" strokeWidth="0.8" />
          <rect x="17" y="6.5" width="7" height="7" rx="1" fill="#cbd5e1" />
          <circle cx="9" cy="10" r="2.2" fill="#f8fafc" stroke="#0f172a" strokeWidth="0.8" />
        </svg>
      );
    case 'regulator_ams1117':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="6" y="4" width="16" height="12" rx="1.2" fill="#15803d" stroke="#4ade80" strokeWidth="0.8" />
          <rect x="10" y="7" width="8" height="5" fill="#0f172a" />
          <rect x="12" y="5" width="4" height="2" fill="#cbd5e1" />
        </svg>
      );
    case 'capacitor':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="9" y="3" width="10" height="11" rx="2" fill="#1d4ed8" stroke="#93c5fd" strokeWidth="0.8" />
          <rect x="15.5" y="3" width="2.5" height="11" fill="#e2e8f0" />
          <line x1="11.5" y1="14" x2="11.5" y2="18.5" stroke="#cbd5e1" strokeWidth="1.4" />
          <line x1="16.5" y1="14" x2="16.5" y2="18.5" stroke="#cbd5e1" strokeWidth="1.4" />
        </svg>
      );
    case 'transistor_npn':
    case 'transistor_pnp':
    case 'mosfet_n':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="8" y="3" width="12" height="9" rx={type === 'mosfet_n' ? '0.8' : '3'} fill="#1e293b" stroke={type === 'mosfet_n' ? '#cbd5e1' : '#64748b'} strokeWidth="0.9" />
          <line x1="10.5" y1="12" x2="10.5" y2="18.5" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="14" y1="12" x2="14" y2="18.5" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="17.5" y1="12" x2="17.5" y2="18.5" stroke="#cbd5e1" strokeWidth="1.3" />
        </svg>
      );
    case 'ic_74hc595':
    case 'ic_74hc165':
    case 'ic_74hc00':
    case 'ic_74hc04':
    case 'ic_74hc08':
    case 'ic_74hc32':
    case 'ic_74hc86':
    case 'ic_555':
    case 'opamp_lm358':
      return (
        <svg viewBox="0 0 28 20" style={s} aria-hidden="true">
          <rect x="4" y="5" width="20" height="10" rx="1" fill="#0f172a" stroke="#64748b" strokeWidth="0.9" />
          <circle cx="7" cy="10" r="1.1" fill="#94a3b8" />
          <line x1="6" y1="3" x2="22" y2="3" stroke="#cbd5e1" strokeWidth="1.4" strokeDasharray="1.5 1.8" />
          <line x1="6" y1="17" x2="22" y2="17" stroke="#cbd5e1" strokeWidth="1.4" strokeDasharray="1.5 1.8" />
        </svg>
      );
  }
}
