import { lazy, Suspense } from 'react';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { useI18n } from '../../i18n';
import type { ArenaConfig } from '../../scene/arenaConfig';
import type { RobotAssemblySpec } from '../../scene/robotAssembly';
import type { DiagnosticInstrumentKind, SabotageFault } from '../../sim/sabotage';
import type { SimTelemetry } from '../../sim/simBridge';
import { ArenaEditorPanel } from '../ArenaEditorPanel';
import type { MqttConnectOptions } from '../IotTelemetryPanel';

const LabInstrumentsPanel = lazy(() =>
  import('../LabInstrumentsPanel').then((m) => ({ default: m.LabInstrumentsPanel })),
);
const IotTelemetryPanel = lazy(() =>
  import('../IotTelemetryPanel').then((m) => ({ default: m.IotTelemetryPanel })),
);

interface LabTabProps {
  components: PlacedComponent[];
  wires: WireConnection[];
  telemetry: SimTelemetry;
  probeCaptureSlot: 'A' | 'B' | null;
  probeA: string;
  probeB: string;
  sabotageFaults?: SabotageFault[];
  speakerPinKey?: string;
  onSpeakerPinChange?: (pinKey: string) => void;
  onInstrumentUsed?: (kind: DiagnosticInstrumentKind) => void;
  arenaConfig: ArenaConfig;
  robotAssembly?: RobotAssemblySpec | null;
  workbenchPhysics: boolean;
  onProbeAChange: (node: string) => void;
  onProbeBChange: (node: string) => void;
  onRequestProbeCapture: (slot: 'A' | 'B' | null) => void;
  onPublishMqtt: (topic: string, payload: string) => void;
  onConnectMqttWs: (url: string, options?: MqttConnectOptions) => void;
  onDisconnectMqttWs: () => void;
  onArenaConfigChange: (next: ArenaConfig) => void;
  onRobotAssemblyChange?: (next: RobotAssemblySpec | null) => void;
  onToggleWorkbenchPhysics: (enabled: boolean) => void;
}

export function LabTab({
  components,
  wires,
  telemetry,
  probeCaptureSlot,
  probeA,
  probeB,
  sabotageFaults,
  speakerPinKey,
  onSpeakerPinChange,
  onInstrumentUsed,
  arenaConfig,
  robotAssembly = null,
  workbenchPhysics,
  onProbeAChange,
  onProbeBChange,
  onRequestProbeCapture,
  onPublishMqtt,
  onConnectMqttWs,
  onDisconnectMqttWs,
  onArenaConfigChange,
  onRobotAssemblyChange,
  onToggleWorkbenchPhysics,
}: LabTabProps) {
  const { tr } = useI18n();
  const hasIotBoard = components.some(
    (c) =>
      c.type === 'esp32_devkit' ||
      c.type === 'esp32_s3' ||
      c.type === 'rpi_pico_w' ||
      c.type === 'rpi_sbc',
  );

  return (
    <Suspense fallback={<div className="text-xs text-text-muted">{tr('Carregando instrumentos...', 'Loading instruments...')}</div>}>
      <LabInstrumentsPanel
        components={components}
        wires={wires}
        telemetry={telemetry}
        probeCaptureSlot={probeCaptureSlot}
        probeA={probeA}
        probeB={probeB}
        sabotageFaults={sabotageFaults}
        speakerPinKey={speakerPinKey}
        onSpeakerPinChange={onSpeakerPinChange}
        onInstrumentUsed={onInstrumentUsed}
        onProbeAChange={onProbeAChange}
        onProbeBChange={onProbeBChange}
        onRequestProbeCapture={onRequestProbeCapture}
      />
      {hasIotBoard ? (
        <IotTelemetryPanel
          iotLogs={telemetry.iotLogs}
          wsUrl={telemetry.mqttWsUrl}
          wsConnected={telemetry.mqttWsConnected}
          wsStatus={telemetry.mqttWsStatus}
          wsError={telemetry.mqttWsError}
          mqttPrefix={telemetry.mqttPrefix}
          onConnectWs={onConnectMqttWs}
          onDisconnectWs={onDisconnectMqttWs}
          onPublishMqtt={onPublishMqtt}
        />
      ) : (
        <div className="p-2.5 rounded-lg bg-surface-panel border border-border-subtle text-text-muted text-[11.5px]">
          {tr(
            'Adicione um ESP32, ESP32-S3, Pico W ou Raspberry Pi SBC na bancada para habilitar o broker MQTT / HTTP virtual.',
            'Add an ESP32, ESP32-S3, Pico W, or Raspberry Pi SBC to the workbench to enable the virtual MQTT / HTTP broker.',
          )}
        </div>
      )}
      <ArenaEditorPanel
        arenaConfig={arenaConfig}
        robotAssembly={robotAssembly}
        components={components}
        workbenchPhysics={workbenchPhysics}
        onChange={onArenaConfigChange}
        onRobotAssemblyChange={onRobotAssemblyChange}
        onToggleWorkbenchPhysics={onToggleWorkbenchPhysics}
      />
    </Suspense>
  );
}
