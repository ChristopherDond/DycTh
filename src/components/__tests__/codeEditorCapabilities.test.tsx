import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as compileClient from '../../sim/compileClient';
import { CodeEditorPanel, deriveEditorCompileState } from '../CodeEditorPanel';

describe('CodeEditorPanel capabilities state & UI degradation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('derives explicit loading, unreachable, and per-board ready/unavailable states', () => {
    const loading = deriveEditorCompileState('arduino_uno', 'loading', null, null);
    expect(loading.compileUnavailable).toBe(true);
    expect(loading.unavailableMessage).toMatch(/Verificando/i);

    const unreachable = deriveEditorCompileState(
      'arduino_uno',
      'unreachable',
      null,
      'Serviço de compilação respondeu com HTTP 404.',
    );
    expect(unreachable.compileUnavailable).toBe(true);
    expect(unreachable.unavailableMessage).toBe('Compilador não configurado ou indisponível neste ambiente');
    expect(unreachable.unavailableReason).toBe('Serviço de compilação respondeu com HTTP 404.');

    const caps: compileClient.CompileCapabilities = {
      arduinoCliVersion: '1.1.0',
      boards: {
        arduino_uno: { available: true, fqbn: 'arduino:avr:uno', supportsExtraFiles: true },
        esp32_devkit: {
          available: false,
          fqbn: null,
          supportsExtraFiles: false,
          reason: 'ESP32 sem compilação no servidor; carregue .wasm.',
        },
      },
    };

    const unoReady = deriveEditorCompileState('arduino_uno', 'ready', caps, null);
    expect(unoReady.compileUnavailable).toBe(false);
    expect(unoReady.boardUnavailable).toBe(false);

    const espBlocked = deriveEditorCompileState('esp32_devkit', 'ready', caps, null);
    expect(espBlocked.compileUnavailable).toBe(true);
    expect(espBlocked.boardUnavailable).toBe(true);
    expect(espBlocked.unavailableMessage).toBe('ESP32 sem compilação no servidor; carregue .wasm.');

    const rpiOffline = deriveEditorCompileState('rpi_sbc', 'unreachable', null, 'HTTP 404');
    expect(rpiOffline.compileUnavailable).toBe(false);
    expect(rpiOffline.unavailableMessage).toBeNull();
  });

  it('renders unreachable banner with reason, retry button, and disabled compile/auto-compile controls', () => {
    vi.spyOn(compileClient, 'getInitialCapabilitiesSnapshot').mockReturnValue({
      status: 'unreachable',
      capabilities: null,
      reason: 'Serviço de compilação respondeu com HTTP 404.',
    });

    const html = renderToStaticMarkup(
      <CodeEditorPanel
        board="arduino_uno"
        code="void setup() {} void loop() {}"
        autoCompileOnRun={true}
        onAutoCompileOnRunChange={() => {}}
        onChange={() => {}}
        onCompiledBinary={() => {}}
      />,
    );

    expect(html).toContain('Compilador não configurado ou indisponível neste ambiente');
    expect(html).toContain('Serviço de compilação respondeu com HTTP 404.');
    expect(html).toContain('Tentar novamente');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Compilar &amp; Carregar<\/button>/);
    expect(html).toMatch(/<input type="checkbox"[^>]*disabled=""/);
  });

  it('renders board-specific reason for ESP32 when ready but board is unavailable', () => {
    vi.spyOn(compileClient, 'getInitialCapabilitiesSnapshot').mockReturnValue({
      status: 'ready',
      capabilities: {
        arduinoCliVersion: '1.1.0',
        boards: {
          arduino_uno: { available: true, fqbn: 'arduino:avr:uno', supportsExtraFiles: true },
          esp32_devkit: {
            available: false,
            fqbn: null,
            supportsExtraFiles: false,
            reason: 'ESP32 requer .wasm externo ou preset.',
          },
        },
      },
      reason: null,
    });

    const espHtml = renderToStaticMarkup(
      <CodeEditorPanel
        board="esp32_devkit"
        code="void setup() {}"
        autoCompileOnRun={false}
        onAutoCompileOnRunChange={() => {}}
        onChange={() => {}}
        onCompiledBinary={() => {}}
      />,
    );
    expect(espHtml).toContain('ESP32 requer .wasm externo ou preset.');
    expect(espHtml).not.toContain('Tentar novamente');
    expect(espHtml).toMatch(/<button[^>]*disabled=""[^>]*>Compilar &amp; Carregar<\/button>/);

    const unoHtml = renderToStaticMarkup(
      <CodeEditorPanel
        board="arduino_uno"
        code="void setup() {}"
        autoCompileOnRun={false}
        onAutoCompileOnRunChange={() => {}}
        onChange={() => {}}
        onCompiledBinary={() => {}}
      />,
    );
    expect(unoHtml).not.toContain('ESP32 requer .wasm externo ou preset.');
    expect(unoHtml).toMatch(/<button[^>]*>Compilar &amp; Carregar<\/button>/);
    expect(unoHtml).not.toMatch(/<button[^>]*disabled=""[^>]*>Compilar &amp; Carregar<\/button>/);
  });
});
