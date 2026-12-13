import { describe, expect, it } from 'vitest';
import type { PlacedComponent } from '../../../catalog/components';
import type { McuBoardType, McuRunner } from '../../mcu/types';
import { SimBridge, type WorkerLike } from '../../simBridge';
import { createSimWorkerRuntime, type SimTickSnapshot, type SimWorkerInMessage, type SimWorkerOutMessage } from '../../simWorker';
import type { PhysicalLink, PhysicalLinkKind, PhysicalLinkStatus } from '../types';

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

class FakeLoopbackLink implements PhysicalLink {
  readonly kind: PhysicalLinkKind = 'serial';
  public status: PhysicalLinkStatus = 'disconnected';
  public lastError: string | null = null;
  public written: Uint8Array[] = [];
  private dataListeners = new Set<(bytes: Uint8Array) => void>();
  private statusListeners = new Set<(status: PhysicalLinkStatus, error: string | null) => void>();

  async connect() {
    this.status = 'connected';
    this.lastError = null;
    for (const cb of this.statusListeners) cb('connected', null);
  }

  async write(bytes: Uint8Array) {
    this.written.push(new Uint8Array(bytes));
  }

  onData(cb: (bytes: Uint8Array) => void) {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  onStatusChange(cb: (status: PhysicalLinkStatus, error: string | null) => void) {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  async close() {
    this.status = 'disconnected';
    for (const cb of this.statusListeners) cb('disconnected', null);
  }

  emitIncoming(text: string) {
    const bytes = new TextEncoder().encode(text);
    for (const cb of this.dataListeners) cb(bytes);
  }

  emitDisconnectError(message: string) {
    this.status = 'error';
    this.lastError = message;
    for (const cb of this.statusListeners) cb('error', message);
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

describe('PhysicalLink + SimBridge + SimWorker integration (C1)', () => {
  it('bridges mirror TX/RX and monitor read-only without stopping simulation on unplug', async () => {
    const worker = new MockWorker();
    const bridge = new SimBridge(undefined, { workerFactory: () => worker });
    const link = new FakeLoopbackLink();

    const uno: PlacedComponent = {
      id: 'uno-1',
      type: 'arduino_uno',
      label: 'Arduino Uno',
      position: [0, 0, 0],
      rotationY: 0,
      props: { hexOrBin: ':00000001FF', binaryFormat: 'hex' },
    };
    bridge.syncCircuit([uno], [], false);
    bridge.setRunning(true);

    const ok = await bridge.connectPhysicalLink(link, { mode: 'mirror', targetMcuId: 'uno-1' });
    expect(ok).toBe(true);
    expect(bridge.physicalLinkStatus).toBe('connected');

    // 1. MCU TX bytes from worker -> written to physical link in mirror mode
    bridge.stepFrame(0.016, {}, {});
    worker.emit({
      type: 'tickResult',
      simulatedUs: 16_000,
      snapshot: makeSnapshot({ uartTxBytes: { 'uno-1': [65, 66, 10] } }),
    });
    expect(link.written).toHaveLength(1);
    expect(new TextDecoder().decode(link.written[0])).toBe('AB\n');

    // 2. Physical RX -> logged and injected as serialRx into worker
    link.emitIncoming('HW_ACK\n');
    expect(bridge.serialLogs).toContain('[USB] HW_ACK');
    const rxMsgs = worker.sent.filter((m) => m.type === 'serialRx');
    expect(rxMsgs).toHaveLength(1);
    if (rxMsgs[0].type === 'serialRx') {
      expect(rxMsgs[0].mcuId).toBe('uno-1');
      expect(new TextDecoder().decode(new Uint8Array(rxMsgs[0].bytes))).toBe('HW_ACK\n');
    }

    // 3. sendSerialInput -> injects into worker and writes to physical link in mirror mode
    bridge.sendSerialInput('CMD\n', 'uno-1');
    expect(bridge.serialLogs).toContain('> CMD');
    expect(link.written).toHaveLength(2);
    expect(new TextDecoder().decode(link.written[1])).toBe('CMD\n');

    // 4. Switch to monitor mode -> incoming data logs only, no serialRx, no TX mirror
    bridge.setPhysicalLinkMode('monitor');
    link.emitIncoming('MON_ONLY\n');
    expect(bridge.serialLogs).toContain('[USB] MON_ONLY');
    expect(worker.sent.filter((m) => m.type === 'serialRx')).toHaveLength(2); // unchanged from before MON_ONLY

    bridge.stepFrame(0.016, {}, {});
    worker.emit({
      type: 'tickResult',
      simulatedUs: 16_000,
      snapshot: makeSnapshot({ uartTxBytes: { 'uno-1': [88, 10] } }),
    });
    expect(link.written).toHaveLength(2); // not mirrored in monitor mode

    // 5. Physical disconnect error does NOT stop simulation
    link.emitDisconnectError('Cabo serial desconectado.');
    expect(bridge.physicalLinkStatus).toBe('error');
    expect(bridge.physicalLinkError).toBe('Cabo serial desconectado.');
    expect(bridge.running).toBe(true);

    bridge.dispose();
  });

  it('routes serialRx and captures uartTxBytes across all 4 board families in simWorker', () => {
    const out: SimWorkerOutMessage[] = [];
    const receivedByBoard = new Map<string, Array<{ rxPin: string; byte: number }>>();
    const txTriggers = new Map<string, (txPin: string, byte: number) => void>();

    const runtime = createSimWorkerRuntime((msg) => out.push(msg), {
      createRunner: (comp): McuRunner => {
        const boardType = comp.type as McuBoardType;
        return {
          boardType,
          logicVoltage: boardType.startsWith('arduino') ? 5 : 3.3,
          reset() {},
          attachUartTxCallback(cb) {
            txTriggers.set(comp.id, cb);
          },
          receiveUartByte(rxPin, byte) {
            const list = receivedByBoard.get(comp.id) ?? [];
            list.push({ rxPin, byte });
            receivedByBoard.set(comp.id, list);
          },
          step() {
            return { pins: {}, serialLines: [], diagnostics: [] };
          },
        };
      },
    });

    const boards: PlacedComponent[] = [
      { id: 'm1', type: 'arduino_uno', label: 'Uno', position: [0, 0, 0], rotationY: 0, props: { hexOrBin: ':00', binaryFormat: 'hex' } },
      { id: 'm2', type: 'rpi_pico', label: 'Pico', position: [0.1, 0, 0], rotationY: 0, props: { hexOrBin: 'AA==', binaryFormat: 'bin' } },
      { id: 'm3', type: 'esp32_devkit', label: 'ESP32', position: [0.2, 0, 0], rotationY: 0, props: { hexOrBin: 'AA==', binaryFormat: 'wasm' } },
      { id: 'm4', type: 'rpi_sbc', label: 'RPi', position: [0.3, 0, 0], rotationY: 0, props: { code: '' } },
    ];

    runtime.handleMessage({ type: 'syncCircuit', components: boards, wires: [] });

    runtime.handleMessage({ type: 'serialRx', mcuId: 'm1', bytes: [65] });
    runtime.handleMessage({ type: 'serialRx', mcuId: 'm2', bytes: [66] });
    runtime.handleMessage({ type: 'serialRx', mcuId: 'm3', bytes: [67] });
    runtime.handleMessage({ type: 'serialRx', mcuId: 'm4', bytes: [68] });

    expect(receivedByBoard.get('m1')).toEqual([{ rxPin: 'D0', byte: 65 }]);
    expect(receivedByBoard.get('m2')).toEqual([{ rxPin: 'GP1', byte: 66 }]);
    expect(receivedByBoard.get('m3')).toEqual([{ rxPin: 'G3', byte: 67 }]);
    expect(receivedByBoard.get('m4')).toEqual([{ rxPin: 'GPIO15', byte: 68 }]);

    // Trigger UART0 TX on Uno & RPi and verify uartTxBytes is drained on next tick
    txTriggers.get('m1')?.('D1', 79);
    txTriggers.get('m1')?.('D18', 99); // secondary Mega UART must not pollute primary link
    txTriggers.get('m4')?.('GPIO14', 75);

    runtime.handleMessage({
      type: 'tick',
      durationUs: 1000,
      distancesBySensorId: {},
      irBlackBySensorId: {},
    });

    const last = out.at(-1);
    expect(last?.type).toBe('tickResult');
    if (last?.type === 'tickResult') {
      expect(last.snapshot.uartTxBytes).toEqual({
        m1: [79],
        m4: [75],
      });
    }
  });
});
