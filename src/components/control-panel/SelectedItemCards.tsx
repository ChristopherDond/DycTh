import { useEffect, useState } from 'react';
import { COMPONENT_CATALOG, type PlacedComponent, type RobotMountSlot, type WireConnection } from '../../catalog/components';
import { useI18n } from '../../i18n';
import { MAX_WIRE_LABEL_LEN, sanitizeWireLabel } from '../../projects/annotations';
import {
  CHASSIS_MOUNT_POINTS,
  matchChassisMountPoint,
  resolveMountPropsFromPoint,
} from '../../scene/robotMounts';
import { DEFAULT_MOTOR_GEAR_RATIO } from '../../sim/hbridge';
import type { SimTelemetry } from '../../sim/simBridge';
import { getThermalParams } from '../../sim/thermal';
import { Button, cn, Panel } from '../../ui';

const WIRE_COLORS = [
  { hex: '#ef4444', labelPt: 'Vermelho', labelEn: 'Red', bgClass: 'bg-red-500' },
  { hex: '#111827', labelPt: 'Preto', labelEn: 'Black', bgClass: 'bg-gray-900' },
  { hex: '#3b82f6', labelPt: 'Azul', labelEn: 'Blue', bgClass: 'bg-blue-500' },
  { hex: '#22c55e', labelPt: 'Verde', labelEn: 'Green', bgClass: 'bg-green-500' },
  { hex: '#eab308', labelPt: 'Amarelo', labelEn: 'Yellow', bgClass: 'bg-yellow-500' },
  { hex: '#a855f7', labelPt: 'Roxo', labelEn: 'Purple', bgClass: 'bg-purple-500' },
] as const;

const KEYPAD_KEYS = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'] as const;

interface SelectedWireCardProps {
  wire: WireConnection;
  onUpdateWire?: (id: string, patch: Partial<WireConnection>) => void;
  onDeleteWire: (id: string) => void;
}

