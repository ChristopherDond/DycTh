import type { KeyboardEvent } from 'react';
import { COMPONENT_CATALOG, type PlacedComponent, type WireConnection } from '../../catalog/components';
import { bomToCsv, buildBomRows } from '../../projects/bom';
import type { SimTelemetry } from '../../sim/simBridge';
import { Button, cn, Panel } from '../../ui';

interface InspectorTabProps {
  telemetry: SimTelemetry;
  components: PlacedComponent[];
  wires: WireConnection[];
  selectedComponentId: string | null;
  selectedWireId: string | null;
  onSelectComponent: (id: string | null) => void;
  onSelectWire: (id: string | null) => void;
  onDeleteComponent: (id: string) => void;
  onDeleteWire: (id: string) => void;
  onShowIn3D?: (targets: string[]) => void;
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
  onSelectComponent,
  onSelectWire,
  onDeleteComponent,
  onDeleteWire,
  onShowIn3D,
}: InspectorTabProps) {
  const faultCount = telemetry.faults.length;
  const hasErrorFault = telemetry.faults.some((f) => f.severity === 'error');
  const bomRows = buildBomRows(components);

  const handleExportBomCsv = () => {
    const csv = bomToCsv(bomRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lista-de-materiais-bom.csv';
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
          Diagnóstico Elétrico ({faultCount})
          {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
        <div className="flex justify-between text-[11px] text-text-muted">
          <span>Orçamento de Energia:</span>
          <strong className={telemetry.powerBudget.overloaded ? 'text-red-400' : 'text-accent'}>
            {telemetry.powerBudget.totalLoadMa} / {telemetry.powerBudget.maxSupplyMa} mA
          </strong>
          {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
        {(telemetry.spiBindings.length > 0 || telemetry.uartLinks.length > 0) && (
          <div className="flex justify-between text-[11px] text-text-muted">
            <span>Barramentos Ativos:</span>
            <strong className="text-text-secondary">
              SPI: {telemetry.spiBindings.length} · UART: {telemetry.uartLinks.length}
            </strong>
            {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
        )}
        {faultCount === 0 ? (
          <div className="text-[11.5px] text-text-muted">Nenhuma falha elétrica detectada no circuito.</div>
        ) : (
          telemetry.faults.map((f) => {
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
                      Mostrar no 3D
                    </Button>
                    {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
                )}
                {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
            );
          })
        )}
      </Panel>

      {/* Components list (keyboard-navigable) */}
      <Panel className="gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-accent">Peças na Bancada ({components.length})</span>
          <span className="text-[10px] text-text-muted">↑↓ · R · Del</span>
          {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
        {components.length === 0 ? (
          <div className="text-[11.5px] text-text-muted">Bancada vazia. Adicione peças pela paleta à esquerda.</div>
        ) : (
          <div role="listbox" aria-label="Peças na Bancada" className="flex flex-col gap-1">
            {components.map((c, idx) => {
              const isSel = c.id === selectedComponentId;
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
                    className="flex-1 text-left bg-transparent border-0 text-text-primary text-[11.5px] cursor-pointer p-0"
                  >
                    {c.label}{' '}
                    <span className="text-text-muted text-[10px]">
                      ({COMPONENT_CATALOG[c.type].name.split(' ')[0]})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteComponent(c.id)}
                    aria-label={`Excluir ${c.label}`}
                    title="Excluir peça"
                    className="bg-transparent border-0 text-red-400 cursor-pointer text-xs px-1 hover:text-red-300"
                  >
                    ×
                  </button>
                  {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
              );
            })}
            {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
        )}
      </Panel>

      {/* Wires list */}
      <Panel className="gap-1">
        <div className="font-semibold text-accent">Fios Conectados ({wires.length})</div>
        {wires.length === 0 ? (
          <div className="text-[11.5px] text-text-muted">Nenhum fio conectado. Clique em dois pinos na bancada 3D.</div>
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
                  aria-label={`Excluir fio ${w.fromPinId} para ${w.toPinId}`}
                  title="Excluir fio"
                  className="bg-transparent border-0 text-red-400 cursor-pointer text-xs px-1 hover:text-red-300"
                >
                  ×
                </button>
                {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
            );
          })
        )}
      </Panel>
      {/* BOM (Lista de Materiais) */}
      <Panel className="gap-1.5">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">
            Lista de Materiais — BOM ({bomRows.length} itens)
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            {bomRows.length === 0 ? (
              <div className="text-[11px] text-text-muted">Nenhum componente para listar.</div>
            ) : (
              <>
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border-subtle">
                      <th className="py-1">Peça</th>
                      <th className="py-1 text-right">Qtd</th>
                      <th className="py-1 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomRows.map((row) => (
                      <tr key={`${row.type}-${row.details}`} className="border-b border-border-subtle/50 text-text-secondary">
                        <td className="py-1 pr-1">{row.name}</td>
                        <td className="py-1 text-right font-mono">{row.quantity}</td>
                        <td className="py-1 text-right text-text-muted">{row.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button size="xs" onClick={handleExportBomCsv} className="self-end text-[10.5px]">
                  Exportar BOM (.csv)
                </Button>
              </>
            )}
          </div>
        </details>
      </Panel>
    </div>
  );
}
