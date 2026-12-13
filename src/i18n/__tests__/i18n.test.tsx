import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPONENT_CATALOG, type ComponentType } from '../../catalog/components';
import { CodeEditorPanel } from '../../components/CodeEditorPanel';
import { IotTelemetryPanel } from '../../components/IotTelemetryPanel';
import { SerialTab } from '../../components/control-panel/SerialTab';
import { ADVANCED_PROJECTS, BLANK_PROJECT, STARTER_PROJECTS } from '../../projects/projectStore';
import { CODE_LIBRARY } from '../../sim/codeLibrary';
import * as compileClient from '../../sim/compileClient';
import * as webBluetooth from '../../sim/link/webBluetoothLink';
import * as webSerial from '../../sim/link/webSerialLink';
import { TUTORIALS } from '../../tutorials/tutorials';
import { detectBrowserLocale, getLocale, resetLocaleForTests, setLocale, tr } from '../index';
import {
  getComponentDescription,
  getComponentName,
  getLocalizedProjectMeta,
  localizeCodeExample,
  localizeFault,
  localizeStalledMessage,
  localizeTutorial,
} from '../content';

describe('i18n locale detection & translations', () => {
  afterEach(() => {
    resetLocaleForTests('pt-BR');
    vi.restoreAllMocks();
  });

  it('detects Portuguese for pt* locales and English for all other locales', () => {
    expect(detectBrowserLocale('en-US')).toBe('en');
    expect(detectBrowserLocale('en-GB')).toBe('en');
    expect(detectBrowserLocale('en')).toBe('en');
    expect(detectBrowserLocale('fr-FR')).toBe('en');
    expect(detectBrowserLocale('es-ES')).toBe('en');
    expect(detectBrowserLocale('ja-JP')).toBe('en');
    expect(detectBrowserLocale(['en-US', 'pt-BR'])).toBe('en');
    expect(detectBrowserLocale([])).toBe('en');

    expect(detectBrowserLocale('pt-BR')).toBe('pt-BR');
    expect(detectBrowserLocale('pt-PT')).toBe('pt-BR');
    expect(detectBrowserLocale('pt')).toBe('pt-BR');
    expect(detectBrowserLocale(['pt-BR', 'en-US'])).toBe('pt-BR');
  });

  it('translates all 35 catalog components, built-in projects, tutorials, and code examples', () => {
    const allTypes = Object.keys(COMPONENT_CATALOG) as ComponentType[];
    expect(allTypes.length).toBe(35);
    for (const type of allTypes) {
      const enName = getComponentName(type, 'en');
      const enDesc = getComponentDescription(type, 'en');
      expect(enName.length).toBeGreaterThan(0);
      expect(enDesc.length).toBeGreaterThan(0);
      expect(enDesc).not.toBe(COMPONENT_CATALOG[type].description);
    }

    for (const proj of [BLANK_PROJECT, ...STARTER_PROJECTS, ...ADVANCED_PROJECTS]) {
      const en = getLocalizedProjectMeta(proj, 'en');
      expect(en.name).not.toBe(proj.name);
      expect(en.description).not.toBe(proj.description);
    }

    for (const tut of TUTORIALS) {
      const en = localizeTutorial(tut, 'en');
      expect(en.title).not.toBe(tut.title);
      expect(en.description).not.toBe(tut.description);
      for (let i = 0; i < tut.steps.length; i++) {
        expect(en.steps[i].title).not.toBe(tut.steps[i].title);
        expect(en.steps[i].instruction).not.toBe(tut.steps[i].instruction);
        expect(en.steps[i].hint).not.toBe(tut.steps[i].hint);
      }
    }

    for (const ex of CODE_LIBRARY) {
      const en = localizeCodeExample(ex, 'en');
      expect(en.description).not.toBe(ex.description);
    }
  });

  it('translates circuit faults and stalled watchdog messages into English', () => {
    const shortCircuit = localizeFault(
      {
        id: 'short-1',
        severity: 'error',
        kind: 'short_circuit',
        message: 'Curto-circuito detectado! Alimentação/saída HIGH conectada diretamente ao GND/LOW.',
        explanation: 'x',
        suggestedAction: 'y',
      },
      'en',
    );
    expect(shortCircuit.message).toContain('Short circuit detected');

    const ledBurn = localizeFault(
      {
        id: 'led-1',
        severity: 'error',
        kind: 'led_overcurrent',
        message: 'LED1 queimou por sobrecorrente (120mA > 35mA)! Adicione um resistor (ex: 220Ω).',
      },
      'en',
    );
    expect(ledBurn.message).toContain('burned out from overcurrent');

    const overheat = localizeFault(
      {
        id: 'oh-1',
        severity: 'error',
        kind: 'overheating',
        message: 'Superaquecimento em R1 (142.3°C > máx 125°C)!',
        explanation: 'R1 está dissipando 0.53 W com R_th = 220 °C/W, atingindo 142.3 °C (limite 125 °C).',
        suggestedAction: 'Aumente a resistência (Ω), reduza a tensão ou ative Dissipador/Ventilador nas propriedades da peça.',
      },
      'en',
    );
    expect(overheat.message).toBe('Overheating on R1 (142.3°C > max 125°C)!');
    expect(overheat.explanation).toContain('is dissipating 0.53 W');
    expect(overheat.suggestedAction).toContain('Heatsink/Fan');

    expect(localizeStalledMessage('A simulação travou em Arduino Uno. Reiniciar?', 'en')).toBe(
      'Simulation stalled on Arduino Uno. Reset?',
    );
  });

  it('renders core UI panels in English when locale is set to en', () => {
    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(tr('Olá', 'Hello')).toBe('Hello');

    vi.spyOn(compileClient, 'getInitialCapabilitiesSnapshot').mockReturnValue({
      status: 'unreachable',
      capabilities: null,
      reason: 'VITE_COMPILE_API_URL is not configured for the production build.',
    });

    const editorHtml = renderToStaticMarkup(
      <CodeEditorPanel
        board="arduino_uno"
        code="void setup() {}"
        autoCompileOnRun={true}
        onAutoCompileOnRunChange={() => {}}
        onChange={() => {}}
        onCompiledBinary={() => {}}
      />,
    );
    expect(editorHtml).toContain('Compiler not configured or unavailable in this environment');
    expect(editorHtml).toContain('Compile &amp; Upload');
    expect(editorHtml).toContain('Retry');

    const iotHtml = renderToStaticMarkup(
      <IotTelemetryPanel
        iotLogs={[]}
        wsUrl="wss://broker.hivemq.com:8884/mqtt"
        wsConnected={false}
        wsStatus="disconnected"
        onConnectWs={() => {}}
        onPublishMqtt={() => {}}
      />,
    );
    expect(iotHtml).toContain('MQTT broker WebSocket URL');
    expect(iotHtml).toContain('Waiting for MQTT/HTTP packets...');

    vi.spyOn(webSerial, 'isWebSerialSupported').mockReturnValue(false);
    vi.spyOn(webBluetooth, 'isWebBluetoothSupported').mockReturnValue(false);
    const serialHtml = renderToStaticMarkup(
      <SerialTab
        serialLogs={[]}
        activeMcu={null}
        physicalLinkStatus="disconnected"
        physicalLinkKind={null}
        physicalLinkError={null}
        physicalLinkMode="mirror"
        running={false}
        realTimeFactor={null}
        onClearSerial={() => {}}
        onConnectSerial={() => {}}
        onConnectBle={() => {}}
        onDisconnectPhysical={() => {}}
        onPhysicalModeChange={() => {}}
        onSendSerial={() => {}}
      />,
    );
    expect(serialHtml).toContain('Connect physical board');
    expect(serialHtml).toContain('Send to serial');
  });
});
