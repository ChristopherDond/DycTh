import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlacedComponent } from '../../../catalog/components';
import { stripProjectForShare } from '../../../projects/shareLink';
import { BLANK_PROJECT } from '../../../projects/projectStore';
import { SimBridge, type WorkerLike } from '../../simBridge';
import type { SimTickSnapshot, SimWorkerInMessage, SimWorkerOutMessage } from '../../simWorker';
import {
  buildMqttConnectPacket,
  buildMqttPingreqPacket,
  buildMqttPublishPacket,
  buildMqttSubscribePacket,
  MqttPacketReader,
} from '../mqttPacket';
import {
  applyMqttPrefix,
  MqttWsClient,
  RecentMqttEchoGuard,
  stripMqttPrefix,
  validateMqttWsUrl,
  type WebSocketLike,
} from '../mqttWsClient';

class FakeBrokerWebSocket implements WebSocketLike {
  public readyState = 0; // CONNECTING
  public binaryType: BinaryType = 'arraybuffer';
  public onopen: ((ev: unknown) => void) | null = null;
  public onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  public onerror: ((ev: unknown) => void) | null = null;
  public onmessage: ((ev: { data: unknown }) => void) | null = null;
  public sentPackets: Uint8Array[] = [];
  public closed = false;

  send(data: Uint8Array | ArrayBuffer | string) {
    const bytes =
      data instanceof Uint8Array
        ? new Uint8Array(data)
        : data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : new TextEncoder().encode(data);
    this.sentPackets.push(bytes);
  }

  close(code = 1000, reason = '') {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.closed = true;
    this.onclose?.({ code, reason });
  }

  serverOpen() {
    this.readyState = 1;
    this.onopen?.({});
  }

  serverSend(bytes: Uint8Array) {
    this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  }

  serverFailAndClose() {
    this.onerror?.({});
    this.close(1006, 'abnormal');
  }
}

class MockWorker implements WorkerLike {
  public onmessage: ((event: MessageEvent<SimWorkerOutMessage>) => void) | null = null;
  public onerror: ((event: ErrorEvent) => unknown) | null = null;
  public sent: SimWorkerInMessage[] = [];

  postMessage(msg: SimWorkerInMessage) {
    this.sent.push(msg);
  }

  terminate() {}

  emit(msg: SimWorkerOutMessage) {
    this.onmessage?.({ data: msg } as MessageEvent<SimWorkerOutMessage>);
  }
}

function makeSnapshot(partial: Partial<SimTickSnapshot> = {}): SimTickSnapshot {
  return {
    faults: [],
    halted: false,
    ledStates: {},
    servoAngles: {},
    buzzerFreqs: {},
    mcuOutputs: {},
    motors: { left: 0, right: 0 },
    robotBindings: {},
    hcsr04Bindings: [],
    irBindings: [],
    servoBindings: [],
    i2cBindings: [],
    neopixelBindings: [],
    spiBindings: [],
    uartLinks: [],
    powerBudget: { totalLoadMa: 0, maxSupplyMa: 0, overloaded: false },
    rfPacketCount: 0,
    relayStates: {},
    l298nMotors: {},
    oledBuffers: {},
    lcdDisplays: {},
    stepperAngles: {},
    armAngles: {},
    neopixelColors: {},
    iotEvents: [],
    serialLines: [],
    diagnostics: [],
    thermalStates: {},
    ambientTempC: 25,
    ...partial,
  };
}

