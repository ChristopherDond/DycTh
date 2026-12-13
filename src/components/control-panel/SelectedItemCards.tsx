import { COMPONENT_CATALOG, type PlacedComponent, type WireConnection } from '../../catalog/components';
import type { SimTelemetry } from '../../sim/simBridge';
import { getThermalParams } from '../../sim/thermal';
import { Button, cn, Panel } from '../../ui';

const WIRE_COLORS = [
  { hex: '#ef4444', label: 'Vermelho', bgClass: 'bg-red-500' },
  { hex: '#111827', label: 'Preto', bgClass: 'bg-gray-900' },
  { hex: '#3b82f6', label: 'Azul', bgClass: 'bg-blue-500' },
  { hex: '#22c55e', label: 'Verde', bgClass: 'bg-green-500' },
  { hex: '#eab308', label: 'Amarelo', bgClass: 'bg-yellow-500' },
  { hex: '#a855f7', label: 'Roxo', bgClass: 'bg-purple-500' },
] as const;

const KEYPAD_KEYS = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'] as const;

interface SelectedWireCardProps {
  wire: WireConnection;
  onUpdateWire?: (id: string, patch: Partial<WireConnection>) => void;
  onDeleteWire: (id: string) => void;
}

export function SelectedWireCard({ wire, onUpdateWire, onDeleteWire }: SelectedWireCardProps) {
  return (
    <Panel className="border-accent gap-1.5 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-text-primary">
          Fio {wire.fromPinId} ↔ {wire.toPinId}
        </span>
        <Button size="xs" variant="danger" onClick={() => onDeleteWire(wire.id)}>
          Remover Fio
        </Button>
      </div>
      {onUpdateWire && (
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex gap-1">
            {WIRE_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                aria-label={`Cor do fio: ${c.label}`}
                onClick={() => onUpdateWire(wire.id, { color: c.hex })}
                className={cn(
                  'w-4 h-4 rounded-full cursor-pointer',
                  c.bgClass,
                  wire.color === c.hex ? 'border-2 border-text-primary' : 'border border-slate-600',
                )}
              />
            ))}
          </div>
          <Button
            size="xs"
            onClick={() =>
              onUpdateWire(wire.id, {
                routeStyle: wire.routeStyle === 'orthogonal' ? 'curved' : 'orthogonal',
              })
            }
          >
            {wire.routeStyle === 'orthogonal' ? 'Modo: 90°' : 'Modo: Curvo'}
          </Button>
        </div>
      )}
    </Panel>
  );
}

interface SelectedComponentCardProps {
  comp: PlacedComponent;
  telemetry: SimTelemetry;
  onUpdateComponent: (id: string, patch: Partial<PlacedComponent>) => void;
  onLiveUpdate: (id: string, patch: Partial<PlacedComponent>) => void;
  onDuplicateComponent: (id: string) => void;
  onDeleteComponent: (id: string) => void;
}

