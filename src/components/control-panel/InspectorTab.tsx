import type { KeyboardEvent } from 'react';
import { type PlacedComponent, type WireConnection } from '../../catalog/components';
import { useI18n } from '../../i18n';
import { getComponentName, localizeFault } from '../../i18n/content';
import { bomToCsv, buildBomRows } from '../../projects/bom';
import {
  type RobotAssemblySpec,
  updateAssemblyJoint,
  updateAssemblyLink,
} from '../../scene/robotAssembly';
import { DEFAULT_MOTOR_GEAR_RATIO } from '../../sim/hbridge';
import type { SimTelemetry } from '../../sim/simBridge';
import { getThermalParams } from '../../sim/thermal';
import { Button, cn, Panel } from '../../ui';

interface InspectorTabProps {
  telemetry: SimTelemetry;
  components: PlacedComponent[];
  wires: WireConnection[];
  selectedComponentId: string | null;
  selectedWireId: string | null;
  robotAssembly?: RobotAssemblySpec | null;
  onRobotAssemblyChange?: (next: RobotAssemblySpec | null) => void;
  onSelectComponent: (id: string | null) => void;
  onSelectWire: (id: string | null) => void;
  onDeleteComponent: (id: string) => void;
  onDeleteWire: (id: string) => void;
  onShowIn3D?: (targets: string[]) => void;
  onAmbientTempChange?: (tempC: number) => void;
}

