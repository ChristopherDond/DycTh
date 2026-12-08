import { useState } from 'react';
import type { IotEvent } from '../sim/iot/mqttBridge';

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
    <details
      open
      style={{
        padding: 10,
        borderRadius: 8,
        background: '#111827',
        border: '1px solid #1e293b',
        fontSize: 11.5,
      }}
    >
      <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#38bdf8', marginBottom: 8 }}>
        IoT ESP32 (HTTP / MQTT Bridge)
      </summary>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ color: '#94a3b8' }}>Broker MQTT:</span>
          <strong style={{ color: wsConnected ? '#4ade80' : '#38bdf8' }}>
            {wsConnected ? 'WebSocket Conectado' : 'Virtual Local (1883)'}
          </strong>
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <input
            type="text"
            placeholder="wss://broker.hivemq.com:8884/mqtt (opcional)"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            style={{
              flex: 1,
              padding: '3px 6px',
              borderRadius: 4,
              background: '#020617',
              border: '1px solid #334155',
              color: '#e2e8f0',
              fontSize: 10.5,
            }}
          />
          <button
            onClick={() => onConnectWs(urlInput.trim())}
            style={{
              padding: '3px 8px',
              borderRadius: 4,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#f8fafc',
              fontSize: 10.5,
              cursor: 'pointer',
            }}
          >
            {wsConnected ? 'Reconectar' : 'WS'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="tópico"
            style={{
              flex: 1,
              padding: '3px 6px',
              borderRadius: 4,
              background: '#020617',
              border: '1px solid #334155',
              color: '#e2e8f0',
              fontSize: 10.5,
            }}
          />
          <input
            type="text"
            value={payload}
            onChange={(e) => setPayload(e.target.value)}
            placeholder="payload"
            style={{
              width: 72,
              padding: '3px 6px',
              borderRadius: 4,
              background: '#020617',
              border: '1px solid #334155',
              color: '#e2e8f0',
              fontSize: 10.5,
            }}
          />
          <button
            onClick={() => {
              if (topic.trim()) onPublishMqtt(topic.trim(), payload);
            }}
            style={{
              padding: '3px 8px',
              borderRadius: 4,
              border: 'none',
              background: '#0284c7',
              color: '#fff',
              fontSize: 10.5,
              cursor: 'pointer',
            }}
          >
            Pub
          </button>
        </div>

        <div
          style={{
            maxHeight: 88,
            overflowY: 'auto',
            padding: 6,
            borderRadius: 4,
            background: '#020617',
            border: '1px solid #1e293b',
            fontFamily: 'monospace',
            fontSize: 10.5,
            color: '#cbd5e1',
          }}
        >
          {iotLogs.length === 0
            ? 'Aguardando pacotes MQTT/HTTP...'
            : iotLogs.slice(-15).map((ev) => (
                <div key={ev.id}>
                  <span style={{ color: ev.direction === 'tx' ? '#4ade80' : '#fbbf24' }}>
                    [{ev.protocol.toUpperCase()} {ev.direction.toUpperCase()}]
                  </span>{' '}
                  {ev.topicOrUrl} → {ev.payload}
                </div>
              ))}
        </div>
      </div>
    </details>
  );
}
