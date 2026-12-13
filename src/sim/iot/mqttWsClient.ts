import { tr } from '../../i18n';
import {
  buildMqttConnectPacket,
  buildMqttDisconnectPacket,
  buildMqttPingreqPacket,
  buildMqttPublishPacket,
  buildMqttSubscribePacket,
  buildMqttUnsubscribePacket,
  MqttPacketReader,
} from './mqttPacket';

export type MqttWsStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface WebSocketLike {
  readonly readyState: number;
  binaryType: BinaryType;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  send(data: Uint8Array | ArrayBuffer | string): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketFactory = (url: string, protocols?: string | string[]) => WebSocketLike;

export interface MqttUrlValidationContext {
  pageProtocol?: string;
  pageHostname?: string;
  isDev?: boolean;
}

export function validateMqttWsUrl(
  rawUrl: string,
  ctx: MqttUrlValidationContext = {},
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe a URL WebSocket do broker MQTT.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: tr('URL WebSocket MQTT inválida.', 'Invalid MQTT WebSocket URL.') };
  }

  if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    return {
      ok: false,
      error: tr('A URL do broker deve usar wss:// ou ws://.', 'Broker URL must use wss:// or ws://.'),
    };
  }

  const pageProtocol =
    ctx.pageProtocol ?? (typeof window !== 'undefined' ? window.location.protocol : 'http:');
  const pageHostname =
    ctx.pageHostname ?? (typeof window !== 'undefined' ? window.location.hostname : 'localhost');
  const isDev = ctx.isDev ?? Boolean(import.meta.env?.DEV);
  const isLocal =
    pageHostname === 'localhost' || pageHostname === '127.0.0.1' || pageHostname === '[::1]';

  if (pageProtocol === 'https:' && parsed.protocol !== 'wss:') {
    return {
      ok: false,
      error: tr(
        'Páginas em HTTPS exigem wss:// (ws:// é bloqueado pelo navegador).',
        'HTTPS pages require wss:// (ws:// is blocked by the browser).',
      ),
    };
  }

  if (parsed.protocol === 'ws:' && !isLocal && !isDev) {
    return {
      ok: false,
      error: tr(
        'ws:// sem criptografia só é permitido em localhost/dev; use wss://.',
        'Unencrypted ws:// is only allowed on localhost/dev; use wss://.',
      ),
    };
  }

  return { ok: true, url: parsed.toString() };
}

export function normalizeMqttPrefix(prefix: string): string {
  return prefix.trim().replace(/^\/+|\/+$/g, '');
}

export function applyMqttPrefix(prefix: string, topic: string): string {
  const cleanPrefix = normalizeMqttPrefix(prefix);
  const cleanTopic = topic.replace(/^\/+/, '');
  return cleanPrefix ? `${cleanPrefix}/${cleanTopic}` : topic;
}

export function stripMqttPrefix(prefix: string, externalTopic: string): string | null {
  const cleanPrefix = normalizeMqttPrefix(prefix);
  if (!cleanPrefix) return externalTopic;
  const head = `${cleanPrefix}/`;
  if (!externalTopic.startsWith(head)) return null;
  return externalTopic.slice(head.length);
}

/**
 * Bounded FIFO cache that suppresses single external broker reflections of recently
 * published simulation messages, preventing echo loops when subscribed to overlapping wildcards.
 */
export class RecentMqttEchoGuard {
  private entries: Array<{ key: string; atMs: number }> = [];
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: { ttlMs?: number; maxEntries?: number; now?: () => number } = {}) {
    this.ttlMs = options.ttlMs ?? 3000;
    this.maxEntries = options.maxEntries ?? 128;
    this.now = options.now ?? (() => Date.now());
  }

  recordOutbound(topic: string, payload: string): void {
    const now = this.now();
    this.prune(now);
    this.entries.push({ key: `${topic}\0${payload}`, atMs: now });
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
  }

  consumeIfEcho(topic: string, payload: string): boolean {
    const now = this.now();
    this.prune(now);
    const key = `${topic}\0${payload}`;
    const idx = this.entries.findIndex((e) => e.key === key);
    if (idx === -1) return false;
    this.entries.splice(idx, 1);
    return true;
  }

  clear(): void {
    this.entries = [];
  }

  private prune(now: number): void {
    const cutoff = now - this.ttlMs;
    while (this.entries.length > 0 && this.entries[0].atMs < cutoff) {
      this.entries.shift();
    }
  }
}

export interface MqttWsClientOptions {
  url: string;
  clientId?: string;
  keepaliveSec?: number;
  username?: string;
  password?: string;
  connectTimeoutMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  maxReconnectAttempts?: number;
  webSocketFactory?: WebSocketFactory;
  urlContext?: MqttUrlValidationContext;
  onStatusChange?: (status: MqttWsStatus, error: string | null) => void;
  onMessage?: (topic: string, payload: string) => void;
}

const WS_OPEN = 1;

