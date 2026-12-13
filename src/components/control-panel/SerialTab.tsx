import { useState, type FormEvent } from 'react';
import { type PlacedComponent } from '../../catalog/components';
import { useI18n } from '../../i18n';
import { getComponentName } from '../../i18n/content';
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
import { Badge, Button } from '../../ui';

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
  const [baudRate, setBaudRate] = useState<number>(() => loadPreferredBaudRate());
  const [outgoing, setOutgoing] = useState('');
  const [lineEnding, setLineEnding] = useState<LineEnding>('\n');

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

  return (
    <div className="flex flex-col flex-1 min-h-[240px] gap-2">
      <div className="flex justify-between items-center">
        <span className="text-xs font-semibold text-text-muted">Serial Monitor</span>
        <Button size="xs" variant="ghost" onClick={onClearSerial}>
          {tr('Limpar', 'Clear')}
        </Button>
      </div>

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
    </div>
  );
}