export function SelectedComponentCard({
  comp,
  telemetry,
  onUpdateComponent,
  onLiveUpdate,
  onDuplicateComponent,
  onDeleteComponent,
}: SelectedComponentCardProps) {
  const selectClass =
    'px-1.5 py-0.5 rounded bg-surface-elevated text-text-primary border border-border-strong text-[11px]';

  return (
    <Panel className="border-accent gap-1.5 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-1.5">
        <strong className="text-text-primary truncate">{comp.label}</strong>
        <div className="flex gap-1 shrink-0">
          <Button
            size="xs"
            onClick={() => onUpdateComponent(comp.id, { rotationY: comp.rotationY + Math.PI / 2 })}
            title="Girar 90° (R)"
          >
            90°
          </Button>
          <Button size="xs" onClick={() => onDuplicateComponent(comp.id)} title="Duplicar peça (Ctrl+D)">
            Dup
          </Button>
          <Button
            size="xs"
            variant="danger"
            onClick={() => onDeleteComponent(comp.id)}
            title="Excluir peça (Delete)"
          >
            Excluir
          </Button>
        </div>
      </div>

      {comp.type === 'resistor' && (
        <div className="flex items-center justify-between">
          <span className="text-text-muted">Resistência:</span>
          <select
            aria-label="Resistência"
            value={comp.props?.resistanceOhm ?? 220}
            onChange={(e) =>
              onUpdateComponent(comp.id, {
                props: { ...comp.props, resistanceOhm: Number(e.target.value) },
              })
            }
            className={selectClass}
          >
            {[22, 47, 100, 220, 470, 1000, 10000].map((ohm) => (
              <option key={ohm} value={ohm}>
                {ohm >= 1000 ? `${ohm / 1000} kΩ` : `${ohm} Ω`}
              </option>
            ))}
          </select>
        </div>
      )}

      {comp.type === 'led' && (
        <div className="flex items-center justify-between">
          <span className="text-text-muted">
            Corrente:{' '}
            <strong className={telemetry.ledStates[comp.id]?.burnedOut ? 'text-red-400' : 'text-green-400'}>
              {telemetry.ledStates[comp.id]?.burnedOut
                ? 'QUEIMADO!'
                : `${(telemetry.ledStates[comp.id]?.currentMa ?? 0).toFixed(1)} mA`}
            </strong>
          </span>
          <select
            aria-label="Cor do LED"
            value={comp.props?.color ?? '#ef4444'}
            onChange={(e) =>
              onUpdateComponent(comp.id, {
                props: { ...comp.props, color: e.target.value },
              })
            }
            className={selectClass}
          >
            <option value="#ef4444">Vermelho</option>
            <option value="#22c55e">Verde</option>
            <option value="#3b82f6">Azul</option>
            <option value="#eab308">Amarelo</option>
          </select>
        </div>
      )}

      {comp.type === 'potentiometer' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">Posição do Knob:</span>
            <strong>{Math.round((comp.props?.potValue ?? 0.5) * 100)}%</strong>
          </div>
          <input
            type="range"
            aria-label="Posição do Knob"
            min={0}
            max={1}
            step={0.02}
            value={comp.props?.potValue ?? 0.5}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, potValue: Number(e.target.value) },
              })
            }
          />
        </div>
      )}

      {comp.type === 'button' && (
        <Button
          size="sm"
          variant={comp.props?.pressed ? 'danger' : 'default'}
          onMouseDown={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressed: true } })}
          onMouseUp={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressed: false } })}
          onMouseLeave={() => {
            if (comp.props?.pressed) {
              onLiveUpdate(comp.id, { props: { ...comp.props, pressed: false } });
            }
          }}
        >
          {comp.props?.pressed ? 'Pressionado!' : 'Segure para Pressionar'}
        </Button>
      )}

      {comp.type === 'servo' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Ângulo Servo:</span>
          <strong className="text-accent">{Math.round(telemetry.servoAngles[comp.id] ?? 0)}°</strong>
        </div>
      )}

      {comp.type === 'buzzer' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Frequência:</span>
          <strong className="text-purple-400">{Math.round(telemetry.buzzerFreqs[comp.id] ?? 0)} Hz</strong>
        </div>
      )}

      {comp.type === 'robot_chassis' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">Tração:</span>
            <select
              aria-label="Tração do chassi"
              value={comp.props?.chassisDrive ?? '2wd'}
              onChange={(e) =>
                onUpdateComponent(comp.id, {
                  props: {
                    ...comp.props,
                    chassisDrive: e.target.value as '2wd' | '4wd' | 'tracked',
                  },
                })
              }
              className={selectClass}
            >
              <option value="2wd">2WD Diferencial</option>
              <option value="4wd">4WD Tração Integral</option>
              <option value="tracked">Esteira (Tank)</option>
            </select>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">Alimentação (VCC):</span>
            <strong className={(telemetry.robotBindings.supplyVoltage ?? 0) >= 3 ? 'text-green-400' : 'text-red-400'}>
              {(telemetry.robotBindings.supplyVoltage ?? 0) > 0
                ? `${telemetry.robotBindings.supplyVoltage!.toFixed(1)} V`
                : 'Desligado'}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">Carga extra:</span>
            <strong>{(comp.props?.payloadMassKg ?? 0).toFixed(1)} kg</strong>
          </div>
          <input
            type="range"
            aria-label="Carga extra em kg"
            min={0}
            max={2}
            step={0.1}
            value={comp.props?.payloadMassKg ?? 0}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, payloadMassKg: Number(e.target.value) },
              })
            }
          />
          <div className="flex justify-between text-[11px] text-text-muted">
            <span>Motores E / D:</span>
            <span>
              {Math.round(telemetry.motors.left * 100)}% / {Math.round(telemetry.motors.right * 100)}%
            </span>
          </div>
        </div>
      )}

      {comp.type === 'ldr' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">Luz Ambiente:</span>
            <strong>{Math.round((comp.props?.lightLevel ?? 0.5) * 100)}%</strong>
          </div>
          <input
            type="range"
            aria-label="Luz Ambiente"
            min={0}
            max={1}
            step={0.02}
            value={comp.props?.lightLevel ?? 0.5}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, lightLevel: Number(e.target.value) },
              })
            }
          />
        </div>
      )}

      {comp.type === 'mpu6050' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">Inclinação X / Z:</span>
            <strong>
              {Math.round(comp.props?.tiltX ?? 0)}° / {Math.round(comp.props?.tiltZ ?? 0)}°
            </strong>
          </div>
          <input
            type="range"
            aria-label="Inclinação X"
            min={-60}
            max={60}
            step={2}
            value={comp.props?.tiltX ?? 0}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, tiltX: Number(e.target.value) },
              })
            }
          />
          <input
            type="range"
            aria-label="Inclinação Z"
            min={-60}
            max={60}
            step={2}
            value={comp.props?.tiltZ ?? 0}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, tiltZ: Number(e.target.value) },
              })
            }
          />
        </div>
      )}

      {comp.type === 'relay_5v' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Contato Relé:</span>
          <strong className={telemetry.relayStates[comp.id] ? 'text-green-400' : 'text-text-muted'}>
            {telemetry.relayStates[comp.id] ? 'Fechado (COM ↔ NO)' : 'Repouso (COM ↔ NC)'}
          </strong>
        </div>
      )}

      {comp.type === 'l298n_module' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Canais A / B:</span>
          <strong className="text-accent">
            {Math.round((telemetry.l298nMotors[comp.id]?.left ?? 0) * 100)}% /{' '}
            {Math.round((telemetry.l298nMotors[comp.id]?.right ?? 0) * 100)}%
          </strong>
        </div>
      )}

      {comp.type === 'oled_ssd1306' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Display I2C 0x3C:</span>
          <strong
            className={
              telemetry.i2cBindings.some((b) => b.deviceId === comp.id && b.powered)
                ? 'text-green-400'
                : 'text-text-muted'
            }
          >
            {telemetry.i2cBindings.some((b) => b.deviceId === comp.id && b.powered)
              ? 'Ativo'
              : 'Aguardando I2C/VCC'}
          </strong>
        </div>
      )}

      {comp.type === 'neopixel' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Anel WS2812:</span>
          <strong className="text-purple-400">8 LEDs Endereçáveis</strong>
        </div>
      )}

      {comp.type === 'battery_lipo' && (
        <div className="flex items-center justify-between">
          <span className="text-text-muted">Pack LiPo:</span>
          <select
            aria-label="Tensão Pack LiPo"
            value={comp.props?.batteryVoltage ?? 7.4}
            onChange={(e) =>
              onUpdateComponent(comp.id, {
                props: {
                  ...comp.props,
                  batteryVoltage: Number(e.target.value) === 11.1 ? 11.1 : 7.4,
                },
              })
            }
            className={selectClass}
          >
            <option value={7.4}>7.4 V (2S · 2000 mA)</option>
            <option value={11.1}>11.1 V (3S · 2000 mA)</option>
          </select>
        </div>
      )}

      {comp.type === 'regulator_7805' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Saída Regulada:</span>
          <strong className="text-green-400">5.0 V (máx 1000 mA)</strong>
        </div>
      )}

      {comp.type === 'microsd_module' && (
        <div className="flex justify-between">
          <span className="text-text-muted">MicroSD SPI:</span>
          <strong
            className={
              telemetry.spiBindings.some((b) => b.deviceId === comp.id && b.powered)
                ? 'text-green-400'
                : 'text-text-muted'
            }
          >
            {telemetry.spiBindings.some((b) => b.deviceId === comp.id && b.powered)
              ? 'Montado (SPI)'
              : 'Aguardando SPI/VCC'}
          </strong>
        </div>
      )}

      {comp.type === 'nrf24_radio' && (
        <div className="flex justify-between">
          <span className="text-text-muted">nRF24L01 2.4GHz:</span>
          <strong
            className={
              telemetry.spiBindings.some((b) => b.deviceId === comp.id && b.powered)
                ? 'text-accent'
                : 'text-text-muted'
            }
          >
            {telemetry.spiBindings.some((b) => b.deviceId === comp.id && b.powered)
              ? `Ativo (${telemetry.rfPacketCount} pkts)`
              : 'Aguardando SPI/3.3V'}
          </strong>
        </div>
      )}

      {comp.type === 'dht22' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">Temp / Umidade:</span>
            <strong>
              {(comp.props?.temperatureC ?? 24).toFixed(1)}°C · {Math.round(comp.props?.humidityPct ?? 55)}%
            </strong>
          </div>
          <input
            type="range"
            aria-label="Temperatura DHT22"
            min={-20}
            max={60}
            step={0.5}
            value={comp.props?.temperatureC ?? 24}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, temperatureC: Number(e.target.value) },
              })
            }
          />
          <input
            type="range"
            aria-label="Umidade DHT22"
            min={0}
            max={100}
            step={1}
            value={comp.props?.humidityPct ?? 55}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, humidityPct: Number(e.target.value) },
              })
            }
          />
        </div>
      )}

      {comp.type === 'stepper_nema17' && (
        <div className="flex justify-between">
          <span className="text-text-muted">Ângulo NEMA 17:</span>
          <strong className="text-orange-400">{Math.round(telemetry.stepperAngles[comp.id] ?? 0)}°</strong>
        </div>
      )}

      {comp.type === 'lcd_16x2' && (
        <div className="flex justify-between">
          <span className="text-text-muted">LCD I2C 0x27:</span>
          <strong
            className={
              telemetry.i2cBindings.some((b) => b.deviceId === comp.id && b.powered)
                ? 'text-lime-400'
                : 'text-text-muted'
            }
          >
            {telemetry.i2cBindings.some((b) => b.deviceId === comp.id && b.powered)
              ? 'Ativo'
              : 'Aguardando I2C/VCC'}
          </strong>
        </div>
      )}

      {comp.type === 'keypad_4x4' && (
        <div className="flex flex-col gap-1">
          <span className="text-text-muted text-[11px]">
            Tecla: <strong>{comp.props?.pressedKey ?? 'Nenhuma'}</strong>
          </span>
          <div className="grid grid-cols-4 gap-0.5">
            {KEYPAD_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onMouseDown={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressedKey: k } })}
                onMouseUp={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressedKey: null } })}
                onMouseLeave={() => {
                  if (comp.props?.pressedKey === k) {
                    onLiveUpdate(comp.id, { props: { ...comp.props, pressedKey: null } });
                  }
                }}
                className={cn(
                  'py-0.5 rounded border border-border-strong text-text-primary text-[11px] cursor-pointer',
                  comp.props?.pressedKey === k ? 'bg-accent-solid' : 'bg-surface-elevated',
                )}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      )}

      {comp.type === 'robot_arm_3dof' && (
        <div className="flex justify-between text-[11px]">
          <span className="text-text-muted">Juntas (B/O/C/G):</span>
          <strong className="text-accent">
            {Math.round(telemetry.armAngles[comp.id]?.baseDeg ?? 90)}° /{' '}
            {Math.round(telemetry.armAngles[comp.id]?.shoulderDeg ?? 90)}° /{' '}
            {Math.round(telemetry.armAngles[comp.id]?.elbowDeg ?? 90)}° /{' '}
            {Math.round(telemetry.armAngles[comp.id]?.gripDeg ?? 90)}°
          </strong>
        </div>
      )}

      {COMPONENT_CATALOG[comp.type].isMcu && (
        <div className="text-[10.5px] text-text-muted">
          Placa selecionada para edição na aba Código.
        </div>
      )}

      {getThermalParams(comp.type) && (
        <div className="border-t border-border-subtle pt-1.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-text-muted">Temperatura:</span>
            <strong
              className={
                telemetry.thermalStates?.[comp.id]?.overheating
                  ? 'text-red-400'
                  : (telemetry.thermalStates?.[comp.id]?.tempC ?? telemetry.ambientTempC) >
                      (telemetry.thermalStates?.[comp.id]?.tMaxC ?? 100) * 0.7
                    ? 'text-amber-400'
                    : 'text-green-400'
              }
            >
              {(telemetry.thermalStates?.[comp.id]?.tempC ?? telemetry.ambientTempC ?? 25).toFixed(1)} °C
              <span className="text-text-muted font-normal">
                {' '}
                / {telemetry.thermalStates?.[comp.id]?.tMaxC ?? getThermalParams(comp.type)!.tMaxC}°C ·{' '}
                {(telemetry.thermalStates?.[comp.id]?.powerW ?? 0).toFixed(2)} W
              </span>
            </strong>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-text-secondary">
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(comp.props?.heatsink)}
                onChange={(e) =>
                  onLiveUpdate(comp.id, {
                    props: { ...comp.props, heatsink: e.target.checked },
                  })
                }
              />
              <span>Dissipador</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(comp.props?.fan)}
                onChange={(e) =>
                  onLiveUpdate(comp.id, {
                    props: { ...comp.props, fan: e.target.checked },
                  })
                }
              />
              <span>Ventilador</span>
            </label>
          </div>
        </div>
      )}
    </Panel>
  );
}