function mapConnackError(code: number): string {
  switch (code) {
    case 1:
      return tr('Versão do protocolo MQTT rejeitada pelo broker.', 'MQTT protocol version rejected by broker.');
    case 2:
      return tr('Identificador de cliente MQTT rejeitado pelo broker.', 'MQTT client identifier rejected by broker.');
    case 3:
      return tr('Broker MQTT indisponível no momento.', 'MQTT broker is currently unavailable.');
    case 4:
      return tr(
        'Falha de autenticação MQTT: usuário ou senha inválidos.',
        'MQTT authentication failed: invalid username or password.',
      );
    case 5:
      return tr('Acesso MQTT não autorizado pelo broker.', 'MQTT access not authorized by broker.');
    default:
      return tr(
        `Conexão MQTT recusada pelo broker (código ${code}).`,
        `MQTT connection refused by broker (code ${code}).`,
      );
  }
}

export function generateMqttClientId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `dycth_${rand}`;
}

/**
 * Minimal bidirectional MQTT 3.1.1 client over WebSocket with PINGREQ keepalive,
 * backoff reconnection, fragmented packet parsing, and memory-only credentials.
 */
export class MqttWsClient {
  public status: MqttWsStatus = 'disconnected';
  public lastError: string | null = null;
  public readonly clientId: string;

  private readonly url: string;
  private readonly keepaliveSec: number;
  private readonly username?: string;
  private readonly password?: string;
  private readonly connectTimeoutMs: number;
  private readonly reconnectBaseMs: number;
  private readonly reconnectMaxMs: number;
  private readonly maxReconnectAttempts: number;
  private readonly wsFactory: WebSocketFactory;
  private readonly urlContext?: MqttUrlValidationContext;
  private readonly onStatusChange?: (status: MqttWsStatus, error: string | null) => void;
  private readonly onMessage?: (topic: string, payload: string) => void;

