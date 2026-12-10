import { useState } from 'react';
import type { IotEvent } from '../sim/iot/mqttBridge';
import { Button, Panel, cn } from '../ui';

interface IotTelemetryPanelProps {
  iotLogs: IotEvent[];
  wsUrl: string;
  wsConnected: boolean;
  onConnectWs: (url: string) => void;
  onPublishMqtt: (topic: string, payload: string) => void;
}

export function IotTelemetryPanel({
  iotLogs,
  wsUrl,
  wsConnected,
  onConnectWs,
  onPublishMqtt,
}: IotTelemetryPanelProps) {
  const [urlInput, setUrlInput] = useState(wsUrl);
  const [topic, setTopic] = useState('dycth/cmd/led');
  const [payload, setPayload] = useState('ON');

  return (
    <Panel className="p-2.5 text-[11.5px]">
      <details open>
        <summary className="cursor-pointer font-semibold text-accent mb-2">
          IoT ESP32 (HTTP / MQTT Bridge)
        </summary>

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-text-muted">Broker MQTT:</span>
            <strong className={wsConnected ? 'text-green-400' : 'text-accent'}>
              {wsConnected ? 'WebSocket Conectado' : 'Virtual Local (1883)'}
            </strong>
          </div>

          <div className="flex gap-1">
            <input
              type="text"
              aria-label="URL WebSocket do broker MQTT"
              placeholder="wss://broker.hivemq.com:8884/mqtt (opcional)"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-slate-200 text-[10.5px]"
            />
            <Button size="xs" onClick={() => onConnectWs(urlInput.trim())} className="text-[10.5px]">
              {wsConnected ? 'Reconectar' : 'WS'}
            </Button>
          </div>

          <div className="flex gap-1">
            <input
              type="text"
              aria-label="Tópico MQTT"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="tópico"
              className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-slate-200 text-[10.5px]"
            />
            <input
              type="text"
              aria-label="Payload MQTT"
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              placeholder="payload"
              className="w-[72px] px-1.5 py-0.5 rounded bg-surface-deep border border-border-strong text-slate-200 text-[10.5px]"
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

          <div className="max-h-[88px] overflow-y-auto p-1.5 rounded bg-surface-deep border border-border-subtle font-mono text-[10.5px] text-text-secondary">
            {iotLogs.length === 0
              ? 'Aguardando pacotes MQTT/HTTP...'
              : iotLogs.slice(-15).map((ev) => (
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
