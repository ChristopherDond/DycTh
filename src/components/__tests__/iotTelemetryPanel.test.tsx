import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IotTelemetryPanel } from '../IotTelemetryPanel';

describe('IotTelemetryPanel (C2)', () => {
  it('renders URL, prefix, username/password fields, status badge, error alert, and bidirectional logs', () => {
    const html = renderToStaticMarkup(
      <IotTelemetryPanel
        iotLogs={[
          {
            id: '1',
            protocol: 'mqtt',
            direction: 'tx',
            topicOrUrl: 'dycth/temp',
            payload: '25.1',
            timestamp: 1,
          },
          {
            id: '2',
            protocol: 'mqtt',
            direction: 'rx',
            topicOrUrl: 'dycth/cmd',
            payload: 'ON',
            timestamp: 2,
          },
        ]}
        wsUrl="wss://broker.hivemq.com:8884/mqtt"
        wsConnected={false}
        wsStatus="error"
        wsError="Falha de autenticação MQTT: usuário ou senha inválidos."
        mqttPrefix="lab1"
        onConnectWs={() => {}}
        onDisconnectWs={() => {}}
        onPublishMqtt={() => {}}
      />,
    );

    expect(html).toContain('URL WebSocket do broker MQTT');
    expect(html).toContain('Prefixo de tópicos MQTT');
    expect(html).toContain('Usuário MQTT');
    expect(html).toContain('Senha MQTT');
    expect(html).toContain('type="password"');
    expect(html).toContain('Erro de Conexão');
    expect(html).toContain('Falha de autenticação MQTT');
    expect(html).toContain('[MQTT TX]');
    expect(html).toContain('[MQTT RX]');
  });
});
