import { useState, type FormEvent } from 'react';
import { useI18n } from '../i18n';
import type { IotEvent } from '../sim/iot/mqttBridge';
import type { MqttWsStatus } from '../sim/iot/mqttWsClient';
import { Badge, Button, Panel, cn } from '../ui';

export interface MqttConnectOptions {
  username?: string;
  password?: string;
  prefix?: string;
}

interface IotTelemetryPanelProps {
  iotLogs: IotEvent[];
  wsUrl: string;
  wsConnected: boolean;
  wsStatus?: MqttWsStatus;
  wsError?: string | null;
  mqttPrefix?: string;
  onConnectWs: (url: string, options?: MqttConnectOptions) => void;
  onDisconnectWs?: () => void;
  onPublishMqtt: (topic: string, payload: string) => void;
}

export function IotTelemetryPanel({
  iotLogs,
  wsUrl,
  wsConnected,
  wsStatus,
  wsError = null,
  mqttPrefix = '',
  onConnectWs,
  onDisconnectWs,
  onPublishMqtt,
}: IotTelemetryPanelProps) {
  const { tr } = useI18n();
  const mqttStatusLabel: Record<MqttWsStatus, string> = {
    disconnected: tr('Virtual Local (1883)', 'Local Virtual (1883)'),
    connecting: tr('Conectando...', 'Connecting...'),
    connected: tr('Broker WSS Conectado', 'WSS Broker Connected'),
    reconnecting: tr('Reconectando...', 'Reconnecting...'),
    error: tr('Erro de Conexão', 'Connection Error'),
  };
  const effectiveStatus: MqttWsStatus = wsStatus ?? (wsConnected ? 'connected' : 'disconnected');
  const [urlInput, setUrlInput] = useState(wsUrl);
  const [prefixInput, setPrefixInput] = useState(mqttPrefix);
  // Credentials stay strictly in React memory; never serialized into projects, backups, links, or logs.
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [topic, setTopic] = useState('dycth/cmd/led');
  const [payload, setPayload] = useState('ON');

  const isBusy = effectiveStatus === 'connecting' || effectiveStatus === 'reconnecting';
  const isActive = effectiveStatus === 'connected' || isBusy;

  const handleConnectSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConnectWs(urlInput.trim(), {
      username: username.trim() || undefined,
      password: password || undefined,
      prefix: prefixInput.trim(),
    });
  };

  return (
    <Panel className="p-2.5 text-[11.5px]">
      <details open>
        <summary className="cursor-pointer font-semibold text-accent mb-2">
          IoT ESP32 (HTTP / MQTT Bridge)
        </summary>

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between items-center text-[11px] gap-1">
            <span className="text-text-muted">{tr('Broker MQTT:', 'MQTT Broker:')}</span>
            <Badge
              tone={
                effectiveStatus === 'connected'
                  ? 'success'
                  : effectiveStatus === 'error'
                    ? 'danger'
                    : isBusy
                      ? 'warning'
                      : 'neutral'
              }
            >
              {mqttStatusLabel[effectiveStatus]}
            </Badge>
          </div>

          <form onSubmit={handleConnectSubmit} className="flex flex-col gap-1">
            <div className="flex gap-1">
              <input
                type="text"
                aria-label={tr('URL WebSocket do broker MQTT', 'MQTT broker WebSocket URL')}
                placeholder="wss://broker.hivemq.com:8884/mqtt"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[10.5px]"
              />
              {isActive && onDisconnectWs ? (
                <Button
                  type="button"
                  size="xs"
                  variant="danger"
                  onClick={onDisconnectWs}
                  className="text-[10.5px]"
                >
                  {tr('Desconectar', 'Disconnect')}
                </Button>
              ) : (
                <Button type="submit" size="xs" variant="primary" className="text-[10.5px]">
                  {tr('Conectar', 'Connect')}
                </Button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1">
              <input
                type="text"
                aria-label={tr('Prefixo de tópicos MQTT', 'MQTT topic prefix')}
                placeholder={tr('Prefixo (opc.)', 'Prefix (opt.)')}
                value={prefixInput}
                onChange={(e) => setPrefixInput(e.target.value)}
                className="min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[10.5px]"
              />
              <input
                type="text"
                aria-label={tr('Usuário MQTT', 'MQTT username')}
                autoComplete="off"
                placeholder={tr('Usuário (opc.)', 'User (opt.)')}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[10.5px]"
              />
              <input
                type="password"
                aria-label={tr('Senha MQTT', 'MQTT password')}
                autoComplete="off"
                placeholder={tr('Senha (opc.)', 'Password (opt.)')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[10.5px]"
              />
            </div>
          </form>

          {wsError && (
            <div
              role="alert"
              className="px-2 py-1 rounded bg-red-950 border border-danger text-red-200 text-[10.5px]"
            >
              {wsError}
            </div>
          )}

          <div className="flex gap-1">
            <input
              type="text"
              aria-label={tr('Tópico MQTT', 'MQTT Topic')}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={tr('tópico', 'topic')}
              className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[10.5px]"
            />
            <input
              type="text"
              aria-label={tr('Payload MQTT', 'MQTT Payload')}
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              placeholder="payload"
              className="w-[72px] px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-text-primary text-[10.5px]"
            />
            <Button
              variant="primary"
              size="xs"
              onClick={() => {
                if (topic.trim()) onPublishMqtt(topic.trim(), payload);
              }}
              className="text-[10.5px]"
            >
              Pub
            </Button>
          </div>

          <div
            role="log"
            aria-label={tr('Mensagens MQTT e HTTP', 'MQTT and HTTP messages')}
            className="max-h-[104px] overflow-y-auto p-1.5 rounded bg-surface-deep border border-border-subtle font-mono text-[10.5px] text-text-secondary"
          >
            {iotLogs.length === 0
              ? tr('Aguardando pacotes MQTT/HTTP...', 'Waiting for MQTT/HTTP packets...')
              : iotLogs.slice(-20).map((ev) => (
                  <div key={ev.id}>
                    <span className={cn(ev.direction === 'tx' ? 'text-green-400' : 'text-amber-400')}>
                      [{ev.protocol.toUpperCase()} {ev.direction.toUpperCase()}]
                    </span>{' '}
                    {ev.topicOrUrl} → {ev.payload}
                  </div>
                ))}
          </div>
        </div>
      </details>
    </Panel>
  );
}
