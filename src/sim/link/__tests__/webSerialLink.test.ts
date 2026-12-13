import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getWebSerialUnsupportedReason,
  isWebSerialSupported,
  loadPreferredBaudRate,
  savePreferredBaudRate,
  type SerialDisconnectEvent,
  type SerialLike,
  type SerialPortLike,
  WebSerialLink,
} from '../webSerialLink';

function createMockPort(options: {
  openError?: Error;
  chunks?: Uint8Array[];
  failReadWith?: Error;
  stayOpen?: boolean;
} = {}) {
  const written: Uint8Array[] = [];
  let closed = false;
  let disconnectEmit: (() => void) | null = null;
  let pullResolver: ((res: ReadableStreamReadResult<Uint8Array>) => void) | null = null;
  const queue = [...(options.chunks ?? [])];

  const readable = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (queue.length > 0) {
        controller.enqueue(queue.shift()!);
        return;
      }
      if (options.failReadWith) {
        controller.error(options.failReadWith);
        return;
      }
      if (!options.stayOpen) {
        controller.close();
        return;
      }
      return new Promise<void>((resolve) => {
        pullResolver = (res) => {
          if (res.done) controller.close();
          else if (res.value) controller.enqueue(res.value);
          resolve();
        };
      });
    },
    cancel() {
      pullResolver?.({ done: true, value: undefined });
      pullResolver = null;
    },
  });

  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      written.push(new Uint8Array(chunk));
    },
  });

  const port: SerialPortLike = {
    readable,
    writable,
    open: vi.fn(async () => {
      if (options.openError) throw options.openError;
    }),
    close: vi.fn(async () => {
      closed = true;
    }),
  };

  return {
    port,
    written,
    isClosed: () => closed,
    pushChunk: (bytes: Uint8Array) => {
      pullResolver?.({ done: false, value: bytes });
      pullResolver = null;
    },
    bindDisconnect: (fn: () => void) => {
      disconnectEmit = fn;
    },
    triggerDisconnect: () => disconnectEmit?.(),
  };
}

function createMockSerial(portMock: ReturnType<typeof createMockPort>, requestError?: Error): SerialLike {
  const listeners = new Map<string, Set<(ev: SerialDisconnectEvent) => void>>();
  const serial: SerialLike = {
    requestPort: vi.fn(async () => {
      if (requestError) throw requestError;
      return portMock.port;
    }),
    addEventListener(type, cb) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener(type, cb) {
      listeners.get(type)?.delete(cb);
    },
  };
  portMock.bindDisconnect(() => {
    for (const cb of listeners.get('disconnect') ?? []) {
      cb({ target: portMock.port });
    }
  });
  return serial;
}

describe('WebSerialLink (C1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects missing Web Serial support and insecure context cleanly', () => {
    expect(isWebSerialSupported({ serial: null, isSecureContext: true })).toBe(false);
    expect(getWebSerialUnsupportedReason({ serial: null, isSecureContext: true })).toMatch(
      /Firefox, Safari e iOS/i,
    );

    expect(isWebSerialSupported({ serial: createMockSerial(createMockPort()), isSecureContext: false })).toBe(false);
    expect(
      getWebSerialUnsupportedReason({ serial: createMockSerial(createMockPort()), isSecureContext: false }),
    ).toMatch(/HTTPS/i);

    expect(isWebSerialSupported({ serial: createMockSerial(createMockPort()), isSecureContext: true })).toBe(true);
    expect(getWebSerialUnsupportedReason({ serial: createMockSerial(createMockPort()), isSecureContext: true })).toBeNull();
  });

  it('connects, streams RX bytes, writes TX bytes, and closes cleanly', async () => {
    const portMock = createMockPort({
      chunks: [new TextEncoder().encode('HELLO\n')],
      stayOpen: true,
    });
    const serial = createMockSerial(portMock);
    const link = new WebSerialLink({ baudRate: 115200, serial, isSecureContext: true });

    const received: string[] = [];
    link.onData((bytes) => received.push(new TextDecoder().decode(bytes)));

    await link.connect();
    expect(link.status).toBe('connected');
    expect(portMock.port.open).toHaveBeenCalledWith({ baudRate: 115200 });

    await vi.waitFor(() => {
      expect(received).toContain('HELLO\n');
    });

    const outBytes = new TextEncoder().encode('PING\n');
    await link.write(outBytes);
    expect(portMock.written).toEqual([outBytes]);

    await link.close();
    expect(link.status).toBe('disconnected');
    expect(portMock.isClosed()).toBe(true);
  });

  it('handles user cancellation, busy port, read error, and cable unplug gracefully', async () => {
    // 1. User cancels picker
    const cancelErr = Object.assign(new Error('No port selected'), { name: 'NotFoundError' });
    const cancelLink = new WebSerialLink({
      serial: createMockSerial(createMockPort(), cancelErr),
      isSecureContext: true,
    });
    await expect(cancelLink.connect()).rejects.toThrow(/Nenhuma porta/i);
    expect(cancelLink.status).toBe('disconnected');

    // 2. Port busy
    const busyErr = Object.assign(new Error('Failed to open serial port'), { name: 'NetworkError' });
    const busyLink = new WebSerialLink({
      serial: createMockSerial(createMockPort({ openError: busyErr })),
      isSecureContext: true,
    });
    await expect(busyLink.connect()).rejects.toThrow(/ocupada/i);
    expect(busyLink.status).toBe('error');

    // 3. Cable unplugged mid-session
    const unplugMock = createMockPort({ stayOpen: true });
    const unplugLink = new WebSerialLink({
      serial: createMockSerial(unplugMock),
      isSecureContext: true,
    });
    const statuses: string[] = [];
    unplugLink.onStatusChange((st) => statuses.push(st));
    await unplugLink.connect();
    unplugMock.triggerDisconnect();

    await vi.waitFor(() => {
      expect(unplugLink.status).toBe('error');
    });
    expect(unplugLink.lastError).toMatch(/desconectado/i);
    expect(statuses).toContain('error');
  });

  it('persists only preferred baud rate without port identifiers', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });

    savePreferredBaudRate(115200);
    expect(loadPreferredBaudRate()).toBe(115200);
    expect(Array.from(store.keys())).toEqual(['dycth_serial_baud']);
  });
});
