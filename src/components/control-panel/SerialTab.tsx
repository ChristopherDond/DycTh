import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { type PlacedComponent } from '../../catalog/components';
import { useI18n } from '../../i18n';
import { getComponentName } from '../../i18n/content';
import {
  type DiagnosticLogEntry,
  getUsbDriverHint,
  runPhysicalLinkDiagnostic,
} from '../../sim/link/linkDiagnostics';
import type { PhysicalLinkKind, PhysicalLinkMode, PhysicalLinkStatus } from '../../sim/link/types';
import {
  getWebBluetoothUnsupportedReason,
  isWebBluetoothSupported,
} from '../../sim/link/webBluetoothLink';
import {
  getWebSerialUnsupportedReason,
  isWebSerialSupported,
  loadPreferredBaudRate,
  savePreferredBaudRate,
  SERIAL_BAUD_RATES,
} from '../../sim/link/webSerialLink';
import { Badge, Button, cn, getNextTabIndex } from '../../ui';
import { SerialPlotterView } from './SerialPlotterView';

interface SerialTabProps {
  serialLogs: string[];
  activeMcu: PlacedComponent | null;
  physicalLinkStatus: PhysicalLinkStatus;
  physicalLinkKind: PhysicalLinkKind | null;
  physicalLinkError: string | null;
  physicalLinkMode: PhysicalLinkMode;
  running: boolean;
  realTimeFactor: number | null;
  onClearSerial: () => void;
  onConnectSerial: (baudRate: number, mode: PhysicalLinkMode) => void;
  onConnectBle: (mode: PhysicalLinkMode) => void;
  onDisconnectPhysical: () => void;
  onPhysicalModeChange: (mode: PhysicalLinkMode) => void;
  onSendSerial: (text: string) => void;
}

type LineEnding = '\n' | '\r\n' | '';
type SerialView = 'monitor' | 'plotter';

const SERIAL_VIEWS: readonly SerialView[] = ['monitor', 'plotter'];

