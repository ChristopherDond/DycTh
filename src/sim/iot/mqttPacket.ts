const textEnc = new TextEncoder();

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

/** Encodes a minimal MQTT 3.1.1 QoS-0 PUBLISH packet without importing ESP32 WASM on the main thread. */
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
