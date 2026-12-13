export type PhysicalLinkStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type PhysicalLinkMode = 'mirror' | 'monitor';

export type PhysicalLinkKind = 'serial' | 'ble';

/**
 * Transport-agnostic bidirectional byte stream to physical hardware
 * (Web Serial in C1, Web Bluetooth NUS in C4).
 */
export interface PhysicalLink {
  readonly kind: PhysicalLinkKind;
  readonly status: PhysicalLinkStatus;
  readonly lastError: string | null;
  connect(): Promise<void>;
  write(bytes: Uint8Array): Promise<void>;
  onData(cb: (bytes: Uint8Array) => void): () => void;
  onStatusChange?(cb: (status: PhysicalLinkStatus, error: string | null) => void): () => void;
  close(): Promise<void>;
}