export function SerialTab({
  serialLogs,
  activeMcu,
  physicalLinkStatus,
  physicalLinkKind,
  physicalLinkError,
  physicalLinkMode,
  running,
  realTimeFactor,
  onClearSerial,
  onConnectSerial,
  onConnectBle,
  onDisconnectPhysical,
  onPhysicalModeChange,
  onSendSerial,
}: SerialTabProps) {
  const { locale, tr } = useI18n();
  const [view, setView] = useState<SerialView>('monitor');
  const [baudRate, setBaudRate] = useState<number>(() => loadPreferredBaudRate());
  const [outgoing, setOutgoing] = useState('');
  const [lineEnding, setLineEnding] = useState<LineEnding>('\n');
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagRunning, setDiagRunning] = useState<PhysicalLinkKind | null>(null);
  const [diagSteps, setDiagSteps] = useState<DiagnosticLogEntry[]>([]);

  const statusLabel: Record<PhysicalLinkStatus, string> = {
    disconnected: tr('Desconectado', 'Disconnected'),
    connecting: tr('Conectando...', 'Connecting...'),
    connected: tr('Conectado', 'Connected'),
    error: tr('Erro', 'Error'),
  };

  const serialSupported = isWebSerialSupported();
  const unsupportedReason = getWebSerialUnsupportedReason();
  const bleSupported = isWebBluetoothSupported();
  const bleUnsupportedReason = getWebBluetoothUnsupportedReason();
  const isConnected = physicalLinkStatus === 'connected';
  const isConnecting = physicalLinkStatus === 'connecting';
  const mcuName = activeMcu
    ? activeMcu.label || getComponentName(activeMcu.type, locale)
    : tr('Nenhuma placa MCU', 'No MCU board');

  const showSlowWarning =
    isConnected && running && realTimeFactor !== null && Number(realTimeFactor.toFixed(2)) < 1;

  const handleBaudChange = (nextBaud: number) => {
    setBaudRate(nextBaud);
    savePreferredBaudRate(nextBaud);
  };

  const handleSendSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!outgoing && lineEnding === '') return;
    onSendSerial(`${outgoing}${lineEnding}`);
    setOutgoing('');
  };

  const handleRunDiagnostic = async (kind: PhysicalLinkKind) => {
    if (diagRunning) return;
    setDiagOpen(true);
    setDiagRunning(kind);
    setDiagSteps([]);
    try {
      await runPhysicalLinkDiagnostic({
        kind,
        baudRate,
        locale,
        onUpdate: (nextSteps) => setDiagSteps(nextSteps),
      });
    } finally {
      setDiagRunning(null);
    }
  };

  const handleViewKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const nextIdx = getNextTabIndex(idx, e.key, SERIAL_VIEWS.length);
    if (nextIdx === null) return;
    e.preventDefault();
    setView(SERIAL_VIEWS[nextIdx]);
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx]?.focus();
  };

  return (
    <div className="flex flex-col flex-1 min-h-[240px] gap-2">
      <div className="flex justify-between items-center gap-2">
        <div
          role="tablist"
          aria-label={tr('Visualização serial', 'Serial view')}
          className="inline-flex items-center gap-0.5 p-0.5 rounded bg-surface-deep border border-border-subtle"
        >
          {SERIAL_VIEWS.map((tabId, idx) => {
            const active = view === tabId;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => setView(tabId)}
                onKeyDown={(e) => handleViewKeyDown(e, idx)}
                className={cn(
                  'px-2 py-0.5 rounded text-[11px] border cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
                  active
                    ? 'border-accent bg-surface-elevated text-text-primary font-semibold'
                    : 'border-transparent bg-transparent text-text-muted hover:text-text-secondary',
                )}
              >
                {tabId === 'monitor' ? 'Monitor' : 'Plotter'}
              </button>
            );
          })}
        </div>
        {view === 'monitor' && (
          <Button size="xs" variant="ghost" onClick={onClearSerial}>
            {tr('Limpar', 'Clear')}
          </Button>
        )}
      </div>

      {view === 'plotter' ? (
        <div
          role="tabpanel"
          aria-label="Serial Plotter"
          className="flex flex-col flex-1 min-h-0"
        >
          <SerialPlotterView serialLogs={serialLogs} onClear={onClearSerial} />
        </div>
      ) : (
        <>

      {/* Physical hardware USB Serial bridge */}
      <div className="p-2 rounded-md bg-surface-panel border border-border-subtle flex flex-col gap-1.5 text-[11px]">
        <div className="flex items-center justify-between gap-1.5">
          <span className="font-semibold text-text-secondary truncate">
            {tr('Hardware USB', 'USB Hardware')} ({mcuName})
          </span>
          <Badge
            tone={
              isConnected
                ? 'success'
                : physicalLinkStatus === 'error'
                  ? 'danger'
                  : physicalLinkStatus === 'connecting'
                    ? 'warning'
                    : 'neutral'
            }
          >
            {isConnected && physicalLinkKind
              ? `${physicalLinkKind.toUpperCase()} ${tr('conectado', 'connected')}`
              : statusLabel[physicalLinkStatus]}
          </Badge>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            aria-label={tr('Modo da conexão física', 'Physical connection mode')}
            value={physicalLinkMode}
            onChange={(e) => onPhysicalModeChange(e.target.value as PhysicalLinkMode)}
            className="px-1.5 py-1 rounded bg-surface-deep border border-border-strong text-text-primary text-[11px]"
          >
            <option value="mirror">{tr('Espelhar (TX ↔ RX)', 'Mirror (TX ↔ RX)')}</option>
            <option value="monitor">{tr('Monitor (só leitura)', 'Monitor (read-only)')}</option>
          </select>

          <select
            aria-label={tr('Baud rate serial', 'Serial baud rate')}
            value={baudRate}
            disabled={isConnected || isConnecting}
            onChange={(e) => handleBaudChange(Number(e.target.value))}
            className="px-1.5 py-1 rounded bg-surface-deep border border-border-strong text-text-primary text-[11px] disabled:opacity-60"
          >
            {SERIAL_BAUD_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate} baud
              </option>
            ))}
          </select>

          {isConnected ? (
            <Button size="xs" variant="danger" onClick={onDisconnectPhysical} className="ml-auto">
              {tr('Desconectar', 'Disconnect')}
            </Button>
          ) : (
            <div className="flex items-center gap-1 ml-auto flex-wrap">
              <Button
                size="xs"
                variant="primary"
                disabled={!serialSupported || isConnecting}
                title={unsupportedReason ?? tr('Selecionar porta USB serial no navegador', 'Select browser USB serial port')}
                onClick={() => onConnectSerial(baudRate, physicalLinkMode)}
              >
                {isConnecting ? tr('Conectando...', 'Connecting...') : tr('Conectar placa física', 'Connect physical board')}
              </Button>
              <Button
                size="xs"
                disabled={!bleSupported || isConnecting}
                title={
                  bleUnsupportedReason ??
                  tr(
                    'Conectar periférico BLE via Nordic UART Service (Chromium desktop/Android)',
                    'Connect BLE peripheral via Nordic UART Service (Chromium desktop/Android)',
                  )
                }
                onClick={() => onConnectBle(physicalLinkMode)}
              >
                {tr('Conectar BLE', 'Connect BLE')}
              </Button>
            </div>
          )}
        </div>

        {!serialSupported && unsupportedReason && (
          <p className="m-0 text-[10.5px] text-amber-300 leading-snug">{unsupportedReason}</p>
        )}

        {!bleSupported && bleUnsupportedReason ? (
          <p className="m-0 text-[10.5px] text-amber-300 leading-snug">{bleUnsupportedReason}</p>
        ) : (
          <p className="m-0 text-[10px] text-text-muted leading-snug">
            {tr(
              'BLE UART (NUS): funciona só em Chromium desktop/Android; sem iOS nem Bluetooth Classic/SPP.',
              'BLE UART (NUS): Chromium desktop/Android only; no iOS or Bluetooth Classic/SPP.',
            )}
          </p>
        )}

        {physicalLinkError && (
          <div
            role="alert"
            className="px-2 py-1 rounded bg-red-950 border border-danger text-red-200 text-[10.5px]"
          >
            {physicalLinkError}
          </div>
        )}

        {showSlowWarning && realTimeFactor !== null && (
          <div
            role="status"
            className="px-2 py-1 rounded bg-amber-950 border border-warning text-amber-200 text-[10.5px]"
          >
            {tr(
              `Simulação em ${realTimeFactor.toFixed(2)}× (< 1× tempo real). A placa física executa em 1× e pode ficar adiantada.`,
              `Simulation at ${realTimeFactor.toFixed(2)}× (< 1× real-time). Physical board runs at 1× and may drift ahead.`,
            )}
          </div>
        )}

        {/* Guided USB / BLE diagnostic assistant */}
        <div className="border-t border-border-subtle pt-1.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setDiagOpen((v) => !v)}
              aria-expanded={diagOpen}
              className="bg-transparent border-0 p-0 text-left text-[11px] font-medium text-accent cursor-pointer hover:underline"
            >
              {diagOpen ? '▾' : '▸'} {tr('Testar porta USB / BLE', 'Test USB / BLE port')}
            </button>
            <div className="flex items-center gap-1">
              <Button
                size="xs"
                disabled={isConnected || isConnecting || diagRunning !== null}
                title={
                  isConnected
                    ? tr('Desconecte a placa antes de rodar o diagnóstico.', 'Disconnect the board before running diagnostics.')
                    : tr('Executar teste guiado de permissão, abertura e eco USB', 'Run guided USB permission, open, and echo test')
                }
                onClick={() => void handleRunDiagnostic('serial')}
              >
                {diagRunning === 'serial' ? tr('Testando USB...', 'Testing USB...') : tr('Testar USB', 'Test USB')}
              </Button>
              <Button
                size="xs"
                disabled={isConnected || isConnecting || diagRunning !== null}
                title={
                  isConnected
                    ? tr('Desconecte a placa antes de rodar o diagnóstico.', 'Disconnect the board before running diagnostics.')
                    : tr('Executar teste guiado de permissão, GATT e eco BLE NUS', 'Run guided BLE NUS permission, GATT, and echo test')
                }
                onClick={() => void handleRunDiagnostic('ble')}
              >
                {diagRunning === 'ble' ? tr('Testando BLE...', 'Testing BLE...') : tr('Testar BLE', 'Test BLE')}
              </Button>
            </div>
          </div>

          {diagOpen && (
            <div className="p-1.5 rounded bg-surface-deep border border-border-subtle flex flex-col gap-1.5 text-[10.5px]">
              {diagSteps.length === 0 ? (
                <p className="m-0 text-text-muted leading-snug">
                  {tr(
                    'Verifica passo a passo: navegador/HTTPS, permissão da porta, conflito de porta ocupada e teste de eco/loopback (DYCTH_PING).',
                    'Checks step by step: browser/HTTPS, port permission, busy-port conflicts, and echo/loopback test (DYCTH_PING).',
                  )}
                </p>
              ) : (
                <ol
                  aria-label={tr('Log de diagnóstico USB e BLE', 'USB and BLE diagnostic log')}
                  aria-live="polite"
                  className="m-0 pl-0 list-none flex flex-col gap-1"
                >
                  {diagSteps.map((step) => (
                    <li
                      key={step.id}
                      className="px-1.5 py-1 rounded bg-surface-panel border border-border-subtle flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-medium text-text-primary">{step.title}</span>
                        <Badge
                          tone={
                            step.status === 'pass'
                              ? 'success'
                              : step.status === 'fail'
                                ? 'danger'
                                : step.status === 'warn'
                                  ? 'warning'
                                  : 'info'
                          }
                        >
                          {step.status === 'pass'
                            ? 'OK'
                            : step.status === 'fail'
                              ? tr('Falha', 'Fail')
                              : step.status === 'warn'
                                ? tr('Aviso', 'Warn')
                                : '...'}
                        </Badge>
                      </div>
                      <span className="text-text-secondary leading-snug">{step.detail}</span>
                      {step.hint && (
                        <span className="text-amber-300 leading-snug">{step.hint}</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              <p className="m-0 text-[10px] text-text-muted leading-snug border-t border-border-subtle pt-1">
                {getUsbDriverHint(locale)}
              </p>
            </div>
          )}
        </div>
      </div>

      <div
        role="log"
        aria-live="polite"
        className="flex-1 min-h-[120px] p-2 rounded-md bg-surface-deep border border-border-subtle font-mono text-[11px] text-green-400 overflow-y-auto whitespace-pre-wrap"
      >
        {serialLogs.length === 0
          ? tr(
              'Nenhuma saída serial ainda. Inicie a simulação ou conecte uma placa física.',
              'No serial output yet. Start the simulation or connect a physical board.',
            )
          : serialLogs.slice(-80).join('\n')}
      </div>

      <form onSubmit={handleSendSubmit} className="flex items-center gap-1">
        <input
          type="text"
          aria-label={tr('Enviar para a serial', 'Send to serial')}
          placeholder={tr('Enviar para a serial...', 'Send to serial...')}
          value={outgoing}
          onChange={(e) => setOutgoing(e.target.value)}
          className="flex-1 min-w-0 px-2 py-1 rounded bg-surface-deep border border-border-strong text-text-primary text-[11px] font-mono"
        />
        <select
          aria-label={tr('Final de linha serial', 'Serial line ending')}
          value={lineEnding}
          onChange={(e) => setLineEnding(e.target.value as LineEnding)}
          className="px-1.5 py-1 rounded bg-surface-deep border border-border-strong text-text-primary text-[10.5px]"
        >
          <option value={'\n'}>NL</option>
          <option value={'\r\n'}>CR+NL</option>
          <option value="">{tr('Sem', 'None')}</option>
        </select>
        <Button type="submit" size="xs" variant="primary">
          {tr('Enviar', 'Send')}
        </Button>
      </form>
        </>
      )}
    </div>
  );
}
