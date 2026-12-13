import { tr } from '../../i18n';
import type { PhysicalLink, PhysicalLinkStatus } from './types';

export const SERIAL_BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600] as const;
export const DEFAULT_SERIAL_BAUD = 9600;
const BAUD_STORAGE_KEY = 'dycth_serial_baud';

export interface SerialPortLike {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}

export interface SerialDisconnectEvent {
  target?: unknown;
}

export interface SerialLike {
  requestPort(options?: { filters?: Array<{ usbVendorId?: number; usbProductId?: number }> }): Promise<SerialPortLike>;
  addEventListener?(type: string, listener: (event: SerialDisconnectEvent) => void): void;
  removeEventListener?(type: string, listener: (event: SerialDisconnectEvent) => void): void;
}

export interface WebSerialLinkOptions {
  baudRate?: number;
  serial?: SerialLike | null;
  isSecureContext?: boolean;
}

export function loadPreferredBaudRate(): number {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_SERIAL_BAUD;
    const raw = Number(localStorage.getItem(BAUD_STORAGE_KEY));
    if (SERIAL_BAUD_RATES.includes(raw as (typeof SERIAL_BAUD_RATES)[number])) return raw;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return DEFAULT_SERIAL_BAUD;
}

export function savePreferredBaudRate(baudRate: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (SERIAL_BAUD_RATES.includes(baudRate as (typeof SERIAL_BAUD_RATES)[number])) {
      localStorage.setItem(BAUD_STORAGE_KEY, String(baudRate));
    }
  } catch {
    // Ignore storage access errors
  }
}

function resolveSerialApi(override?: SerialLike | null): SerialLike | null {
  if (override !== undefined) return override;
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { serial?: SerialLike };
  return nav.serial && typeof nav.serial.requestPort === 'function' ? nav.serial : null;
}

function resolveSecureContext(override?: boolean): boolean {
  if (override !== undefined) return override;
  if (typeof window === 'undefined') return true;
  return window.isSecureContext !== false;
}

export function isWebSerialSupported(options: Pick<WebSerialLinkOptions, 'serial' | 'isSecureContext'> = {}): boolean {
  return resolveSecureContext(options.isSecureContext) && resolveSerialApi(options.serial) !== null;
}

export function getWebSerialUnsupportedReason(
  options: Pick<WebSerialLinkOptions, 'serial' | 'isSecureContext'> = {},
): string | null {
  if (!resolveSecureContext(options.isSecureContext)) {
    return tr(
      'Web Serial exige conexão HTTPS (ou localhost) para acessar a porta USB.',
      'Web Serial requires an HTTPS connection (or localhost) to access the USB port.',
    );
  }
  if (!resolveSerialApi(options.serial)) {
    return tr(
      'Web Serial indisponível neste navegador (Firefox, Safari e iOS não oferecem suporte). Use Chrome ou Edge no desktop.',
      'Web Serial is unavailable in this browser (Firefox, Safari, and iOS are not supported). Use Chrome or Edge on desktop.',
    );
  }
  return null;
}

function mapSerialError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    const msg = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
    if (name === 'NotFoundError' || name === 'AbortError') {
      return tr('Nenhuma porta serial selecionada.', 'No serial port selected.');
    }
    if (name === 'InvalidStateError' || name === 'NetworkError' || /open|busy|access|lost|disconnect/i.test(msg)) {
      return /lost|disconnect|remove/i.test(msg)
        ? tr('Cabo serial desconectado.', 'Serial cable disconnected.')
        : tr(
            'Porta serial ocupada ou indisponível (feche o Arduino IDE / monitor externo e tente novamente).',
            'Serial port busy or unavailable (close Arduino IDE / external monitor and try again).',
          );
    }
    if (name === 'SecurityError') {
      return tr(
        'Permissão Web Serial negada ou exige gesto direto do usuário em HTTPS.',
        'Web Serial permission denied or requires a direct user gesture over HTTPS.',
      );
    }
    if (msg) return msg;
  }
  return err instanceof Error ? err.message : fallback;
}

/**
 * PhysicalLink implementation over browser Web Serial API (USB-UART).
 * Never persists port identifiers or USB descriptors; only baud preference is stored separately.
 */
export class WebSerialLink implements PhysicalLink {
  readonly kind = 'serial' as const;
  private _status: PhysicalLinkStatus = 'disconnected';
  private _lastError: string | null = null;
  private readonly baudRate: number;
  private readonly serialOverride?: SerialLike | null;
  private readonly secureOverride?: boolean;

  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private closing = false;
  private writeChain: Promise<void> = Promise.resolve();
  private dataListeners = new Set<(bytes: Uint8Array) => void>();
  private statusListeners = new Set<(status: PhysicalLinkStatus, error: string | null) => void>();
  private boundDisconnectListener: ((event: SerialDisconnectEvent) => void) | null = null;

