import { tr } from '../../i18n';
import type { PhysicalLink, PhysicalLinkStatus } from './types';

export const NUS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const NUS_RX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const NUS_TX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
const BLE_CHUNK_BYTES = 20;

export interface BleCharacteristicLike {
  value?: DataView | null;
  startNotifications?(): Promise<unknown>;
  stopNotifications?(): Promise<unknown>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValue?(value: BufferSource): Promise<void>;
  addEventListener(type: string, listener: (ev: { target?: unknown }) => void): void;
  removeEventListener(type: string, listener: (ev: { target?: unknown }) => void): void;
}

export interface BleServiceLike {
  getCharacteristic(uuid: string): Promise<BleCharacteristicLike>;
}

export interface BleGattServerLike {
  connected: boolean;
  connect(): Promise<BleGattServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BleServiceLike>;
}

export interface BleDeviceLike {
  gatt?: BleGattServerLike;
  addEventListener?(type: string, listener: (ev: { target?: unknown }) => void): void;
  removeEventListener?(type: string, listener: (ev: { target?: unknown }) => void): void;
}

export interface BluetoothLike {
  requestDevice(options: {
    filters?: Array<{ services?: string[] }>;
    optionalServices?: string[];
  }): Promise<BleDeviceLike>;
}

export interface WebBluetoothLinkOptions {
  bluetooth?: BluetoothLike | null;
  isSecureContext?: boolean;
  chunkBytes?: number;
}

function resolveBluetoothApi(override?: BluetoothLike | null): BluetoothLike | null {
  if (override !== undefined) return override;
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { bluetooth?: BluetoothLike };
  return nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function' ? nav.bluetooth : null;
}

function resolveSecureContext(override?: boolean): boolean {
  if (override !== undefined) return override;
  if (typeof window === 'undefined') return true;
  return window.isSecureContext !== false;
}

export function isWebBluetoothSupported(
  options: Pick<WebBluetoothLinkOptions, 'bluetooth' | 'isSecureContext'> = {},
): boolean {
  return resolveSecureContext(options.isSecureContext) && resolveBluetoothApi(options.bluetooth) !== null;
}

export function getWebBluetoothUnsupportedReason(
  options: Pick<WebBluetoothLinkOptions, 'bluetooth' | 'isSecureContext'> = {},
): string | null {
  if (!resolveSecureContext(options.isSecureContext)) {
    return tr(
      'Web Bluetooth (BLE) exige HTTPS (ou localhost).',
      'Web Bluetooth (BLE) requires HTTPS (or localhost).',
    );
  }
  if (!resolveBluetoothApi(options.bluetooth)) {
    return tr(
      'Web Bluetooth (BLE) indisponível neste navegador. Requer Chromium desktop/Android; iOS, Firefox e Bluetooth Classic (SPP/HC-05) não são suportados.',
      'Web Bluetooth (BLE) is unavailable in this browser. Requires Chromium desktop/Android; iOS, Firefox, and Bluetooth Classic (SPP/HC-05) are not supported.',
    );
  }
  return null;
}

function mapBleError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    const msg = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
    if (name === 'NotFoundError' || name === 'AbortError') {
      return tr('Nenhum dispositivo BLE selecionado.', 'No BLE device selected.');
    }
    if (name === 'SecurityError') {
      return tr(
        'Permissão Web Bluetooth negada ou exige gesto do usuário em HTTPS.',
        'Web Bluetooth permission denied or requires a direct user gesture over HTTPS.',
      );
    }
    if (name === 'NetworkError') {
      return tr(
        'Falha GATT ou dispositivo BLE fora de alcance / desconectado.',
        'GATT failure or BLE device out of range / disconnected.',
      );
    }
    if (msg) return msg;
  }
  return err instanceof Error ? err.message : fallback;
}

/**
 * PhysicalLink implementation over Web Bluetooth GATT using the Nordic UART Service (NUS).
 * Never persists device IDs or MAC addresses.
 */
export class WebBluetoothLink implements PhysicalLink {
  readonly kind = 'ble' as const;
  private _status: PhysicalLinkStatus = 'disconnected';
  private _lastError: string | null = null;
  private readonly btOverride?: BluetoothLike | null;
  private readonly secureOverride?: boolean;
  private readonly chunkBytes: number;

  private device: BleDeviceLike | null = null;
  private server: BleGattServerLike | null = null;
  private rxChar: BleCharacteristicLike | null = null;
  private txChar: BleCharacteristicLike | null = null;
  private closing = false;
  private writeChain: Promise<void> = Promise.resolve();
  private dataListeners = new Set<(bytes: Uint8Array) => void>();
  private statusListeners = new Set<(status: PhysicalLinkStatus, error: string | null) => void>();

  private boundValueListener: ((ev: { target?: unknown }) => void) | null = null;
  private boundDisconnectListener: ((ev: { target?: unknown }) => void) | null = null;

  constructor(options: WebBluetoothLinkOptions = {}) {
    this.btOverride = options.bluetooth;
    this.secureOverride = options.isSecureContext;
    this.chunkBytes = Math.max(1, options.chunkBytes ?? BLE_CHUNK_BYTES);
  }