describe('MQTT 3.1.1 packet codec, parser, URL validation & client (C2)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('parses fragmented and concatenated MQTT packets (CONNACK, SUBACK, PUBLISH, PINGRESP)', () => {
    const reader = new MqttPacketReader();
    const connack = new Uint8Array([0x20, 0x02, 0x01, 0x00]);
    const suback = new Uint8Array([0x90, 0x03, 0x00, 0x01, 0x00]);
    const pub0 = buildMqttPublishPacket('lab/temp', '26.4');
    // QoS 1 PUBLISH with packetId 0x0007
    const tBytes = new TextEncoder().encode('lab/cmd');
    const pBytes = new TextEncoder().encode('ON');
    const pub1 = new Uint8Array([
      0x32,
      2 + tBytes.length + 2 + pBytes.length,
      (tBytes.length >> 8) & 0xff,
      tBytes.length & 0xff,
      ...tBytes,
      0x00,
      0x07,
      ...pBytes,
    ]);
    const pingresp = new Uint8Array([0xd0, 0x00]);

    const stream = new Uint8Array(
      connack.length + suback.length + pub0.length + pub1.length + pingresp.length,
    );
    let off = 0;
    for (const part of [connack, suback, pub0, pub1, pingresp]) {
      stream.set(part, off);
      off += part.length;
    }

    // Feed 1 byte at a time to stress fragmentation
    const decoded = [];
    for (let i = 0; i < stream.length; i++) {
      decoded.push(...reader.push(stream.subarray(i, i + 1)));
    }

    expect(decoded).toEqual([
      { type: 'connack', sessionPresent: true, returnCode: 0 },
      { type: 'suback', packetId: 1, returnCodes: [0] },
      { type: 'publish', topic: 'lab/temp', payload: '26.4', qos: 0, packetId: undefined, dup: false, retain: false },
      { type: 'publish', topic: 'lab/cmd', payload: 'ON', qos: 1, packetId: 7, dup: false, retain: false },
      { type: 'pingresp' },
    ]);
  });

  it('validates wss:// on https and restricts ws:// to localhost/dev', () => {
    expect(
      validateMqttWsUrl('ws://broker.hivemq.com:8000/mqtt', {
        pageProtocol: 'https:',
        pageHostname: 'dycth.vercel.app',
        isDev: false,
      }).ok,
    ).toBe(false);

    expect(
      validateMqttWsUrl('wss://broker.hivemq.com:8884/mqtt', {
        pageProtocol: 'https:',
        pageHostname: 'dycth.vercel.app',
        isDev: false,
      }).ok,
    ).toBe(true);

    expect(
      validateMqttWsUrl('ws://localhost:9001/mqtt', {
        pageProtocol: 'http:',
        pageHostname: 'localhost',
        isDev: true,
      }).ok,
    ).toBe(true);

    expect(
      validateMqttWsUrl('ws://192.168.1.50:9001/mqtt', {
        pageProtocol: 'http:',
        pageHostname: 'app.example.com',
        isDev: false,
      }).ok,
    ).toBe(false);

    expect(validateMqttWsUrl('http://broker.local', {}).ok).toBe(false);
  });

  it('handles keepalive PINGREQ/PINGRESP, subscribe/publish, auth failure, and backoff reconnect', () => {
    vi.useFakeTimers();
    const sockets: FakeBrokerWebSocket[] = [];
    const statuses: Array<{ status: string; error: string | null }> = [];
    const incoming: Array<{ topic: string; payload: string }> = [];

    const client = new MqttWsClient({
      url: 'wss://broker.example.com/mqtt',
      clientId: 'dycth_test_1',
      keepaliveSec: 10,
      username: 'alice',
      password: 'secret',
      connectTimeoutMs: 2000,
      reconnectBaseMs: 500,
      reconnectMaxMs: 2000,
      maxReconnectAttempts: 2,
      webSocketFactory: () => {
        const ws = new FakeBrokerWebSocket();
        sockets.push(ws);
        return ws;
      },
      urlContext: { pageProtocol: 'https:', pageHostname: 'dycth.vercel.app', isDev: false },
      onStatusChange: (status, error) => statuses.push({ status, error }),
      onMessage: (topic, payload) => incoming.push({ topic, payload }),
    });

    client.subscribe('dycth/cmd/#');
    expect(client.connect()).toBe(true);
    expect(sockets).toHaveLength(1);

    sockets[0].serverOpen();
    expect(sockets[0].sentPackets[0]).toEqual(
      buildMqttConnectPacket({
        clientId: 'dycth_test_1',
        keepaliveSec: 10,
        username: 'alice',
        password: 'secret',
      }),
    );

    // Server sends CONNACK OK -> client must auto-send SUBSCRIBE
    sockets[0].serverSend(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
    expect(client.status).toBe('connected');
    expect(sockets[0].sentPackets[1]).toEqual(buildMqttSubscribePacket(1, ['dycth/cmd/#']));

    // Bidirectional publish
    expect(client.publish('dycth/telemetry', '42')).toBe(true);
    expect(sockets[0].sentPackets[2]).toEqual(buildMqttPublishPacket('dycth/telemetry', '42'));
    sockets[0].serverSend(buildMqttPublishPacket('dycth/cmd/led', 'ON'));
    expect(incoming).toEqual([{ topic: 'dycth/cmd/led', payload: 'ON' }]);

    // Keepalive PINGREQ at 10s + PINGRESP
    vi.advanceTimersByTime(10_000);
    expect(sockets[0].sentPackets[3]).toEqual(buildMqttPingreqPacket());
    sockets[0].serverSend(new Uint8Array([0xd0, 0x00]));

    // Next keepalive at 20s succeeds; missing PINGRESP by 30s triggers disconnect + reconnect backoff
    vi.advanceTimersByTime(10_000);
    expect(sockets[0].sentPackets[4]).toEqual(buildMqttPingreqPacket());
    vi.advanceTimersByTime(10_000);
    expect(client.status).toBe('reconnecting');

    // Backoff fires after 500ms -> opens 2nd socket -> CONNACK resubscribes
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    sockets[1].serverOpen();
    sockets[1].serverSend(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
    expect(client.status).toBe('connected');
    expect(sockets[1].sentPackets[1]).toEqual(buildMqttSubscribePacket(2, ['dycth/cmd/#']));

    client.disconnect();
    expect(client.status).toBe('disconnected');

    // Auth failure (CONNACK returnCode 4) must NOT reconnect
    const authSockets: FakeBrokerWebSocket[] = [];
    const authClient = new MqttWsClient({
      url: 'wss://broker.example.com/mqtt',
      username: 'bad',
      password: 'wrong',
      webSocketFactory: () => {
        const ws = new FakeBrokerWebSocket();
        authSockets.push(ws);
        return ws;
      },
      urlContext: { pageProtocol: 'https:', pageHostname: 'dycth.vercel.app', isDev: false },
    });
    authClient.connect();
    authSockets[0].serverOpen();
    authSockets[0].serverSend(new Uint8Array([0x20, 0x02, 0x00, 0x04]));
    expect(authClient.status).toBe('error');
    expect(authClient.lastError).toMatch(/autenticação/i);
    vi.advanceTimersByTime(10_000);
    expect(authSockets).toHaveLength(1);
  });

  it('normalizes topic prefixes and suppresses broker reflection echoes via RecentMqttEchoGuard', () => {
    expect(applyMqttPrefix('/sala1/', '/dycth/led')).toBe('sala1/dycth/led');
    expect(stripMqttPrefix('sala1', 'sala1/dycth/led')).toBe('dycth/led');
    expect(stripMqttPrefix('sala1', 'other/dycth/led')).toBeNull();

    let fakeNow = 1000;
    const guard = new RecentMqttEchoGuard({ ttlMs: 2000, now: () => fakeNow });
    guard.recordOutbound('sala1/temp', '25');
    expect(guard.consumeIfEcho('sala1/temp', '25')).toBe(true);
    // Second identical message from physical device passes through
    expect(guard.consumeIfEcho('sala1/temp', '25')).toBe(false);

    guard.recordOutbound('sala1/temp', '26');
    fakeNow += 2500; // expired
    expect(guard.consumeIfEcho('sala1/temp', '26')).toBe(false);
  });

  it('bridges SimBridge bidirectionally with prefix, anti-echo, and zero credential leaks', () => {
    const worker = new MockWorker();
    const sockets: FakeBrokerWebSocket[] = [];
    const bridge = new SimBridge(undefined, {
      workerFactory: () => worker,
      webSocketFactory: () => {
        const ws = new FakeBrokerWebSocket();
        sockets.push(ws);
        return ws;
      },
    });

    const esp: PlacedComponent = {
      id: 'esp-1',
      type: 'esp32_devkit',
      label: 'ESP32',
      position: [0, 0, 0],
      rotationY: 0,
      props: { hexOrBin: 'AA==', binaryFormat: 'wasm' },
    };
    bridge.syncCircuit([esp], [], false);
    worker.emit({
      type: 'ready',
      snapshot: makeSnapshot({ mqttSubscriptions: ['dycth/#'] }),
    });

    bridge.connectMqttWs('wss://broker.example.com/mqtt', {
      username: 'secret_user',
      password: 'super_secret_password',
      prefix: 'lab1',
    });
    sockets[0].serverOpen();
    sockets[0].serverSend(new Uint8Array([0x20, 0x02, 0x00, 0x00]));

    expect(bridge.mqttWsConnected).toBe(true);
    expect(bridge.mqttPrefix).toBe('lab1');
    // Subscribed with prefix "lab1/dycth/#"
    expect(sockets[0].sentPackets[1]).toEqual(buildMqttSubscribePacket(1, ['lab1/dycth/#']));

    // Sim emits TX event on "dycth/temp" -> published externally as "lab1/dycth/temp"
    bridge.setRunning(true);
    bridge.stepFrame(0.016, {}, {});
    worker.emit({
      type: 'tickResult',
      simulatedUs: 16_000,
      snapshot: makeSnapshot({
        mqttSubscriptions: ['dycth/#'],
        iotEvents: [
          {
            id: 'e1',
            protocol: 'mqtt',
            direction: 'tx',
            topicOrUrl: 'dycth/temp',
            payload: '24.5',
            timestamp: 1000,
          },
        ],
      }),
    });
    expect(sockets[0].sentPackets[2]).toEqual(buildMqttPublishPacket('lab1/dycth/temp', '24.5'));

    // Broker reflects "lab1/dycth/temp" -> "24.5" back: MUST be suppressed (anti-echo)
    sockets[0].serverSend(buildMqttPublishPacket('lab1/dycth/temp', '24.5'));
    expect(worker.sent.filter((m) => m.type === 'mqttPublish')).toHaveLength(0);

    // Physical device publishes "lab1/dycth/cmd" -> "BLINK": MUST forward to worker as "dycth/cmd"
    sockets[0].serverSend(buildMqttPublishPacket('lab1/dycth/cmd', 'BLINK'));
    const pubMsgs = worker.sent.filter((m) => m.type === 'mqttPublish');
    expect(pubMsgs).toEqual([{ type: 'mqttPublish', topic: 'dycth/cmd', payload: 'BLINK' }]);

    // Unrelated topic outside prefix "lab1" is ignored
    sockets[0].serverSend(buildMqttPublishPacket('other/dycth/cmd', 'NOPE'));
    expect(worker.sent.filter((m) => m.type === 'mqttPublish')).toHaveLength(1);

    // Credentials never appear in telemetry logs or exported project
    expect(JSON.stringify(bridge.iotLogs)).not.toContain('super_secret_password');
    expect(JSON.stringify(stripProjectForShare(BLANK_PROJECT))).not.toContain('super_secret_password');

    bridge.dispose();
  });
});