  constructor(options: WebSerialLinkOptions = {}) {
    this.baudRate = options.baudRate ?? DEFAULT_SERIAL_BAUD;
    this.serialOverride = options.serial;
    this.secureOverride = options.isSecureContext;
  }

  get status(): PhysicalLinkStatus {
    return this._status;
  }

  get lastError(): string | null {
    return this._lastError;
  }

  private setStatus(status: PhysicalLinkStatus, error: string | null = null) {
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
    const unsupported = getWebSerialUnsupportedReason({
      serial: this.serialOverride,
      isSecureContext: this.secureOverride,
    });
    if (unsupported) {
      this.setStatus('error', unsupported);
      throw new Error(unsupported);
    }
    const serial = resolveSerialApi(this.serialOverride)!;
    if (this.port) {
      await this.close();
    }

    this.closing = false;
    this.setStatus('connecting', null);

    let port: SerialPortLike;
    try {
      port = await serial.requestPort();
      await port.open({ baudRate: this.baudRate });
    } catch (err) {
      const message = mapSerialError(err, 'Falha ao abrir porta serial.');
      const nextStatus: PhysicalLinkStatus =
        err && typeof err === 'object' && 'name' in err && (err.name === 'NotFoundError' || err.name === 'AbortError')
          ? 'disconnected'
          : 'error';
      this.setStatus(nextStatus, message);
      throw new Error(message);
    }

    this.port = port;
    this.boundDisconnectListener = (event) => {
      if (!event?.target || event.target === port) {
        void this.handleDisconnectError('Cabo serial desconectado.');
      }
    };
    serial.addEventListener?.('disconnect', this.boundDisconnectListener);

    this.setStatus('connected', null);
    void this.startReadLoop(port);
  }

  private async startReadLoop(port: SerialPortLike): Promise<void> {
    while (this.port === port && !this.closing && port.readable) {
      let reader: ReadableStreamDefaultReader<Uint8Array>;
      try {
        reader = port.readable.getReader();
      } catch (err) {
        if (!this.closing) {
          await this.handleDisconnectError(mapSerialError(err, 'Erro ao ler da porta serial.'));
        }
        return;
      }
      this.reader = reader;
      try {
        while (this.port === port && !this.closing) {
          const { value, done } = await reader.read();
          if (done) {
            if (!this.closing) {
              await this.handleDisconnectError('Conexão serial encerrada pelo dispositivo.');
            }
            return;
          }
          if (value && value.length > 0) {
            const copy = new Uint8Array(value);
            for (const cb of this.dataListeners) cb(copy);
          }
        }
      } catch (err) {
        if (!this.closing) {
          await this.handleDisconnectError(mapSerialError(err, 'Erro de leitura na porta serial.'));
        }
        return;
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // Ignore already-released lock
        }
        if (this.reader === reader) this.reader = null;
      }
    }
  }

  private async handleDisconnectError(message: string): Promise<void> {
    if (this.closing || this._status === 'disconnected' && !this.port) return;
    await this.cleanupPort();
    this.setStatus('error', message);
  }

  private async cleanupPort(): Promise<void> {
    const serial = resolveSerialApi(this.serialOverride);
    if (serial && this.boundDisconnectListener) {
      serial.removeEventListener?.('disconnect', this.boundDisconnectListener);
    }
    this.boundDisconnectListener = null;

    const reader = this.reader;
    this.reader = null;
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancel failures on disconnected streams
      }
      try {
        reader.releaseLock();
      } catch {
        // Ignore lock release failures
      }
    }

    const port = this.port;
    this.port = null;
    if (port) {
      try {
        await port.close();
      } catch {
        // Port may already be closed/unplugged
      }
    }
  }

  write(bytes: Uint8Array): Promise<void> {
    const task = this.writeChain.then(async () => {
      if (this._status !== 'connected' || !this.port?.writable) {
        throw new Error('Porta serial não conectada.');
      }
      const writer = this.port.writable.getWriter();
      try {
        await writer.write(bytes);
      } catch (err) {
        const message = mapSerialError(err, 'Falha ao escrever na porta serial.');
        await this.handleDisconnectError(message);
        throw new Error(message);
      } finally {
        try {
          writer.releaseLock();
        } catch {
          // Ignore lock release failures
        }
      }
    });
    this.writeChain = task.catch(() => {});
    return task;
  }

  async close(): Promise<void> {
    if (this.closing && !this.port) return;
    this.closing = true;
    await this.cleanupPort();
    this.setStatus('disconnected', null);
  }
}
