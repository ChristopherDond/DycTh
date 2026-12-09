import { httpOverFetch, type Esp32Socket } from '@hdevlop/esp32-wasm';

export interface IotEvent {
  id: string;
  protocol: 'mqtt' | 'http';
  direction: 'tx' | 'rx';
  topicOrUrl: string;
  payload: string;
  timestamp: number;
}

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

export function topicMatches(filter: string, topic: string): boolean {
  if (filter === '#' || filter === topic) return true;
  const fParts = filter.split('/');
  const tParts = topic.split('/');
  for (let i = 0; i < fParts.length; i++) {
    if (fParts[i] === '#') return true;
    if (i >= tParts.length) return false;
    if (fParts[i] !== '+' && fParts[i] !== tParts[i]) return false;
  }
  return fParts.length === tParts.length;
}

function encodeRemainingLength(len: number): number[] {
  const out: number[] = [];
  let x = len;
  do {
    let digit = x & 0x7f;
    x >>= 7;
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return out;
}

export function buildMqttPublishPacket(topic: string, payload: string): Uint8Array {
  const tBytes = textEnc.encode(topic);
  const pBytes = textEnc.encode(payload);
  const bodyLen = 2 + tBytes.length + pBytes.length;
  const header = [0x30, ...encodeRemainingLength(bodyLen)];
  const out = new Uint8Array(header.length + bodyLen);
  out.set(header, 0);
  let idx = header.length;
  out[idx++] = (tBytes.length >> 8) & 0xff;
  out[idx++] = tBytes.length & 0xff;
  out.set(tBytes, idx);
  idx += tBytes.length;
  out.set(pBytes, idx);
  return out;
}

interface ClientSession {
  socket: Esp32Socket;
  buffer: number[];
  subs: Set<string>;
}

interface LocalMqttClient {
  subs: Set<string>;
  onMessage: (topic: string, payload: string) => void;
}

/**
 * In-memory MQTT v3.1.1 broker over Esp32Socket (ESP32/ESP32-S3) and in-process clients
 * (Raspberry Pi Pico W CYW43 & Raspberry Pi SBC paho.mqtt), plus event streaming for the IoT panel.
 */
export class VirtualMqttBroker {
  private sessions = new Set<ClientSession>();
  private localClients = new Set<LocalMqttClient>();
  private events: IotEvent[] = [];
  private seq = 0;

  registerLocalClient(onMessage: (topic: string, payload: string) => void) {
    const client: LocalMqttClient = { subs: new Set(), onMessage };
    this.localClients.add(client);
    return {
      subscribe: (filter: string) => {
        client.subs.add(filter);
      },
      publish: (topic: string, payload: string) => {
        this.pushEvent('mqtt', 'tx', topic, payload);
        this.deliverToSockets(topic, payload);
        this.deliverToLocalClients(topic, payload, client);
      },
      disconnect: () => {
        this.localClients.delete(client);
      },
    };
  }

  private deliverToSockets(topic: string, payload: string, exclude?: ClientSession) {
    const pkt = buildMqttPublishPacket(topic, payload);
    for (const s of this.sessions) {
      if (s === exclude || s.socket.state !== 'open') continue;
      for (const filter of s.subs) {
        if (topicMatches(filter, topic)) {
          s.socket.send(pkt);
          break;
        }
      }
    }
  }

  private deliverToLocalClients(topic: string, payload: string, exclude?: LocalMqttClient) {
    for (const c of this.localClients) {
      if (c === exclude) continue;
      for (const filter of c.subs) {
        if (topicMatches(filter, topic)) {
          c.onMessage(topic, payload);
          break;
        }
      }
    }
  }

  private pushEvent(protocol: 'mqtt' | 'http', direction: 'tx' | 'rx', topicOrUrl: string, payload: string) {
    this.events.push({
      id: `iot_${++this.seq}`,
      protocol,
      direction,
      topicOrUrl,
      payload,
      timestamp: Date.now(),
    });
    if (this.events.length > 100) this.events.shift();
  }

  recordHttp(url: string, method = 'GET') {
    this.pushEvent('http', 'tx', url, method);
  }

  drainEvents(): IotEvent[] {
    const copy = this.events;
    this.events = [];
    return copy;
  }

  handleSocket(socket: Esp32Socket) {
    socket.accept();
    const session: ClientSession = { socket, buffer: [], subs: new Set() };
    this.sessions.add(session);

    socket.onData = (bytes) => {
      for (let i = 0; i < bytes.length; i++) session.buffer.push(bytes[i]);
      this.processBuffer(session);
    };
    socket.onClose = () => {
      this.sessions.delete(session);
    };
  }

  publishFromHost(topic: string, payload: string) {
    this.pushEvent('mqtt', 'rx', topic, payload);
    this.deliverToSockets(topic, payload);
    this.deliverToLocalClients(topic, payload);
  }

  private processBuffer(session: ClientSession) {
    while (session.buffer.length >= 2) {
      const header = session.buffer[0];
      let mult = 1;
      let remLen = 0;
      let idx = 1;
      let completeLen = true;
      while (true) {
        if (idx >= session.buffer.length) {
          completeLen = false;
          break;
        }
        const digit = session.buffer[idx++];
        remLen += (digit & 0x7f) * mult;
        mult *= 128;
        if ((digit & 0x80) === 0) break;
      }
      if (!completeLen || session.buffer.length < idx + remLen) break;

      const body = session.buffer.slice(idx, idx + remLen);
      session.buffer.splice(0, idx + remLen);

      const pktType = (header >> 4) & 0x0f;
      if (pktType === 1) {
        // CONNECT -> CONNACK
        session.socket.send(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
      } else if (pktType === 3 && body.length >= 2) {
        // PUBLISH
        const qos = (header >> 1) & 0x03;
        const topicLen = (body[0] << 8) | body[1];
        let pos = 2 + topicLen;
        const topic = textDec.decode(new Uint8Array(body.slice(2, pos)));
        if (qos > 0 && pos + 2 <= body.length) {
          const pidHi = body[pos++];
          const pidLo = body[pos++];
          if (qos === 1) session.socket.send(new Uint8Array([0x40, 0x02, pidHi, pidLo]));
        }
        const payload = textDec.decode(new Uint8Array(body.slice(pos)));
        this.pushEvent('mqtt', 'tx', topic, payload);
        // Loop back to other subscribed socket and in-process clients
        this.deliverToSockets(topic, payload, session);
        this.deliverToLocalClients(topic, payload);
      } else if (pktType === 8 && body.length >= 5) {
        // SUBSCRIBE -> SUBACK
        const pidHi = body[0];
        const pidLo = body[1];
        let pos = 2;
        const grantCodes: number[] = [];
        while (pos + 2 <= body.length) {
          const fLen = (body[pos] << 8) | body[pos + 1];
          pos += 2;
          const filter = textDec.decode(new Uint8Array(body.slice(pos, pos + fLen)));
          pos += fLen + 1; // skip requested QoS byte
          session.subs.add(filter);
          grantCodes.push(0x00);
        }
        session.socket.send(new Uint8Array([0x90, 2 + grantCodes.length, pidHi, pidLo, ...grantCodes]));
      } else if (pktType === 12) {
        // PINGREQ -> PINGRESP
        session.socket.send(new Uint8Array([0xd0, 0x00]));
      } else if (pktType === 14) {
        session.socket.close();
      }
    }
  }
}

export function createEsp32TcpRouter(broker: VirtualMqttBroker) {
  const httpHandler = httpOverFetch({
    onRequest: (url, init) => {
      broker.recordHttp(url, init.method ?? 'GET');
    },
  });
  return (socket: Esp32Socket) => {
    if (socket.port === 1883 || socket.port === 8883) {
      broker.handleSocket(socket);
    } else if (socket.port === 80 || socket.port === 443) {
      httpHandler(socket);
    } else {
      socket.refuse();
    }
  };
}
