import { describe, expect, it, vi } from 'vitest';
import {
  classifyPhysicalLinkError,
  DEFAULT_LOOPBACK_PROBE,
  getDiagnosticHintForCause,
  getUsbDriverHint,
  runPhysicalLinkDiagnostic,
} from '../linkDiagnostics';
import type { PhysicalLink, PhysicalLinkKind, PhysicalLinkStatus } from '../types';

function createMockLink(
  kind: PhysicalLinkKind,
  behavior: {
    connectError?: unknown;
    echoMode?: 'exact' | 'different' | 'none';
    writeError?: unknown;
  } = {},
) {
  let status: PhysicalLinkStatus = 'disconnected';
  let lastError: string | null = null;
  const listeners = new Set<(bytes: Uint8Array) => void>();
  const closeSpy = vi.fn(async () => {
    status = 'disconnected';
  });

  const link: PhysicalLink = {
    kind,
    get status() {
      return status;
    },
    get lastError() {
      return lastError;
    },
    async connect() {
      if (behavior.connectError) {
        status = 'error';
        lastError =
          behavior.connectError instanceof Error
            ? behavior.connectError.message
            : String(behavior.connectError);
        throw behavior.connectError;
      }
      status = 'connected';
    },
    async write(bytes: Uint8Array) {
      if (behavior.writeError) throw behavior.writeError;
      if (behavior.echoMode === 'exact') {
        queueMicrotask(() => {
          for (const cb of listeners) cb(new Uint8Array(bytes));
        });
      } else if (behavior.echoMode === 'different') {
        queueMicrotask(() => {
          const payload = new TextEncoder().encode('HELLO_BOARD\n');
          for (const cb of listeners) cb(payload);
        });
      }
    },
    onData(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    close: closeSpy,
  };

  return { link, closeSpy };
}

describe('A2: Web Serial & Web Bluetooth guided diagnostics', () => {
  it('classifies permission denied, cancelled, busy port, and disconnected errors accurately', () => {
    expect(classifyPhysicalLinkError(Object.assign(new Error('denied'), { name: 'SecurityError' }))).toBe(
      'permission_denied',
    );
    expect(classifyPhysicalLinkError(Object.assign(new Error('no port'), { name: 'NotFoundError' }))).toBe(
      'cancelled',
    );
    expect(classifyPhysicalLinkError(Object.assign(new Error('port busy'), { name: 'InvalidStateError' }))).toBe(
      'port_busy',
    );
    expect(classifyPhysicalLinkError(new Error('Cabo serial desconectado.'))).toBe('disconnected');

    expect(getUsbDriverHint('pt-BR')).toMatch(/CH340.*CP2102/);
    expect(getUsbDriverHint('en')).toMatch(/CH340.*CP2102/);
    expect(getDiagnosticHintForCause('unsupported', 'serial', 'pt-BR')).toContain('wss://');
    expect(getDiagnosticHintForCause('port_busy', 'serial', 'en')).toMatch(/Arduino IDE/i);
  });

  it('stops on step 1 when browser or HTTPS is unsupported (reusing existing checks)', async () => {
    const report = await runPhysicalLinkDiagnostic({
      kind: 'serial',
      isSecureContext: false,
      locale: 'pt-BR',
    });
    expect(report.ok).toBe(false);
    expect(report.cause).toBe('unsupported');
    expect(report.steps).toHaveLength(1);
    expect(report.steps[0].status).toBe('fail');
    expect(report.steps[0].detail).toMatch(/HTTPS/i);
    expect(report.steps[0].hint).toContain('wss://');
  });

  it('reports permission denied and busy port failures with CH340/CP2102 guidance and closes link cleanly', async () => {
    const permMock = createMockLink('serial', {
      connectError: Object.assign(new Error('Permissão Web Serial negada.'), { name: 'SecurityError' }),
    });
    const permReport = await runPhysicalLinkDiagnostic({
      kind: 'serial',
      unsupportedReason: null,
      createLink: () => permMock.link,
      locale: 'pt-BR',
    });
    expect(permReport.ok).toBe(false);
    expect(permReport.cause).toBe('permission_denied');
    expect(permReport.steps.map((s) => s.status)).toEqual(['pass', 'fail']);
    expect(permReport.steps[1].hint).toMatch(/CH340.*CP2102/);
    expect(permMock.closeSpy).toHaveBeenCalledTimes(1);

    const busyMock = createMockLink('serial', {
      connectError: Object.assign(new Error('Porta serial ocupada.'), { name: 'InvalidStateError' }),
    });
    const busyReport = await runPhysicalLinkDiagnostic({
      kind: 'serial',
      unsupportedReason: null,
      createLink: () => busyMock.link,
      locale: 'en',
    });
    expect(busyReport.ok).toBe(false);
    expect(busyReport.cause).toBe('port_busy');
    expect(busyReport.steps[1].hint).toMatch(/Arduino IDE/i);
    expect(busyReport.steps[1].hint).toMatch(/CH340.*CP2102/);
    expect(busyMock.closeSpy).toHaveBeenCalledTimes(1);
  });

  it('confirms echo/loopback pass on USB Serial and releases the port after completion', async () => {
    const snapshots: number[] = [];
    const { link, closeSpy } = createMockLink('serial', { echoMode: 'exact' });
    const report = await runPhysicalLinkDiagnostic({
      kind: 'serial',
      baudRate: 115200,
      unsupportedReason: null,
      createLink: () => link,
      timeoutMs: 250,
      locale: 'pt-BR',
      onUpdate: (steps) => snapshots.push(steps.length),
    });

    expect(report.ok).toBe(true);
    expect(report.echoMatched).toBe(true);
    expect(report.cause).toBeNull();
    expect(report.receivedPreview).toContain(DEFAULT_LOOPBACK_PROBE);
    expect(report.latencyMs).toBeGreaterThanOrEqual(1);
    expect(report.steps.map((s) => s.status)).toEqual(['pass', 'pass', 'pass', 'pass']);
    expect(snapshots.length).toBeGreaterThanOrEqual(4);
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('warns on timeout (no echo) and handles BLE NUS non-echo active streams cleanly', async () => {
    const silent = createMockLink('serial', { echoMode: 'none' });
    const silentReport = await runPhysicalLinkDiagnostic({
      kind: 'serial',
      unsupportedReason: null,
      createLink: () => silent.link,
      timeoutMs: 60,
      locale: 'pt-BR',
    });
    expect(silentReport.ok).toBe(false);
    expect(silentReport.cause).toBe('timeout');
    expect(silentReport.steps.map((s) => s.status)).toEqual(['pass', 'pass', 'warn', 'pass']);
    expect(silentReport.steps[2].hint).toMatch(/TX ↔ RX/);
    expect(silent.closeSpy).toHaveBeenCalledTimes(1);

    const ble = createMockLink('ble', { echoMode: 'different' });
    const bleReport = await runPhysicalLinkDiagnostic({
      kind: 'ble',
      unsupportedReason: null,
      createLink: () => ble.link,
      timeoutMs: 60,
      locale: 'en',
    });
    expect(bleReport.ok).toBe(false);
    expect(bleReport.receivedPreview).toBe('HELLO_BOARD');
    expect(bleReport.steps[2].status).toBe('warn');
    expect(bleReport.steps[2].detail).toContain('HELLO_BOARD');
    expect(ble.closeSpy).toHaveBeenCalledTimes(1);
  });
});