export function getNextPartIndex(currentIndex: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowDown') return (currentIndex + 1 + count) % count;
  if (key === 'ArrowUp') return (currentIndex - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export function InspectorTab({
  telemetry,
  components,
  wires,
  selectedComponentId,
  selectedWireId,
  robotAssembly = null,
  onRobotAssemblyChange,
  onSelectComponent,
  onSelectWire,
  onDeleteComponent,
  onDeleteWire,
  onShowIn3D,
  onAmbientTempChange,
}: InspectorTabProps) {
  const { locale, isEn, tr } = useI18n();
  const faultCount = telemetry.faults.length;
  const hasErrorFault = telemetry.faults.some((f) => f.severity === 'error');
  const bomRows = buildBomRows(components, locale);
  const thermalComponents = components.filter((c) => getThermalParams(c.type) !== null);
  const ambientTempC = telemetry.ambientTempC ?? 25;

  const handleExportBomCsv = () => {
    const csv = bomToCsv(bomRows, locale);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isEn ? 'bill-of-materials-bom.csv' : 'lista-de-materiais-bom.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleComponentKeyDown = (idx: number, compId: string, e: KeyboardEvent<HTMLButtonElement>) => {
    const nextIdx = getNextPartIndex(idx, e.key, components.length);
    if (nextIdx !== null) {
      e.preventDefault();
      const target = components[nextIdx];
      onSelectWire(null);
      onSelectComponent(target.id);
      const list = e.currentTarget.closest('[role="listbox"]');
      const buttons = list?.querySelectorAll<HTMLButtonElement>('[data-part-option="true"]');
      buttons?.[nextIdx]?.focus();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onDeleteComponent(compId);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 text-xs">
      {/* Faults summary */}
      <Panel
        className={cn(
          'gap-1.5',
          faultCount > 0 ? (hasErrorFault ? 'border-danger' : 'border-warning') : 'border-border-subtle',
        )}
      >
        <div className={cn('font-semibold', faultCount > 0 ? 'text-red-300' : 'text-green-400')}>
          {tr('Diagnóstico Elétrico & Térmico', 'Electrical & Thermal Diagnostics')} ({faultCount})
        </div>
        <div className="flex justify-between text-[11px] text-text-muted">
          <span>{tr('Orçamento de Energia:', 'Power Budget:')}</span>
          <strong className={telemetry.powerBudget.overloaded ? 'text-red-400' : 'text-accent'}>
            {telemetry.powerBudget.totalLoadMa} / {telemetry.powerBudget.maxSupplyMa} mA
          </strong>
        </div>
        {(telemetry.spiBindings.length > 0 || telemetry.uartLinks.length > 0) && (
          <div className="flex justify-between text-[11px] text-text-muted">
            <span>{tr('Barramentos Ativos:', 'Active Buses:')}</span>
            <strong className="text-text-secondary">
              SPI: {telemetry.spiBindings.length} · UART: {telemetry.uartLinks.length}
            </strong>
          </div>
        )}
        {faultCount === 0 ? (
          <div className="text-[11.5px] text-text-muted">
            {tr(
              'Nenhuma falha elétrica ou térmica detectada no circuito.',
              'No electrical or thermal faults detected in the circuit.',
            )}
          </div>
        ) : (
          telemetry.faults.map((rawFault) => {
            const f = localizeFault(rawFault, locale);
            const targets = f.targets?.length ? f.targets : f.componentId ? [f.componentId] : [];
            return (
              <div
                key={f.id}
                role="alert"
                className={cn(
                  'px-2 py-1.5 rounded text-red-50 text-[11px] flex flex-col gap-1',
                  f.severity === 'error' ? 'bg-red-900/50' : 'bg-amber-900/45',
                )}
              >
                <div className="font-semibold">{f.message}</div>
                {f.explanation && <div className="text-red-100/90">{f.explanation}</div>}
                {f.suggestedAction && <div className="text-amber-200">{f.suggestedAction}</div>}
                {onShowIn3D && targets.length > 0 && (
                  <div>
                    <Button
                      size="xs"
                      onClick={() => onShowIn3D(targets)}
                      className="text-[10.5px]"
                    >
                      {tr('Mostrar no 3D', 'Show in 3D')}
                    </Button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </Panel>

      {/* Thermal monitoring & ambient temperature */}
      <Panel className="gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-accent">{tr('Monitoramento Térmico', 'Thermal Monitoring')}</span>
          <span className="text-[11px] font-mono text-text-secondary">
            T_amb: {ambientTempC.toFixed(0)} °C
          </span>
        </div>
        {onAmbientTempChange && (
          <div className="flex items-center gap-2 text-[11px] text-text-muted">
            <label htmlFor="ambient-temp-slider" className="shrink-0">
              {tr('Ambiente:', 'Ambient:')}
            </label>
            <input
              id="ambient-temp-slider"
              type="range"
              aria-label={tr('Temperatura ambiente (°C)', 'Ambient temperature (°C)')}
              min={-10}
              max={60}
              step={1}
              value={ambientTempC}
              onChange={(e) => onAmbientTempChange(Number(e.target.value))}
              className="flex-1"
            />
          </div>
        )}
        {thermalComponents.length === 0 ? (
          <div className="text-[11px] text-text-muted">
            {tr('Nenhum componente dissipador na bancada.', 'No heat-dissipating components on the workbench.')}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {thermalComponents.map((c) => {
              const st = telemetry.thermalStates?.[c.id];
              const params = getThermalParams(c.type)!;
              const tempC = st?.tempC ?? ambientTempC;
              const powerW = st?.powerW ?? 0;
              const tMaxC = st?.tMaxC ?? params.tMaxC;
              const overheating = Boolean(st?.overheating);
              const warm = !overheating && tempC > ambientTempC + (tMaxC - ambientTempC) * 0.55;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectWire(null);
                    onSelectComponent(c.id);
                  }}
                  className="flex items-center justify-between gap-1.5 px-1.5 py-1 rounded border border-border-subtle bg-surface-base hover:border-accent text-left text-[11px] cursor-pointer"
                >
                  <span className="truncate text-text-primary">
                    {c.label}
                    {(c.props?.heatsink || c.props?.fan) && (
                      <span className="ml-1 text-[9.5px] text-sky-400">
                        {c.props?.heatsink ? (isEn ? '[HS]' : '[D]') : ''}
                        {c.props?.fan ? (isEn ? '[F]' : '[V]') : ''}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-mono text-[10.5px]">
                    <span className="text-text-muted mr-1.5">{powerW.toFixed(2)}W</span>
                    <strong
                      className={
                        overheating ? 'text-red-400' : warm ? 'text-amber-400' : 'text-green-400'
                      }
                    >
                      {tempC.toFixed(1)}°C
                    </strong>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Panel>

      {/* Components list (keyboard-navigable) */}
      <Panel className="gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-accent">
            {tr('Peças na Bancada', 'Parts on Workbench')} ({components.length})
          </span>
          <span className="text-[10px] text-text-muted">↑↓ · R · Del</span>
        </div>
        {components.length === 0 ? (
          <div className="text-[11.5px] text-text-muted">
            {tr(
              'Bancada vazia. Adicione peças pela paleta à esquerda.',
              'Empty workbench. Add parts from the palette on the left.',
            )}
          </div>
        ) : (
          <div role="listbox" aria-label={tr('Peças na Bancada', 'Parts on Workbench')} className="flex flex-col gap-1">
            {components.map((c, idx) => {
              const isSel = c.id === selectedComponentId;
              const st = telemetry.thermalStates?.[c.id];
              const showTemp = st && (st.overheating || st.tempC >= ambientTempC + 5);
              return (
                <div
                  key={c.id}
                  className={cn(
                    'flex items-center justify-between gap-1.5 px-1.5 py-1 rounded border',
                    isSel ? 'bg-sky-950 border-accent' : 'bg-surface-base border-border-subtle',
                  )}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSel}
                    data-part-option="true"
                    onClick={() => {
                      onSelectWire(null);
                      onSelectComponent(c.id);
                    }}
                    onKeyDown={(e) => handleComponentKeyDown(idx, c.id, e)}
                    className="flex-1 text-left bg-transparent border-0 text-text-primary text-[11.5px] cursor-pointer p-0 truncate"
                  >
                    {c.label}{' '}
                    <span className="text-text-muted text-[10px]">
                      ({getComponentName(c.type, locale).split(' ')[0]})
                    </span>
                  </button>
                  {showTemp && (
                    <span
                      className={cn(
                        'font-mono text-[10px] shrink-0',
                        st.overheating ? 'text-red-400 font-semibold' : 'text-amber-400',
                      )}
                    >
                      {st.tempC.toFixed(0)}°C
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteComponent(c.id)}
                    aria-label={tr(`Excluir ${c.label}`, `Delete ${c.label}`)}
                    title={tr('Excluir peça', 'Delete part')}
                    className="bg-transparent border-0 text-red-400 cursor-pointer text-xs px-1 hover:text-red-300"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {/* Wires list */}
      <Panel className="gap-1">
        <div className="font-semibold text-accent">
          {tr('Fios Conectados', 'Connected Wires')} ({wires.length})
        </div>
        {wires.length === 0 ? (
          <div className="text-[11.5px] text-text-muted">
            {tr(
              'Nenhum fio conectado. Clique em dois pinos na bancada 3D.',
              'No wires connected. Click two pins on the 3D workbench.',
            )}
          </div>
        ) : (
          wires.map((w) => {
            const isSel = w.id === selectedWireId;
            return (
              <div
                key={w.id}
                className={cn(
                  'flex items-center justify-between gap-1.5 px-1.5 py-1 rounded border',
                  isSel ? 'bg-sky-950 border-accent' : 'bg-surface-base border-border-subtle',
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectComponent(null);
                    onSelectWire(w.id);
                  }}
                  className="flex-1 text-left bg-transparent border-0 text-text-primary text-[11px] cursor-pointer p-0 flex items-center gap-1.5"
                >
                  <span
                    className="w-2 h-2 rounded-full border border-slate-500 shrink-0"
                    style={{ backgroundColor: w.color }}
                  />
                  <span>
                    {w.fromPinId} ↔ {w.toPinId}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteWire(w.id)}
                  aria-label={tr(`Excluir fio ${w.fromPinId} para ${w.toPinId}`, `Delete wire ${w.fromPinId} to ${w.toPinId}`)}
                  title={tr('Excluir fio', 'Delete wire')}
                  className="bg-transparent border-0 text-red-400 cursor-pointer text-xs px-1 hover:text-red-300"
                >
                  ×
                </button>
              </div>
            );
          })
        )}
      </Panel>

      {/* Modular Mechanism Link & Joint Physics Parameters */}
      {robotAssembly && onRobotAssemblyChange && (
        <Panel className="gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-accent">
              {tr('Física do Mecanismo', 'Mechanism Physics')} ({robotAssembly.name})
            </span>
          </div>
          <div className="flex flex-col gap-1.5 text-[10.5px]">
            <span className="text-text-muted font-medium">
              {tr('Elos (massa e raio)', 'Links (mass & radius)')}
            </span>
            {robotAssembly.links.map((link) => {
              const isWheelLike = link.shape === 'sphere' || link.shape === 'cylinder';
              const radiusMm = Math.round(link.halfExtents[0] * 1000);
              return (
                <div
                  key={link.id}
                  className="px-1.5 py-1 rounded bg-surface-base border border-border-subtle flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-text-primary font-medium truncate">
                      {link.label} {link.fixed ? tr('(fixo)', '(fixed)') : ''}
                    </span>
                    {!link.fixed && (
                      <label className="inline-flex items-center gap-1 text-text-muted">
                        <span>{tr('Massa', 'Mass')}</span>
                        <input
                          type="number"
                          aria-label={tr(`Massa do elo ${link.label} (kg)`, `Link ${link.label} mass (kg)`)}
                          min={0.02}
                          max={20}
                          step={0.05}
                          value={Number(link.mass.toFixed(2))}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            onRobotAssemblyChange(updateAssemblyLink(robotAssembly, link.id, { mass: val }));
                          }}
                          className="w-14 px-1 py-0.5 rounded bg-surface-elevated border border-border-strong text-text-primary text-[10.5px]"
                        />
                        <span>kg</span>
                      </label>
                    )}
                  </div>
                  {isWheelLike && (
                    <div className="flex items-center justify-between gap-1.5 text-text-muted">
                      <span>{tr('Raio da roda:', 'Wheel radius:')}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="range"
                          aria-label={tr(`Raio do elo ${link.label} (mm)`, `Link ${link.label} radius (mm)`)}
                          min={15}
                          max={120}
                          step={1}
                          value={radiusMm}
                          onChange={(e) =>
                            onRobotAssemblyChange(
                              updateAssemblyLink(robotAssembly, link.id, {
                                wheelRadiusM: Number(e.target.value) / 1000,
                              }),
                            )
                          }
                          className="w-24"
                        />
                        <strong className="text-text-primary font-mono w-11 text-right">{radiusMm} mm</strong>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {robotAssembly.joints.filter((j) => j.kind !== 'fixed').length > 0 && (
              <>
                <span className="text-text-muted font-medium pt-0.5">
                  {tr('Juntas (redução e limites)', 'Joints (gear ratio & limits)')}
                </span>
                {robotAssembly.joints
                  .filter((j) => j.kind !== 'fixed')
                  .map((j) => {
                    const isMotor = j.actuatorKind === 'motor_left' || j.actuatorKind === 'motor_right';
                    const isPrismatic = j.kind === 'prismatic';
                    const loVal = j.limits
                      ? isPrismatic
                        ? Math.round(j.limits[0] * 1000)
                        : Math.round((j.limits[0] * 180) / Math.PI)
                      : isPrismatic
                        ? 0
                        : -90;
                    const hiVal = j.limits
                      ? isPrismatic
                        ? Math.round(j.limits[1] * 1000)
                        : Math.round((j.limits[1] * 180) / Math.PI)
                      : isPrismatic
                        ? 140
                        : 90;
                    return (
                      <div
                        key={j.id}
                        className="px-1.5 py-1 rounded bg-surface-base border border-border-subtle flex flex-col gap-1"
                      >
                        <span className="text-text-primary font-medium truncate">{j.label}</span>
                        {isMotor ? (
                          <div className="flex items-center justify-between gap-1.5 text-text-muted">
                            <span>{tr('Redução:', 'Gear ratio:')}</span>
                            <div className="flex items-center gap-1">
                              <input
                                type="range"
                                aria-label={tr(`Redução do motor na junta ${j.label}`, `Motor gear ratio on joint ${j.label}`)}
                                min={15}
                                max={150}
                                step={1}
                                value={Math.round(j.gearRatio ?? DEFAULT_MOTOR_GEAR_RATIO)}
                                onChange={(e) =>
                                  onRobotAssemblyChange(
                                    updateAssemblyJoint(robotAssembly, j.id, {
                                      gearRatio: Number(e.target.value),
                                    }),
                                  )
                                }
                                className="w-24"
                              />
                              <strong className="text-text-primary font-mono w-10 text-right">
                                {Math.round(j.gearRatio ?? DEFAULT_MOTOR_GEAR_RATIO)}:1
                              </strong>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-1.5 text-text-muted">
                            <span>{isPrismatic ? tr('Limites (mm):', 'Limits (mm):') : tr('Limites (°):', 'Limits (°):')}</span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                aria-label={tr(`Limite mínimo da junta ${j.label}`, `Joint ${j.label} min limit`)}
                                value={loVal}
                                onChange={(e) => {
                                  const raw = Number(e.target.value);
                                  if (!Number.isFinite(raw)) return;
                                  const nextLo = isPrismatic ? raw / 1000 : (raw * Math.PI) / 180;
                                  const curHi = isPrismatic ? hiVal / 1000 : (hiVal * Math.PI) / 180;
                                  onRobotAssemblyChange(
                                    updateAssemblyJoint(robotAssembly, j.id, {
                                      limits: [nextLo, Math.max(nextLo, curHi)],
                                    }),
                                  );
                                }}
                                className="w-12 px-1 py-0.5 rounded bg-surface-elevated border border-border-strong text-text-primary text-[10.5px]"
                              />
                              <span>–</span>
                              <input
                                type="number"
                                aria-label={tr(`Limite máximo da junta ${j.label}`, `Joint ${j.label} max limit`)}
                                value={hiVal}
                                onChange={(e) => {
                                  const raw = Number(e.target.value);
                                  if (!Number.isFinite(raw)) return;
                                  const nextHi = isPrismatic ? raw / 1000 : (raw * Math.PI) / 180;
                                  const curLo = isPrismatic ? loVal / 1000 : (loVal * Math.PI) / 180;
                                  onRobotAssemblyChange(
                                    updateAssemblyJoint(robotAssembly, j.id, {
                                      limits: [Math.min(curLo, nextHi), nextHi],
                                    }),
                                  );
                                }}
                                className="w-12 px-1 py-0.5 rounded bg-surface-elevated border border-border-strong text-text-primary text-[10.5px]"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </>
            )}
          </div>
        </Panel>
      )}

      {/* BOM (Bill of Materials) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            {tr(`Lista de Materiais — BOM (${bomRows.length} itens)`, `Bill of Materials — BOM (${bomRows.length} items)`)}
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">
                {tr('Nenhum componente para listar.', 'No components to list.')}
              </div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">{tr('Peça', 'Part')}</th>
                      <th className="py-1 text-right">{tr('Qtd', 'Qty')}</th>
                      <th className="py-1 text-right">{tr('Detalhes', 'Details')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{getComponentName(row.type, locale)}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  {tr('Exportar BOM (.csv)', 'Export BOM (.csv)')}
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
  );
}
