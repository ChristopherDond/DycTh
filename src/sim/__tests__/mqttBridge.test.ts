import { describe, expect, it } from 'vitest';
import type { Esp32Socket } from '@hdevlop/esp32-wasm';
import {
  buildMqttPublishPacket,
  topicMatches,
  VirtualMqttBroker,
} from '../iot/mqttBridge';

function createMockSocket(host = 'broker.local', port = 1883): Esp32Socket & { sent: Uint8Array[] } {
  const sent: Uint8Array[] = [];
  let state: 'connecting' | 'open' | 'closed' = 'connecting';
  return {
    id: 1,
    host,
    port,
    secure: false,
    sent,
    get state() {
      return state;
    },
    accept() {
      state = 'open';
    },
    refuse() {
      state = 'closed';
    },
    send(data) {
      sent.push(typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data));
    },
    close() {
      state = 'closed';
    },
    read() {
      return new Uint8Array(0);
    },
  };
}

function encodeUtf8Field(s: string): number[] {
  const b = new TextEncoder().encode(s);
  return [(b.length >> 8) & 0xff, b.length & 0xff, ...b];
}

describe('VirtualMqttBroker (ESP32 IoT bridge)', () => {
  it('handles CONNECT -> CONNACK, PUBLISH telemetry, and host -> subscriber delivery', () => {
    const broker = new VirtualMqttBroker();
    const sock = createMockSocket();
    broker.handleSocket(sock);
    expect(sock.state).toBe('open');

    // MQTT CONNECT (fixed 0x10 + len 12 + MQTT v4)
    const connectPkt = new Uint8Array([0x10, 12, 0, 4, 77, 81, 84, 84, 4, 2, 0, 60, 0, 0]);
    sock.onData?.(connectPkt);
    expect(Array.from(sock.sent[0])).toEqual([0x20, 0x02, 0x00, 0x00]); // CONNACK

    // MQTT SUBSCRIBE to "dycth/cmd/#" (pktId=1, QoS=0)
    const subBody = [0x00, 0x01, ...encodeUtf8Field('dycth/cmd/#'), 0x00];
    sock.onData?.(new Uint8Array([0x82, subBody.length, ...subBody]));
    expect(Array.from(sock.sent[1])).toEqual([0x90, 0x03, 0x00, 0x01, 0x00]); // SUBACK

    // Host publishes to "dycth/cmd/led" -> delivered to subscribed ESP32 socket
    broker.publishFromHost('dycth/cmd/led', 'ON');
    expect(sock.sent).toHaveLength(3);
    expect(sock.sent[2]).toEqual(buildMqttPublishPacket('dycth/cmd/led', 'ON'));

    // ESP32 publishes telemetry "dycth/temp" -> "26.5"
    const pubPkt = buildMqttPublishPacket('dycth/temp', '26.5');
    sock.onData?.(pubPkt);

    const events = broker.drainEvents();
    expect(events.some((e) => e.direction === 'tx' && e.topicOrUrl === 'dycth/temp' && e.payload === '26.5')).toBe(true);
    expect(events.some((e) => e.direction === 'rx' && e.topicOrUrl === 'dycth/cmd/led' && e.payload === 'ON')).toBe(true);
  });

  it('matches MQTT single-level (+) and multi-level (#) wildcards', () => {
    expect(topicMatches('sensors/+/temp', 'sensors/esp1/temp')).toBe(true);
    expect(topicMatches('sensors/+/temp', 'sensors/esp1/hum')).toBe(false);
    expect(topicMatches('dycth/#', 'dycth/a/b/c')).toBe(true);
  });
});
