import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SerialTab } from '../control-panel/SerialTab';
import * as webBluetooth from '../../sim/link/webBluetoothLink';
import * as webSerial from '../../sim/link/webSerialLink';

describe('SerialTab physical hardware controls', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders unsupported browser notice when Web Serial and BLE are unavailable and includes send field', () => {
    vi.spyOn(webSerial, 'isWebSerialSupported').mockReturnValue(false);
    vi.spyOn(webSerial, 'getWebSerialUnsupportedReason').mockReturnValue(
      'Web Serial indisponível neste navegador (Firefox, Safari e iOS não oferecem suporte).',
    );
    vi.spyOn(webBluetooth, 'isWebBluetoothSupported').mockReturnValue(false);
    vi.spyOn(webBluetooth, 'getWebBluetoothUnsupportedReason').mockReturnValue(
      'Web Bluetooth (BLE) indisponível neste navegador. Requer Chromium desktop/Android; iOS, Firefox e Bluetooth Classic (SPP/HC-05) não são suportados.',
    );

    const html = renderToStaticMarkup(
      <SerialTab
        serialLogs={['[USB] READY']}
        activeMcu={{
          id: 'uno-1',
          type: 'arduino_uno',
          label: 'Arduino Uno',
          position: [0, 0, 0],
          rotationY: 0,
        }}
        physicalLinkStatus="disconnected"
        physicalLinkKind={null}
        physicalLinkError={null}
        physicalLinkMode="mirror"
        running={false}
        realTimeFactor={null}
        onClearSerial={() => {}}
        onConnectSerial={() => {}}
        onConnectBle={() => {}}
        onDisconnectPhysical={() => {}}
        onPhysicalModeChange={() => {}}
        onSendSerial={() => {}}
      />,
    );

    expect(html).toContain('Conectar placa física');
    expect(html).toContain('Conectar BLE');
    expect(html).toContain('Testar porta USB / BLE');
    expect(html).toContain('Testar USB');
    expect(html).toContain('Testar BLE');
    expect(html).toContain('Firefox, Safari e iOS');
    expect(html).toContain('Bluetooth Classic (SPP/HC-05)');
    expect(html).toContain('Espelhar (TX ↔ RX)');
    expect(html).toContain('Monitor (só leitura)');
    expect(html).toContain('Enviar para a serial');
    expect(html).toContain('[USB] READY');
  });

  it('shows real-time lag warning when connected and realTimeFactor < 1', () => {
    vi.spyOn(webSerial, 'isWebSerialSupported').mockReturnValue(true);
    vi.spyOn(webSerial, 'getWebSerialUnsupportedReason').mockReturnValue(null);
    vi.spyOn(webBluetooth, 'isWebBluetoothSupported').mockReturnValue(true);
    vi.spyOn(webBluetooth, 'getWebBluetoothUnsupportedReason').mockReturnValue(null);

    const html = renderToStaticMarkup(
      <SerialTab
        serialLogs={[]}
        activeMcu={null}
        physicalLinkStatus="connected"
        physicalLinkKind="serial"
        physicalLinkError={null}
        physicalLinkMode="mirror"
        running={true}
        realTimeFactor={0.62}
        onClearSerial={() => {}}
        onConnectSerial={() => {}}
        onConnectBle={() => {}}
        onDisconnectPhysical={() => {}}
        onPhysicalModeChange={() => {}}
        onSendSerial={() => {}}
      />,
    );

    expect(html).toContain('SERIAL conectado');
    expect(html).toContain('Desconectar');
    expect(html).toContain('0.62×');
  });
});