  private ws: WebSocketLike | null = null;
  private reader = new MqttPacketReader();
  private subscriptions = new Set<string>();
  private nextPacketId = 1;
  private manualClose = false;
  private authRejected = false;
  private connackReceived = false;
  private awaitingPingresp = false;
  private reconnectAttempts = 0;

  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: MqttWsClientOptions) {
    this.url = options.url.trim();
    this.clientId = options.clientId ?? generateMqttClientId();
    this.keepaliveSec = Math.max(5, options.keepaliveSec ?? 30);
    this.username = options.username;
    this.password = options.password;
    this.connectTimeoutMs = options.connectTimeoutMs ?? 6000;
    this.reconnectBaseMs = options.reconnectBaseMs ?? 1000;
    this.reconnectMaxMs = options.reconnectMaxMs ?? 15000;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? 5;
    this.wsFactory = options.webSocketFactory ?? ((u, p) => new WebSocket(u, p) as unknown as WebSocketLike);
    this.urlContext = options.urlContext;
    this.onStatusChange = options.onStatusChange;
    this.onMessage = options.onMessage;
  }

  private setStatus(status: MqttWsStatus, error: string | null = null): void {
    this.status = status;
    this.lastError = error;
    this.onStatusChange?.(status, error);
  }

  private allocPacketId(): number {
    const id = this.nextPacketId;
    this.nextPacketId = this.nextPacketId >= 0xffff ? 1 : this.nextPacketId + 1;
    return id;
  }

  connect(): boolean {
    const check = validateMqttWsUrl(this.url, this.urlContext);
    if (!check.ok) {
      this.setStatus('error', check.error);
      return false;
    }

    this.manualClose = false;
    this.authRejected = false;
    this.reconnectAttempts = 0;
    this.openSocket(check.url, false);
    return true;
  }

  private openSocket(validUrl: string, isReconnect: boolean): void {
    this.clearTimers();
    this.reader.reset();
    this.connackReceived = false;
    this.awaitingPingresp = false;

    if (this.ws) {
      const prev = this.ws;
      this.ws = null;
      prev.onopen = null;
      prev.onclose = null;
      prev.onerror = null;
      prev.onmessage = null;
      try {
        prev.close();
      } catch {
        // Ignore stale close
      }
    }

    this.setStatus(isReconnect ? 'reconnecting' : 'connecting', null);

    let ws: WebSocketLike;
    try {
      ws = this.wsFactory(validUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch (err) {
      this.setStatus('error', err instanceof Error ? err.message : 'Falha ao abrir WebSocket MQTT.');
      return;
    }

    this.ws = ws;
    this.connectTimer = setTimeout(() => {
      if (this.ws !== ws || this.connackReceived) return;
      this.handleTransportFailure(ws, 'Timeout ao conectar ao broker MQTT.');
    }, this.connectTimeoutMs);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      ws.send(
        buildMqttConnectPacket({
          clientId: this.clientId,
          keepaliveSec: this.keepaliveSec,
          username: this.username,
          password: this.password,
          cleanSession: true,
        }),
      );
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let bytes: Uint8Array;
      if (ev.data instanceof ArrayBuffer) {
        bytes = new Uint8Array(ev.data);
      } else if (ArrayBuffer.isView(ev.data)) {
        bytes = new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength);
      } else if (typeof ev.data === 'string') {
        bytes = new TextEncoder().encode(ev.data);
      } else {
        return;
      }

      try {
        const packets = this.reader.push(bytes);
        for (const pkt of packets) {
          if (pkt.type === 'connack') {
            this.clearConnectTimer();
            if (pkt.returnCode === 0) {
              this.connackReceived = true;
              this.reconnectAttempts = 0;
              this.setStatus('connected', null);
              this.startKeepalive(ws);
              if (this.subscriptions.size > 0) {
                ws.send(buildMqttSubscribePacket(this.allocPacketId(), Array.from(this.subscriptions)));
              }
            } else {
              this.authRejected = pkt.returnCode === 4 || pkt.returnCode === 5;
              const msg = mapConnackError(pkt.returnCode);
              this.setStatus('error', msg);
              this.manualClose = this.authRejected;
              ws.close();
              return;
            }
          } else if (pkt.type === 'pingresp') {
            this.awaitingPingresp = false;
          } else if (pkt.type === 'publish') {
            this.onMessage?.(pkt.topic, pkt.payload);
          }
        }
      } catch (err) {
        this.handleTransportFailure(ws, err instanceof Error ? err.message : 'Pacote MQTT inválido.');
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      if (!this.connackReceived && !this.lastError) {
        this.lastError = 'Conexão recusada pelo broker MQTT WebSocket.';
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.clearTimers();
      this.ws = null;
      if (this.manualClose || this.authRejected) {
        if (!this.authRejected && this.status !== 'disconnected') {
          this.setStatus('disconnected', null);
        }
        return;
      }
      const reason =
        this.lastError ??
        (this.connackReceived
          ? 'Conexão MQTT encerrada pelo broker.'
          : 'Conexão recusada pelo broker MQTT WebSocket.');
      this.scheduleReconnect(validUrl, reason);
    };
  }

  private handleTransportFailure(ws: WebSocketLike, reason: string): void {
    this.clearTimers();
    if (this.ws === ws) {
      this.ws = null;
    }
    try {
      ws.close();
    } catch {
      // Ignore close failures
    }
    if (this.manualClose || this.authRejected) return;
    this.scheduleReconnect(this.url, reason);
  }

  private scheduleReconnect(validUrl: string, reason: string): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.setStatus('error', reason);
      return;
    }
    const delay = Math.min(
      this.reconnectMaxMs,
      this.reconnectBaseMs * 2 ** this.reconnectAttempts,
    );
    this.reconnectAttempts += 1;
    this.setStatus('reconnecting', `${reason} Tentando reconectar (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClose) {
        this.openSocket(validUrl, true);
      }
    }, delay);
  }

  private startKeepalive(ws: WebSocketLike): void {
    this.clearKeepaliveTimer();
    this.keepaliveTimer = setInterval(() => {
      if (this.ws !== ws || ws.readyState !== WS_OPEN) return;
      if (this.awaitingPingresp) {
        this.handleTransportFailure(ws, 'Timeout de keepalive MQTT (sem PINGRESP).');
        return;
      }
      this.awaitingPingresp = true;
      ws.send(buildMqttPingreqPacket());
    }, this.keepaliveSec * 1000);
  }

  subscribe(filter: string): void {
    if (!filter) return;
    const isNew = !this.subscriptions.has(filter);
    this.subscriptions.add(filter);
    if (isNew && this.status === 'connected' && this.ws?.readyState === WS_OPEN) {
      this.ws.send(buildMqttSubscribePacket(this.allocPacketId(), [filter]));
    }
  }

  unsubscribe(filter: string): void {
    if (!this.subscriptions.delete(filter)) return;
    if (this.status === 'connected' && this.ws?.readyState === WS_OPEN) {
      this.ws.send(buildMqttUnsubscribePacket(this.allocPacketId(), [filter]));
    }
  }

  publish(topic: string, payload: string): boolean {
    if (this.status !== 'connected' || !this.ws || this.ws.readyState !== WS_OPEN) {
      return false;
    }
    this.ws.send(buildMqttPublishPacket(topic, payload));
    return true;
  }

  disconnect(): void {
    this.manualClose = true;
    this.clearTimers();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onclose = null;
      ws.onerror = null;
      ws.onmessage = null;
      try {
        if (ws.readyState === WS_OPEN) {
          ws.send(buildMqttDisconnectPacket());
        }
        ws.close();
      } catch {
        // Ignore close errors
      }
    }
    this.reader.reset();
    this.setStatus('disconnected', null);
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private clearKeepaliveTimer(): void {
    if (this.keepaliveTimer !== null) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearConnectTimer();
    this.clearKeepaliveTimer();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
