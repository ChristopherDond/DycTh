const textEnc = new TextEncoder();
const textDec = new TextDecoder();

export function encodeRemainingLength(len: number): number[] {
  const out: number[] = [];
  let x = Math.max(0, Math.floor(len));
  do {
    let digit = x & 0x7f;
    x >>>= 7;
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return out;
}

function encodeUtf8String(value: string): Uint8Array {
  const bytes = textEnc.encode(value);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildPacket(firstByte: number, body: Uint8Array): Uint8Array {
  const remLen = encodeRemainingLength(body.length);
  const out = new Uint8Array(1 + remLen.length + body.length);
  out[0] = firstByte;
  out.set(remLen, 1);
  out.set(body, 1 + remLen.length);
  return out;
}

/** Encodes a minimal MQTT 3.1.1 QoS-0 PUBLISH packet without importing ESP32 WASM on the main thread. */
export function buildMqttPublishPacket(topic: string, payload: string): Uint8Array {
  const tBytes = encodeUtf8String(topic);
  const pBytes = textEnc.encode(payload);
  return buildPacket(0x30, concatBytes([tBytes, pBytes]));
}

export interface MqttConnectPacketOptions {
  clientId: string;
  keepaliveSec: number;
  username?: string;
  password?: string;
  cleanSession?: boolean;
}

export function buildMqttConnectPacket(opts: MqttConnectPacketOptions): Uint8Array {
  const cleanSession = opts.cleanSession ?? true;
  const hasUser = Boolean(opts.username && opts.username.length > 0);
  const hasPass = hasUser && Boolean(opts.password && opts.password.length > 0);

  let flags = 0;
  if (cleanSession) flags |= 0x02;
  if (hasUser) flags |= 0x80;
  if (hasPass) flags |= 0x40;

  const ka = Math.max(0, Math.min(65535, Math.floor(opts.keepaliveSec)));
  const variableHeader = new Uint8Array([
    0x00, 0x04, 77, 81, 84, 84, // "MQTT"
    0x04, // Protocol level 4 (3.1.1)
    flags,
    (ka >> 8) & 0xff,
    ka & 0xff,
  ]);

  const payloadParts: Uint8Array[] = [encodeUtf8String(opts.clientId)];
  if (hasUser) payloadParts.push(encodeUtf8String(opts.username!));
  if (hasPass) payloadParts.push(encodeUtf8String(opts.password!));

  return buildPacket(0x10, concatBytes([variableHeader, ...payloadParts]));
}

export function buildMqttSubscribePacket(packetId: number, filters: string[]): Uint8Array {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const parts: Uint8Array[] = [idBytes];
  for (const filter of filters) {
    parts.push(encodeUtf8String(filter), new Uint8Array([0x00]));
  }
  return buildPacket(0x82, concatBytes(parts));
}

export function buildMqttUnsubscribePacket(packetId: number, filters: string[]): Uint8Array {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const parts: Uint8Array[] = [idBytes];
  for (const filter of filters) {
    parts.push(encodeUtf8String(filter));
  }
  return buildPacket(0xa2, concatBytes(parts));
}

export function buildMqttPingreqPacket(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

export function buildMqttDisconnectPacket(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export type MqttDecodedPacket =
  | { type: 'connack'; sessionPresent: boolean; returnCode: number }
  | { type: 'suback'; packetId: number; returnCodes: number[] }
  | { type: 'unsuback'; packetId: number }
  | { type: 'publish'; topic: string; payload: string; qos: number; packetId?: number; dup: boolean; retain: boolean }
  | { type: 'pingresp' }
  | { type: 'other'; packetType: number };

/**
 * Incremental MQTT 3.1.1 packet reader tolerant of fragmented and concatenated frames.
 */
export class MqttPacketReader {
  private buffer: Uint8Array = new Uint8Array(0);

  push(chunk: Uint8Array): MqttDecodedPacket[] {
    if (chunk.length > 0) {
      this.buffer = concatBytes([this.buffer, chunk]);
    }
    const packets: MqttDecodedPacket[] = [];

    while (this.buffer.length >= 2) {
      const header = this.buffer[0];
      let mult = 1;
      let remLen = 0;
      let idx = 1;
      let completeLen = true;

      while (true) {
        if (idx >= this.buffer.length) {
          completeLen = false;
          break;
        }
        const digit = this.buffer[idx++];
        remLen += (digit & 0x7f) * mult;
        if ((digit & 0x80) === 0) break;
        mult *= 128;
        if (mult > 128 * 128 * 128) {
          this.buffer = new Uint8Array(0);
          throw new Error('Pacote MQTT malformado (Remaining Length inválido).');
        }
      }

      if (!completeLen || this.buffer.length < idx + remLen) {
        break;
      }

      const body = this.buffer.subarray(idx, idx + remLen);
      this.buffer = this.buffer.slice(idx + remLen);

      const pktType = (header >> 4) & 0x0f;
      if (pktType === 2 && body.length >= 2) {
        packets.push({
          type: 'connack',
          sessionPresent: (body[0] & 0x01) !== 0,
          returnCode: body[1],
        });
      } else if (pktType === 3 && body.length >= 2) {
        const dup = (header & 0x08) !== 0;
        const qos = (header >> 1) & 0x03;
        const retain = (header & 0x01) !== 0;
        const topicLen = (body[0] << 8) | body[1];
        let pos = 2 + topicLen;
        if (pos > body.length) continue;
        const topic = textDec.decode(body.subarray(2, pos));
        let packetId: number | undefined;
        if (qos > 0) {
          if (pos + 2 > body.length) continue;
          packetId = (body[pos] << 8) | body[pos + 1];
          pos += 2;
        }
        const payload = textDec.decode(body.subarray(pos));
        packets.push({ type: 'publish', topic, payload, qos, packetId, dup, retain });
      } else if (pktType === 9 && body.length >= 2) {
        packets.push({
          type: 'suback',
          packetId: (body[0] << 8) | body[1],
          returnCodes: Array.from(body.subarray(2)),
        });
      } else if (pktType === 11 && body.length >= 2) {
        packets.push({
          type: 'unsuback',
          packetId: (body[0] << 8) | body[1],
        });
      } else if (pktType === 13) {
        packets.push({ type: 'pingresp' });
      } else {
        packets.push({ type: 'other', packetType: pktType });
      }
    }

    return packets;
  }

  reset(): void {
    this.buffer = new Uint8Array(0);
  }
}