export function SelectedWireCard({ wire, onUpdateWire, onDeleteWire }: SelectedWireCardProps) {
  const { tr } = useI18n();
  const [labelDraft, setLabelDraft] = useState(wire.label ?? '');

  useEffect(() => {
    setLabelDraft(wire.label ?? '');
  }, [wire.id, wire.label]);

  const commitLabel = () => {
    const next = sanitizeWireLabel(labelDraft);
    setLabelDraft(next ?? '');
    if (next !== wire.label) {
      onUpdateWire?.(wire.id, { label: next });
    }
  };

  return (
    <Panel className="border-accent gap-1.5 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-text-primary">
          {tr('Fio', 'Wire')} {wire.fromPinId} ↔ {wire.toPinId}
        </span>
        <Button size="xs" variant="danger" onClick={() => onDeleteWire(wire.id)}>
          {tr('Remover Fio', 'Remove Wire')}
        </Button>
      </div>
      {onUpdateWire && (
        <>
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex gap-1">
              {WIRE_COLORS.map((c) => {
                const colorLabel = tr(c.labelPt, c.labelEn);
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={tr(`Cor do fio: ${colorLabel}`, `Wire color: ${colorLabel}`)}
                    onClick={() => onUpdateWire(wire.id, { color: c.hex })}
                    className={cn(
                      'w-4 h-4 rounded-full cursor-pointer',
                      c.bgClass,
                      wire.color === c.hex ? 'border-2 border-text-primary' : 'border border-slate-600',
                    )}
                  />
                );
              })}
            </div>
            <Button
              size="xs"
              onClick={() =>
                onUpdateWire(wire.id, {
                  routeStyle: wire.routeStyle === 'orthogonal' ? 'curved' : 'orthogonal',
                })
              }
            >
              {wire.routeStyle === 'orthogonal' ? tr('Modo: 90°', 'Style: 90°') : tr('Modo: Curvo', 'Style: Curved')}
            </Button>
          </div>
          <input
            type="text"
            aria-label={tr('Rótulo do fio', 'Wire label')}
            placeholder="I2C SDA / 5V..."
            maxLength={MAX_WIRE_LABEL_LEN}
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={commitLabel}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitLabel();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                setLabelDraft(wire.label ?? '');
              }
            }}
            className="w-full px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[11px]"
          />
        </>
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
  const { tr } = useI18n();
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
            title={tr('Girar 90° (R)', 'Rotate 90° (R)')}
          >
            90°
          </Button>
          <Button size="xs" onClick={() => onDuplicateComponent(comp.id)} title={tr('Duplicar peça (Ctrl+D)', 'Duplicate part (Ctrl+D)')}>
            Dup
          </Button>
          <Button
            size="xs"
            variant="danger"
            onClick={() => onDeleteComponent(comp.id)}
            title={tr('Excluir peça (Delete)', 'Delete part (Delete)')}
          >
            {tr('Excluir', 'Delete')}
          </Button>
        </div>
      </div>

      {comp.type === 'resistor' && (
        <div className="flex items-center justify-between">
          <span className="text-text-muted">{tr('Resistência:', 'Resistance:')}</span>
          <select
            aria-label={tr('Resistência', 'Resistance')}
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
            {tr('Corrente:', 'Current:')}{' '}
            <strong className={telemetry.ledStates[comp.id]?.burnedOut ? 'text-red-400' : 'text-green-400'}>
              {telemetry.ledStates[comp.id]?.burnedOut
                ? tr('QUEIMADO!', 'BURNED OUT!')
                : `${(telemetry.ledStates[comp.id]?.currentMa ?? 0).toFixed(1)} mA`}
            </strong>
          </span>
          <select
            aria-label={tr('Cor do LED', 'LED Color')}
            value={comp.props?.color ?? '#ef4444'}
            onChange={(e) =>
              onUpdateComponent(comp.id, {
                props: { ...comp.props, color: e.target.value },
              })
            }
            className={selectClass}
          >
            <option value="#ef4444">{tr('Vermelho', 'Red')}</option>
            <option value="#22c55e">{tr('Verde', 'Green')}</option>
            <option value="#3b82f6">{tr('Azul', 'Blue')}</option>
            <option value="#eab308">{tr('Amarelo', 'Yellow')}</option>
          </select>
        </div>
      )}

      {comp.type === 'potentiometer' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Posição do Knob:', 'Knob Position:')}</span>
            <strong>{Math.round((comp.props?.potValue ?? 0.5) * 100)}%</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Posição do Knob', 'Knob Position')}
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
        <div className="flex flex-col gap-1.5">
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
            {comp.props?.pressed ? tr('Pressionado!', 'Pressed!') : tr('Segure para Pressionar', 'Hold to Press')}
          </Button>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-text-muted">{tr('Encaixe guiado:', 'Guided mount:')}</span>
            <select
              aria-label={tr('Ponto de montagem guiado do para-choque', 'Guided bumper mount point')}
              value={
                comp.props?.mountPointId ??
                matchChassisMountPoint(comp.props?.mountSlot, comp.props?.mountOffsetMm ?? 0)
              }
              onChange={(e) => {
                const pt = resolveMountPropsFromPoint(e.target.value, false);
                if (!pt) {
                  onUpdateComponent(comp.id, {
                    props: { ...comp.props, mountPointId: undefined, mountSlot: undefined },
                  });
                  return;
                }
                onUpdateComponent(comp.id, {
                  props: { ...comp.props, ...pt },
                });
              }}
              className={selectClass}
            >
              <option value="">{tr('Bancada (livre)', 'Workbench (none)')}</option>
              {CHASSIS_MOUNT_POINTS.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {tr(pt.labelPt, pt.labelEn)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-text-muted">{tr('Para-choque no Rover:', 'Rover Bumper:')}</span>
            <select
              aria-label={tr('Montagem do para-choque no rover', 'Rover bumper mount')}
              value={comp.props?.mountSlot ?? ''}
              onChange={(e) => {
                const v = e.target.value as RobotMountSlot | '';
                onUpdateComponent(comp.id, {
                  props: { ...comp.props, mountSlot: v || undefined, mountPointId: undefined },
                });
              }}
              className={selectClass}
            >
              <option value="">{tr('Bancada (livre)', 'Workbench (none)')}</option>
              <option value="front">{tr('Frente', 'Front')}</option>
              <option value="rear">{tr('Trás', 'Rear')}</option>
              <option value="left">{tr('Esquerda', 'Left')}</option>
              <option value="right">{tr('Direita', 'Right')}</option>
            </select>
          </div>
          {comp.props?.mountSlot && (
            <div className="flex flex-col gap-0.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-text-muted">{tr('Deslocamento:', 'Offset:')}</span>
                <strong>{comp.props?.mountOffsetMm ?? 0} mm</strong>
              </div>
              <input
                type="range"
                aria-label={tr('Deslocamento do para-choque em mm', 'Bumper offset in mm')}
                min={-80}
                max={80}
                step={5}
                value={comp.props?.mountOffsetMm ?? 0}
                onChange={(e) =>
                  onLiveUpdate(comp.id, {
                    props: { ...comp.props, mountOffsetMm: Number(e.target.value), mountPointId: undefined },
                  })
                }
              />
            </div>
          )}
        </div>
      )}

      {(comp.type === 'hcsr04' || comp.type === 'ir_sensor') && (
        <div className="flex flex-col gap-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">{tr('Encaixe guiado:', 'Guided mount:')}</span>
            <select
              aria-label={tr('Ponto de montagem guiado no chassi', 'Guided chassis mount point')}
              value={
                comp.props?.mountPointId ??
                matchChassisMountPoint(
                  comp.props?.mountSlot ?? 'front',
                  comp.props?.mountOffsetMm ?? 0,
                  comp.props?.mountYawDeg ?? 0,
                  comp.type === 'hcsr04',
                )
              }
              onChange={(e) => {
                const pt = resolveMountPropsFromPoint(e.target.value, comp.type === 'hcsr04');
                if (!pt) return;
                onUpdateComponent(comp.id, {
                  props: { ...comp.props, ...pt },
                });
              }}
              className={selectClass}
            >
              <option value="">{tr('Personalizado', 'Custom')}</option>
              {CHASSIS_MOUNT_POINTS.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {tr(pt.labelPt, pt.labelEn)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-text-muted">{tr('Montagem no Rover:', 'Rover Mount:')}</span>
            <select
              aria-label={tr('Posição de montagem no rover', 'Rover mount slot')}
              value={comp.props?.mountSlot ?? 'front'}
              onChange={(e) =>
                onUpdateComponent(comp.id, {
                  props: { ...comp.props, mountSlot: e.target.value as RobotMountSlot, mountPointId: undefined },
                })
              }
              className={selectClass}
            >
              <option value="front">{tr('Frente', 'Front')}</option>
              <option value="rear">{tr('Trás', 'Rear')}</option>
              <option value="left">{tr('Esquerda', 'Left')}</option>
              <option value="right">{tr('Direita', 'Right')}</option>
            </select>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Deslocamento:', 'Offset:')}</span>
            <strong>{comp.props?.mountOffsetMm ?? 0} mm</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Deslocamento do sensor em mm', 'Sensor offset in mm')}
            min={-80}
            max={80}
            step={5}
            value={comp.props?.mountOffsetMm ?? 0}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, mountOffsetMm: Number(e.target.value), mountPointId: undefined },
              })
            }
          />
          {comp.type === 'hcsr04' && (
            <>
              <div className="flex justify-between">
                <span className="text-text-muted">{tr('Ângulo de mira:', 'Aim angle:')}</span>
                <strong>{comp.props?.mountYawDeg ?? 0}°</strong>
              </div>
              <input
                type="range"
                aria-label={tr('Ângulo de mira do ultrassônico', 'Ultrasonic aim angle')}
                min={-90}
                max={90}
                step={5}
                value={comp.props?.mountYawDeg ?? 0}
                onChange={(e) =>
                  onLiveUpdate(comp.id, {
                    props: { ...comp.props, mountYawDeg: Number(e.target.value), mountPointId: undefined },
                  })
                }
              />
            </>
          )}
        </div>
      )}

      {comp.type === 'servo' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Ângulo Servo:', 'Servo Angle:')}</span>
            <strong className="text-accent">{Math.round(telemetry.servoAngles[comp.id] ?? 0)}°</strong>
          </div>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-text-muted">{tr('Limites (°):', 'Limits (°):')}</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                aria-label={tr('Limite mínimo do servo (°)', 'Servo min limit (°)')}
                min={0}
                max={180}
                value={comp.props?.jointLimitsDeg?.[0] ?? 0}
                onChange={(e) => {
                  const minV = Math.max(0, Math.min(180, Number(e.target.value) || 0));
                  const maxV = Math.max(minV, comp.props?.jointLimitsDeg?.[1] ?? 180);
                  onUpdateComponent(comp.id, {
                    props: { ...comp.props, jointLimitsDeg: [minV, maxV] },
                  });
                }}
                className="w-12 px-1 py-0.5 rounded bg-surface-elevated border border-border-strong text-text-primary text-[11px]"
              />
              <span className="text-text-muted">–</span>
              <input
                type="number"
                aria-label={tr('Limite máximo do servo (°)', 'Servo max limit (°)')}
                min={0}
                max={180}
                value={comp.props?.jointLimitsDeg?.[1] ?? 180}
                onChange={(e) => {
                  const maxV = Math.max(0, Math.min(180, Number(e.target.value) || 180));
                  const minV = Math.min(maxV, comp.props?.jointLimitsDeg?.[0] ?? 0);
                  onUpdateComponent(comp.id, {
                    props: { ...comp.props, jointLimitsDeg: [minV, maxV] },
                  });
                }}
                className="w-12 px-1 py-0.5 rounded bg-surface-elevated border border-border-strong text-text-primary text-[11px]"
              />
            </div>
          </div>
        </div>
      )}

      {comp.type === 'buzzer' && (
        <div className="flex justify-between">
          <span className="text-text-muted">{tr('Frequência:', 'Frequency:')}</span>
          <strong className="text-purple-400">{Math.round(telemetry.buzzerFreqs[comp.id] ?? 0)} Hz</strong>
        </div>
      )}

      {comp.type === 'robot_chassis' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">{tr('Tração:', 'Drive:')}</span>
            <select
              aria-label={tr('Tração do chassi', 'Chassis drive')}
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
              <option value="2wd">{tr('2WD Diferencial', '2WD Differential')}</option>
              <option value="4wd">{tr('4WD Tração Integral', '4WD All-Wheel Drive')}</option>
              <option value="tracked">{tr('Esteira (Tank)', 'Tracked (Tank)')}</option>
            </select>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Alimentação (VCC):', 'Power (VCC):')}</span>
            <strong className={(telemetry.robotBindings.supplyVoltage ?? 0) >= 3 ? 'text-green-400' : 'text-red-400'}>
              {(telemetry.robotBindings.supplyVoltage ?? 0) > 0
                ? `${telemetry.robotBindings.supplyVoltage!.toFixed(1)} V`
                : tr('Desligado', 'Off')}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Massa do chassi:', 'Chassis mass:')}</span>
            <strong>{(comp.props?.chassisMassKg ?? 0.6).toFixed(2)} kg</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Massa base do chassi em kg', 'Chassis base mass in kg')}
            min={0.2}
            max={5}
            step={0.1}
            value={comp.props?.chassisMassKg ?? 0.6}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, chassisMassKg: Number(e.target.value) },
              })
            }
          />
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Raio da roda:', 'Wheel radius:')}</span>
            <strong>{Math.round(comp.props?.wheelRadiusMm ?? 45)} mm</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Raio da roda em mm', 'Wheel radius in mm')}
            min={20}
            max={90}
            step={1}
            value={comp.props?.wheelRadiusMm ?? 45}
            onChange={(e) =>
              onUpdateComponent(comp.id, {
                props: { ...comp.props, wheelRadiusMm: Number(e.target.value) },
              })
            }
          />
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Redução do motor:', 'Motor gear ratio:')}</span>
            <strong>{Math.round(comp.props?.motorGearRatio ?? DEFAULT_MOTOR_GEAR_RATIO)}:1</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Redução do motor (N:1)', 'Motor gear reduction (N:1)')}
            min={15}
            max={150}
            step={1}
            value={comp.props?.motorGearRatio ?? DEFAULT_MOTOR_GEAR_RATIO}
            onChange={(e) =>
              onLiveUpdate(comp.id, {
                props: { ...comp.props, motorGearRatio: Number(e.target.value) },
              })
            }
          />
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Carga extra:', 'Extra payload:')}</span>
            <strong>{(comp.props?.payloadMassKg ?? 0).toFixed(1)} kg</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Carga extra em kg', 'Extra payload in kg')}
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
            <span>{tr('Motores E / D:', 'Motors L / R:')}</span>
            <span>
              {Math.round(telemetry.motors.left * 100)}% / {Math.round(telemetry.motors.right * 100)}%
            </span>
          </div>
        </div>
      )}

      {comp.type === 'ldr' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Luz Ambiente:', 'Ambient Light:')}</span>
            <strong>{Math.round((comp.props?.lightLevel ?? 0.5) * 100)}%</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Luz Ambiente', 'Ambient Light')}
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
            <span className="text-text-muted">{tr('Inclinação X / Z:', 'Tilt X / Z:')}</span>
            <strong>
              {Math.round(comp.props?.tiltX ?? 0)}° / {Math.round(comp.props?.tiltZ ?? 0)}°
            </strong>
          </div>
          <input
            type="range"
            aria-label={tr('Inclinação X', 'Tilt X')}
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
            aria-label={tr('Inclinação Z', 'Tilt Z')}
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
          <span className="text-text-muted">{tr('Contato Relé:', 'Relay Contact:')}</span>
          <strong className={telemetry.relayStates[comp.id] ? 'text-green-400' : 'text-text-muted'}>
            {telemetry.relayStates[comp.id]
              ? tr('Fechado (COM ↔ NO)', 'Closed (COM ↔ NO)')
              : tr('Repouso (COM ↔ NC)', 'Idle (COM ↔ NC)')}
          </strong>
        </div>
      )}

      {comp.type === 'l298n_module' && (
        <div className="flex justify-between">
          <span className="text-text-muted">{tr('Canais A / B:', 'Channels A / B:')}</span>
          <strong className="text-accent">
            {Math.round((telemetry.l298nMotors[comp.id]?.left ?? 0) * 100)}% /{' '}
            {Math.round((telemetry.l298nMotors[comp.id]?.right ?? 0) * 100)}%
          </strong>
        </div>
      )}

      {comp.type === 'oled_ssd1306' && (
        <div className="flex justify-between">
          <span className="text-text-muted">{tr('Display I2C 0x3C:', 'I2C Display 0x3C:')}</span>
          <strong
            className={
              telemetry.i2cBindings.some((b) => b.deviceId === comp.id && b.powered)
                ? 'text-green-400'
                : 'text-text-muted'
            }
          >
            {telemetry.i2cBindings.some((b) => b.deviceId === comp.id && b.powered)
              ? tr('Ativo', 'Active')
              : tr('Aguardando I2C/VCC', 'Waiting for I2C/VCC')}
          </strong>
        </div>
      )}

      {comp.type === 'neopixel' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">{tr('Formato WS2812B:', 'WS2812B Layout:')}</span>
            <select
              aria-label={tr('Formato do NeoPixel WS2812B', 'NeoPixel WS2812B layout')}
              value={comp.props?.neopixelLayout ?? 'ring_8'}
              onChange={(e) =>
                onUpdateComponent(comp.id, {
                  props: {
                    ...comp.props,
                    neopixelLayout: e.target.value as NonNullable<PlacedComponent['props']>['neopixelLayout'],
                  },
                })
              }
              className={selectClass}
            >
              <option value="single">{tr('Unitário (1 LED)', 'Single (1 LED)')}</option>
              <option value="ring_8">{tr('Anel 8 LEDs', '8-LED Ring')}</option>
              <option value="ring_12">{tr('Anel 12 LEDs', '12-LED Ring')}</option>
              <option value="ring_16">{tr('Anel 16 LEDs', '16-LED Ring')}</option>
              <option value="strip_8">{tr('Fita 8 LEDs', '8-LED Strip')}</option>
              <option value="matrix_4x4">{tr('Matriz 4×4 (16 LEDs)', '4×4 Matrix (16 LEDs)')}</option>
            </select>
          </div>
        </div>
      )}

      {comp.type === 'dht11' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Temp / Umidade (DHT11):', 'Temp / Humidity (DHT11):')}</span>
            <strong>
              {Math.round(comp.props?.temperatureC ?? 24)}°C · {Math.round(comp.props?.humidityPct ?? 50)}%
            </strong>
          </div>
          <input
            type="range"
            aria-label={tr('Temperatura DHT11', 'DHT11 Temperature')}
            min={0}
            max={50}
            step={1}
            value={Math.round(comp.props?.temperatureC ?? 24)}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, temperatureC: Number(e.target.value) } })}
          />
          <input
            type="range"
            aria-label={tr('Umidade DHT11', 'DHT11 Humidity')}
            min={20}
            max={90}
            step={1}
            value={Math.round(comp.props?.humidityPct ?? 50)}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, humidityPct: Number(e.target.value) } })}
          />
        </div>
      )}

      {comp.type === 'ds18b20' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Temperatura One-Wire:', 'One-Wire Temp:')}</span>
            <strong>{(comp.props?.temperatureC ?? 24).toFixed(1)}°C</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Temperatura DS18B20', 'DS18B20 Temperature')}
            min={-55}
            max={125}
            step={0.5}
            value={comp.props?.temperatureC ?? 24}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, temperatureC: Number(e.target.value) } })}
          />
        </div>
      )}

      {comp.type === 'bme280' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex justify-between">
            <span className="text-text-muted">BME280 (I2C 0x76):</span>
            <strong>
              {(comp.props?.temperatureC ?? 24).toFixed(1)}°C · {Math.round(comp.props?.pressureHpa ?? 1013)} hPa · {Math.round(comp.props?.humidityPct ?? 50)}%
            </strong>
          </div>
          <input
            type="range"
            aria-label={tr('Pressão BME280 (hPa)', 'BME280 Pressure (hPa)')}
            min={300}
            max={1100}
            step={1}
            value={comp.props?.pressureHpa ?? 1013}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, pressureHpa: Number(e.target.value) } })}
          />
          <input
            type="range"
            aria-label={tr('Temperatura BME280 (°C)', 'BME280 Temperature (°C)')}
            min={-40}
            max={85}
            step={0.5}
            value={comp.props?.temperatureC ?? 24}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, temperatureC: Number(e.target.value) } })}
          />
        </div>
      )}

      {comp.type === 'pir_sensor' && (
        <Button
          size="sm"
          variant={comp.props?.motionDetected ? 'warning' : 'default'}
          onClick={() =>
            onLiveUpdate(comp.id, { props: { ...comp.props, motionDetected: !comp.props?.motionDetected } })
          }
        >
          {comp.props?.motionDetected
            ? tr('Movimento Detectado (OUT=HIGH)', 'Motion Detected (OUT=HIGH)')
            : tr('Simular Movimento (PIR)', 'Trigger Motion (PIR)')}
        </Button>
      )}

      {comp.type === 'mq2_gas' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Gás / Fumaça:', 'Gas / Smoke:')}</span>
            <strong>{Math.round(comp.props?.gasPpm ?? 80)} ppm</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Nível de gás MQ-2 (ppm)', 'MQ-2 gas level (ppm)')}
            min={0}
            max={1000}
            step={10}
            value={comp.props?.gasPpm ?? 80}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, gasPpm: Number(e.target.value) } })}
          />
        </div>
      )}

      {comp.type === 'soil_moisture' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Umidade do Solo:', 'Soil Moisture:')}</span>
            <strong>{Math.round(comp.props?.soilMoisturePct ?? 45)}%</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Umidade do solo (%)', 'Soil moisture (%)')}
            min={0}
            max={100}
            step={1}
            value={comp.props?.soilMoisturePct ?? 45}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, soilMoisturePct: Number(e.target.value) } })}
          />
        </div>
      )}

      {comp.type === 'rfid_mfrc522' && (
        <div className="flex flex-col gap-1.5 text-[11px]">
          <Button
            size="sm"
            variant={comp.props?.rfidTagPresent ? 'primary' : 'default'}
            onClick={() =>
              onLiveUpdate(comp.id, { props: { ...comp.props, rfidTagPresent: !comp.props?.rfidTagPresent } })
            }
          >
            {comp.props?.rfidTagPresent
              ? tr('Afastar Tag RFID', 'Remove RFID Tag')
              : tr('Aproximar Cartão RFID (3D)', 'Tap RFID Card (3D)')}
          </Button>
          <input
            type="text"
            aria-label={tr('UID da Tag RFID (hex)', 'RFID Tag UID (hex)')}
            value={comp.props?.rfidTagUid ?? 'DE AD BE EF'}
            onChange={(e) => onUpdateComponent(comp.id, { props: { ...comp.props, rfidTagUid: e.target.value } })}
            className="px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[11px] font-mono"
          />
        </div>
      )}

      {comp.type === 'hx711_loadcell' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Peso na Célula:', 'Load Cell Weight:')}</span>
            <strong>{Math.round(comp.props?.weightGrams ?? 0)} g</strong>
          </div>
          <input
            type="range"
            aria-label={tr('Peso na célula de carga (g)', 'Load cell weight (g)')}
            min={0}
            max={5000}
            step={10}
            value={comp.props?.weightGrams ?? 0}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, weightGrams: Number(e.target.value) } })}
          />
        </div>
      )}

      {comp.type === 'joystick' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex justify-between">
            <span className="text-text-muted">X / Y:</span>
            <strong>
              {(comp.props?.joyX ?? 0).toFixed(2)} / {(comp.props?.joyY ?? 0).toFixed(2)}
            </strong>
          </div>
          <input
            type="range"
            aria-label={tr('Eixo X do joystick', 'Joystick X axis')}
            min={-1}
            max={1}
            step={0.05}
            value={comp.props?.joyX ?? 0}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, joyX: Number(e.target.value) } })}
          />
          <input
            type="range"
            aria-label={tr('Eixo Y do joystick', 'Joystick Y axis')}
            min={-1}
            max={1}
            step={0.05}
            value={comp.props?.joyY ?? 0}
            onChange={(e) => onLiveUpdate(comp.id, { props: { ...comp.props, joyY: Number(e.target.value) } })}
          />
          <Button
            size="xs"
            variant={comp.props?.pressed ? 'danger' : 'default'}
            onMouseDown={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressed: true } })}
            onMouseUp={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressed: false } })}
            onMouseLeave={() => {
              if (comp.props?.pressed) onLiveUpdate(comp.id, { props: { ...comp.props, pressed: false } });
            }}
          >
            {comp.props?.pressed ? tr('SW Pressionado', 'SW Pressed') : tr('Botão Central (SW)', 'Center Button (SW)')}
          </Button>
        </div>
      )}

      {comp.type === 'rotary_encoder' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">{tr('Posição (detents):', 'Position (detents):')}</span>
            <div className="flex items-center gap-1">
              <Button
                size="xs"
                onClick={() =>
                  onLiveUpdate(comp.id, { props: { ...comp.props, encoderSteps: (comp.props?.encoderSteps ?? 0) - 1 } })
                }
              >
                −
              </Button>
              <strong className="w-8 text-center font-mono">{comp.props?.encoderSteps ?? 0}</strong>
              <Button
                size="xs"
                onClick={() =>
                  onLiveUpdate(comp.id, { props: { ...comp.props, encoderSteps: (comp.props?.encoderSteps ?? 0) + 1 } })
                }
              >
                +
              </Button>
            </div>
          </div>
          <Button
            size="xs"
            variant={comp.props?.pressed ? 'danger' : 'default'}
            onMouseDown={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressed: true } })}
            onMouseUp={() => onLiveUpdate(comp.id, { props: { ...comp.props, pressed: false } })}
            onMouseLeave={() => {
              if (comp.props?.pressed) onLiveUpdate(comp.id, { props: { ...comp.props, pressed: false } });
            }}
          >
            {comp.props?.pressed ? tr('SW Pressionado', 'SW Pressed') : tr('Botão Encoder (SW)', 'Encoder Button (SW)')}
          </Button>
        </div>
      )}

      {comp.type === 'dip_switch_8' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <span className="text-text-muted">{tr('Chaves 1–8:', 'Switches 1–8:')}</span>
          <div className="grid grid-cols-8 gap-0.5">
            {Array.from({ length: 8 }, (_, idx) => {
              const bits = comp.props?.dipBits ?? 0;
              const on = ((bits >> idx) & 1) !== 0;
              return (
                <button
                  key={idx}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    onUpdateComponent(comp.id, { props: { ...comp.props, dipBits: bits ^ (1 << idx) } })
                  }
                  className={cn(
                    'py-0.5 rounded border text-[10px] font-mono cursor-pointer',
                    on
                      ? 'bg-accent-solid border-accent text-white'
                      : 'bg-surface-elevated border-border-strong text-text-muted',
                  )}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {comp.type === 'relay_2ch' && (
        <div className="flex justify-between text-[11px]">
          <span className="text-text-muted">{tr('Canais 1 / 2:', 'Channels 1 / 2:')}</span>
          <strong className="text-accent">
            {telemetry.relay2ChStates?.[comp.id]?.[0] ? 'NO1' : 'NC1'} ·{' '}
            {telemetry.relay2ChStates?.[comp.id]?.[1] ? 'NO2' : 'NC2'}
          </strong>
        </div>
      )}

      {comp.type === 'dc_motor' && (
        <div className="flex justify-between text-[11px]">
          <span className="text-text-muted">{tr('Velocidade:', 'Speed:')}</span>
          <strong className="text-accent">{Math.round((telemetry.dcMotorSpeeds?.[comp.id] ?? 0) * 100)}%</strong>
        </div>
      )}

      {comp.type === 'capacitor' && (
        <div className="flex flex-col gap-1 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">{tr('Tipo:', 'Type:')}</span>
            <select
              aria-label={tr('Tipo de capacitor', 'Capacitor type')}
              value={comp.props?.capacitorKind ?? 'electrolytic'}
              onChange={(e) =>
                onUpdateComponent(comp.id, {
                  props: { ...comp.props, capacitorKind: e.target.value as 'ceramic' | 'electrolytic' },
                })
              }
              className={selectClass}
            >
              <option value="electrolytic">{tr('Eletrolítico (polarizado)', 'Electrolytic (polarized)')}</option>
              <option value="ceramic">{tr('Cerâmico (não polarizado)', 'Ceramic (non-polarized)')}</option>
            </select>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-text-muted">{tr('Capacitância:', 'Capacitance:')}</span>
            <select
              aria-label={tr('Capacitância (µF)', 'Capacitance (µF)')}
              value={comp.props?.capacitanceUf ?? 100}
              onChange={(e) =>
                onUpdateComponent(comp.id, {
                  props: { ...comp.props, capacitanceUf: Number(e.target.value) },
                })
              }
              className={selectClass}
            >
              {[0.1, 1, 10, 47, 100, 470, 1000].map((uf) => (
                <option key={uf} value={uf}>
                  {uf} µF
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {comp.type === 'battery_lipo' && (
        <div className="flex items-center justify-between">
          <span className="text-text-muted">{tr('Pack LiPo:', 'LiPo Pack:')}</span>
          <select
            aria-label={tr('Tensão Pack LiPo', 'LiPo Pack Voltage')}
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
          <span className="text-text-muted">{tr('Saída Regulada:', 'Regulated Output:')}</span>
          <strong className="text-green-400">{tr('5.0 V (máx 1000 mA)', '5.0 V (max 1000 mA)')}</strong>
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
              ? tr('Montado (SPI)', 'Mounted (SPI)')
              : tr('Aguardando SPI/VCC', 'Waiting for SPI/VCC')}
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
              ? `${tr('Ativo', 'Active')} (${telemetry.rfPacketCount} pkts)`
              : tr('Aguardando SPI/3.3V', 'Waiting for SPI/3.3V')}
          </strong>
        </div>
      )}

      {comp.type === 'dht22' && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Temp / Umidade:', 'Temp / Humidity:')}</span>
            <strong>
              {(comp.props?.temperatureC ?? 24).toFixed(1)}°C · {Math.round(comp.props?.humidityPct ?? 55)}%
            </strong>
          </div>
          <input
            type="range"
            aria-label={tr('Temperatura DHT22', 'DHT22 Temperature')}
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
            aria-label={tr('Umidade DHT22', 'DHT22 Humidity')}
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
          <span className="text-text-muted">{tr('Ângulo NEMA 17:', 'NEMA 17 Angle:')}</span>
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
              ? tr('Ativo', 'Active')
              : tr('Aguardando I2C/VCC', 'Waiting for I2C/VCC')}
          </strong>
        </div>
      )}

      {comp.type === 'keypad_4x4' && (
        <div className="flex flex-col gap-1">
          <span className="text-text-muted text-[11px]">
            {tr('Tecla:', 'Key:')} <strong>{comp.props?.pressedKey ?? tr('Nenhuma', 'None')}</strong>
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
        <div className="flex flex-col gap-1.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-text-muted">{tr('Juntas (B/O/C/G):', 'Joints (B/S/E/G):')}</span>
            <strong className="text-accent">
              {Math.round(telemetry.armAngles[comp.id]?.baseDeg ?? 90)}° /{' '}
              {Math.round(telemetry.armAngles[comp.id]?.shoulderDeg ?? 90)}° /{' '}
              {Math.round(telemetry.armAngles[comp.id]?.elbowDeg ?? 90)}° /{' '}
              {Math.round(telemetry.armAngles[comp.id]?.gripDeg ?? 90)}°
            </strong>
          </div>
          <label className="flex items-center justify-between gap-2 cursor-pointer text-text-secondary">
            <span>{tr('Montar no Chassi do Rover', 'Mount on Rover Chassis')}</span>
            <input
              type="checkbox"
              checked={Boolean(comp.props?.mountOnChassis)}
              onChange={(e) =>
                onUpdateComponent(comp.id, {
                  props: { ...comp.props, mountOnChassis: e.target.checked },
                })
              }
            />
          </label>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-text-muted">{tr('Limites das juntas (°):', 'Joint limits (°):')}</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                aria-label={tr('Limite mínimo das juntas do braço (°)', 'Arm joints min limit (°)')}
                min={0}
                max={180}
                value={comp.props?.jointLimitsDeg?.[0] ?? 0}
                onChange={(e) => {
                  const minV = Math.max(0, Math.min(180, Number(e.target.value) || 0));
                  const maxV = Math.max(minV, comp.props?.jointLimitsDeg?.[1] ?? 180);
                  onUpdateComponent(comp.id, {
                    props: { ...comp.props, jointLimitsDeg: [minV, maxV] },
                  });
                }}
                className="w-12 px-1 py-0.5 rounded bg-surface-elevated border border-border-strong text-text-primary text-[11px]"
              />
              <span className="text-text-muted">–</span>
              <input
                type="number"
                aria-label={tr('Limite máximo das juntas do braço (°)', 'Arm joints max limit (°)')}
                min={0}
                max={180}
                value={comp.props?.jointLimitsDeg?.[1] ?? 180}
                onChange={(e) => {
                  const maxV = Math.max(0, Math.min(180, Number(e.target.value) || 180));
                  const minV = Math.min(maxV, comp.props?.jointLimitsDeg?.[0] ?? 0);
                  onUpdateComponent(comp.id, {
                    props: { ...comp.props, jointLimitsDeg: [minV, maxV] },
                  });
                }}
                className="w-12 px-1 py-0.5 rounded bg-surface-elevated border border-border-strong text-text-primary text-[11px]"
              />
            </div>
          </div>
          <span className="text-[10.5px] text-text-muted">
            {tr('Pino TOUCH vai a HIGH quando a garra encosta em um objeto.', 'TOUCH pin goes HIGH when gripper touches an object.')}
          </span>
        </div>
      )}

      {COMPONENT_CATALOG[comp.type].isMcu && (
        <div className="text-[10.5px] text-text-muted">
          {tr('Placa selecionada para edição na aba Código.', 'Board selected for editing in the Code tab.')}
        </div>
      )}

      {getThermalParams(comp.type) && (
        <div className="border-t border-border-subtle pt-1.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-text-muted">{tr('Temperatura:', 'Temperature:')}</span>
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
              <span>{tr('Dissipador', 'Heatsink')}</span>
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
              <span>{tr('Ventilador', 'Fan')}</span>
            </label>
          </div>
        </div>
      )}
    </Panel>
  );
}