  get status(): PhysicalLinkStatus {
    return this._status;
  }

  get lastError(): string | null {
    return this._lastError;
  }

  private setStatus(status: PhysicalLinkStatus, error: string | null = null): void {
    this._status = status;
    this._lastError = error;
    for (const cb of this.statusListeners) {
      cb(status, error);
    }
  }

  onData(cb: (bytes: Uint8Array) => void): () => void {
    this.dataListeners.add(cb);
    return () => {
      this.dataListeners.delete(cb);
    };
  }

  onStatusChange(cb: (status: PhysicalLinkStatus, error: string | null) => void): () => void {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  async connect(): Promise<void> {
    const unsupported = getWebBluetoothUnsupportedReason({
      bluetooth: this.btOverride,
      isSecureContext: this.secureOverride,
    });
    if (unsupported) {
      this.setStatus('error', unsupported);
      throw new Error(unsupported);
    }
    const bt = resolveBluetoothApi(this.btOverride)!;
    if (this.device) {
      await this.close();
    }

    this.closing = false;
    this.setStatus('connecting', null);

    try {
      const device = await bt.requestDevice({
        filters: [{ services: [NUS_SERVICE_UUID] }],
        optionalServices: [NUS_SERVICE_UUID],
      });
      if (!device.gatt) {
        throw new Error('Dispositivo selecionado não expõe servidor GATT BLE.');
      }
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(NUS_SERVICE_UUID);
      const txChar = await service.getCharacteristic(NUS_TX_CHAR_UUID);
      const rxChar = await service.getCharacteristic(NUS_RX_CHAR_UUID);

      this.boundValueListener = (ev) => {
        const target = ev?.target as BleCharacteristicLike | undefined;
        const dv = target?.value ?? txChar.value;
        if (!dv || dv.byteLength === 0) return;
        const bytes = new Uint8Array(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength));
        for (const cb of this.dataListeners) cb(bytes);
      };
      txChar.addEventListener('characteristicvaluechanged', this.boundValueListener);
      await txChar.startNotifications?.();

      this.boundDisconnectListener = () => {
        if (!this.closing) {
          void this.handleUnexpectedDisconnect('Dispositivo BLE desconectado.');
        }
      };
      device.addEventListener?.('gattserverdisconnected', this.boundDisconnectListener);

      this.device = device;
      this.server = server;
      this.txChar = txChar;
      this.rxChar = rxChar;
      this.setStatus('connected', null);
    } catch (err) {
      await this.cleanup();
      const message = mapBleError(err, 'Falha ao conectar via Web Bluetooth (BLE).');
      const nextStatus: PhysicalLinkStatus =
        err && typeof err === 'object' && 'name' in err && (err.name === 'NotFoundError' || err.name === 'AbortError')
          ? 'disconnected'
          : 'error';
      this.setStatus(nextStatus, message);
      throw new Error(message);
    }
  }

  private async handleUnexpectedDisconnect(message: string): Promise<void> {
    if (this.closing) return;
    await this.cleanup();
    this.setStatus('error', message);
  }

  private async cleanup(): Promise<void> {
    if (this.txChar && this.boundValueListener) {
      this.txChar.removeEventListener('characteristicvaluechanged', this.boundValueListener);
    }
    if (this.txChar?.stopNotifications) {
      try {
        await this.txChar.stopNotifications();
      } catch {
        // Ignore if already disconnected
      }
    }
    if (this.device && this.boundDisconnectListener) {
      this.device.removeEventListener?.('gattserverdisconnected', this.boundDisconnectListener);
    }
    if (this.server?.connected) {
      try {
        this.server.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    this.boundValueListener = null;
    this.boundDisconnectListener = null;
    this.txChar = null;
    this.rxChar = null;
    this.server = null;
    this.device = null;
  }

  write(bytes: Uint8Array): Promise<void> {
    const task = this.writeChain.then(async () => {
      if (this._status !== 'connected' || !this.rxChar) {
        throw new Error('Dispositivo BLE não conectado.');
      }
      try {
        for (let offset = 0; offset < bytes.length; offset += this.chunkBytes) {
          const chunk = bytes.slice(offset, offset + this.chunkBytes);
          if (this.rxChar.writeValueWithoutResponse) {
            await this.rxChar.writeValueWithoutResponse(chunk);
          } else if (this.rxChar.writeValueWithResponse) {
            await this.rxChar.writeValueWithResponse(chunk);
          } else if (this.rxChar.writeValue) {
            await this.rxChar.writeValue(chunk);
          } else {
            throw new Error('Característica RX BLE não suporta escrita.');
          }
        }
      } catch (err) {
        const message = mapBleError(err, 'Falha ao enviar bytes via BLE.');
        await this.handleUnexpectedDisconnect(message);
        throw new Error(message);
      }
    });
    this.writeChain = task.catch(() => {});
    return task;
  }

  async close(): Promise<void> {
    if (this.closing && !this.device) return;
    this.closing = true;
    await this.cleanup();
    this.setStatus('disconnected', null);
  }
}
