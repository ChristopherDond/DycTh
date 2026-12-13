import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type BleCharacteristicLike,
  type BleDeviceLike,
  type BluetoothLike,
  getWebBluetoothUnsupportedReason,
  isWebBluetoothSupported,
  NUS_RX_CHAR_UUID,
  NUS_SERVICE_UUID,
  NUS_TX_CHAR_UUID,
  WebBluetoothLink,
} from '../webBluetoothLink';

function createMockBle(options: {
  requestError?: Error;
  connectError?: Error;
  writeError?: Error;
  chunkBytes?: number;
} = {}) {
  const writtenChunks: Uint8Array[] = [];
  const txListeners = new Set<(ev: { target?: unknown }) => void>();
  const devListeners = new Set<(ev: { target?: unknown }) => void>();
  let connected = false;
  let notificationsStarted = false;

  const txChar: BleCharacteristicLike = {
    value: null,
    startNotifications: vi.fn(async () => {
      notificationsStarted = true;
    }),
    stopNotifications: vi.fn(async () => {
      notificationsStarted = false;
    }),
    addEventListener(type, cb) {
      if (type === 'characteristicvaluechanged') txListeners.add(cb);
    },
    removeEventListener(type, cb) {
      if (type === 'characteristicvaluechanged') txListeners.delete(cb);
    },
  };

  const rxChar: BleCharacteristicLike = {
    addEventListener() {},
    removeEventListener() {},
    writeValueWithoutResponse: vi.fn(async (buf: BufferSource) => {
      if (options.writeError) throw options.writeError;
      const u8 =
        buf instanceof ArrayBuffer
          ? new Uint8Array(buf)
          : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      writtenChunks.push(new Uint8Array(u8));
    }),
  };

  const device: BleDeviceLike = {
    gatt: {
      get connected() {
        return connected;
      },
      connect: vi.fn(async () => {
        if (options.connectError) throw options.connectError;
        connected = true;
        return device.gatt!;
      }),
      disconnect: vi.fn(() => {
        connected = false;
      }),
      getPrimaryService: vi.fn(async (uuid: string) => {
        expect(uuid).toBe(NUS_SERVICE_UUID);
        return {
          getCharacteristic: vi.fn(async (charUuid: string) => {
            if (charUuid === NUS_TX_CHAR_UUID) return txChar;
            if (charUuid === NUS_RX_CHAR_UUID) return rxChar;
            throw new Error(`Unexpected char ${charUuid}`);
          }),
        };
      }),
    },
    addEventListener(type, cb) {
      if (type === 'gattserverdisconnected') devListeners.add(cb);
    },
    removeEventListener(type, cb) {
      if (type === 'gattserverdisconnected') devListeners.delete(cb);
    },
  };

  const bluetooth: BluetoothLike = {
    requestDevice: vi.fn(async () => {
      if (options.requestError) throw options.requestError;
      return device;
    }),
  };

  return {
    bluetooth,
    device,
    writtenChunks,
    isConnected: () => connected,
    isNotifying: () => notificationsStarted,
    emitTxNotification: (text: string) => {
      const bytes = new TextEncoder().encode(text);
      txChar.value = new DataView(bytes.buffer);
      for (const cb of txListeners) cb({ target: txChar });
    },
    triggerGattDisconnect: () => {
      connected = false;
      for (const cb of devListeners) cb({ target: device });
    },
  };
}

describe('WebBluetoothLink NUS (C4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects missing Web Bluetooth support and explains iOS/Firefox/SPP limitation', () => {
    expect(isWebBluetoothSupported({ bluetooth: null, isSecureContext: true })).toBe(false);
    const reason = getWebBluetoothUnsupportedReason({ bluetooth: null, isSecureContext: true });
    expect(reason).toMatch(/Chromium desktop\/Android/i);
    expect(reason).toMatch(/iOS.*Firefox.*SPP/i);

    expect(isWebBluetoothSupported({ bluetooth: createMockBle().bluetooth, isSecureContext: false })).toBe(false);
    expect(isWebBluetoothSupported({ bluetooth: createMockBle().bluetooth, isSecureContext: true })).toBe(true);
  });

  it('connects to NUS service, receives TX notifications, chunks writes at 20 bytes, and closes cleanly', async () => {
    const mock = createMockBle();
    const link = new WebBluetoothLink({ bluetooth: mock.bluetooth, isSecureContext: true });
    const received: string[] = [];
    link.onData((bytes) => received.push(new TextDecoder().decode(bytes)));

    await link.connect();
    expect(link.status).toBe('connected');
    expect(mock.isConnected()).toBe(true);
    expect(mock.isNotifying()).toBe(true);

    mock.emitTxNotification('BLE_OK\n');
    expect(received).toEqual(['BLE_OK\n']);

    // 45-byte write must split into 20 + 20 + 5 byte BLE GATT chunks
    const payload = new TextEncoder().encode('A'.repeat(45));
    await link.write(payload);
    expect(mock.writtenChunks.map((c) => c.length)).toEqual([20, 20, 5]);

    await link.close();
    expect(link.status).toBe('disconnected');
    expect(mock.isConnected()).toBe(false);
  });

  it('handles user cancellation and unexpected GATT disconnect without throwing unhandled errors', async () => {
    const cancelErr = Object.assign(new Error('User cancelled'), { name: 'NotFoundError' });
    const cancelLink = new WebBluetoothLink({
      bluetooth: createMockBle({ requestError: cancelErr }).bluetooth,
      isSecureContext: true,
    });
    await expect(cancelLink.connect()).rejects.toThrow(/Nenhum dispositivo BLE/i);
    expect(cancelLink.status).toBe('disconnected');

    const mock = createMockBle();
    const link = new WebBluetoothLink({ bluetooth: mock.bluetooth, isSecureContext: true });
    await link.connect();
    mock.triggerGattDisconnect();

    await vi.waitFor(() => {
      expect(link.status).toBe('error');
    });
    expect(link.lastError).toMatch(/desconectado/i);
  });
});
