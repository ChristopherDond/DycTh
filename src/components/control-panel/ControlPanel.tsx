import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPONENT_CATALOG, type PlacedComponent, type WireConnection } from '../../catalog/components';
import { useI18n } from '../../i18n';
import { localizeStalledMessage } from '../../i18n/content';
import type { ArenaConfig } from '../../scene/arenaConfig';
import type { RobotAssemblySpec } from '../../scene/robotAssembly';
import { computeSourceHash, isMcuCodeDirty } from '../../sim/hash';
import type { PhysicalLinkMode } from '../../sim/link/types';
import { ESP32_PRESETS } from '../../sim/mcu/esp32Presets';
import { RP2040_PRESETS } from '../../sim/mcu/rp2040Presets';
import { FIRMWARE_PRESETS } from '../../sim/presets';
import type { DiagnosticInstrumentKind, SabotageFault } from '../../sim/sabotage';
import type { SimTelemetry } from '../../sim/simBridge';
import { Button, type TabItem, Tabs } from '../../ui';
import type { MqttConnectOptions } from '../IotTelemetryPanel';
import { CodeTab } from './CodeTab';
import { InspectorTab } from './InspectorTab';
import { LabTab } from './LabTab';
import { SelectedComponentCard, SelectedWireCard } from './SelectedItemCards';
import { SerialTab } from './SerialTab';

type PanelTab = 'code' | 'lab' | 'inspector' | 'serial';

export interface ControlPanelProps {
  telemetry: SimTelemetry;
  components: PlacedComponent[];
  wires: WireConnection[];
  selectedComponentId: string | null;
  selectedWireId: string | null;
  muted: boolean;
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
  onArenaConfigChange: (next: ArenaConfig) => void;
  onRobotAssemblyChange?: (next: RobotAssemblySpec | null) => void;
  onToggleWorkbenchPhysics: (enabled: boolean) => void;
  onProbeAChange: (node: string) => void;
  onProbeBChange: (node: string) => void;
  onRequestProbeCapture: (slot: 'A' | 'B' | null) => void;
  onPublishMqtt: (topic: string, payload: string) => void;
  onConnectMqttWs: (url: string, options?: MqttConnectOptions) => void;
  onDisconnectMqttWs: () => void;
  onToggleMute: () => void;
  onToggleRun: () => void;
  onReset: () => void;
  onTimeScale: (scale: number) => void;
  onClearSerial: () => void;
  onConnectPhysicalSerial: (baudRate: number, mode: PhysicalLinkMode, targetMcuId: string | null) => void;
  onConnectPhysicalBle: (mode: PhysicalLinkMode, targetMcuId: string | null) => void;
  onDisconnectPhysicalLink: () => void;
  onPhysicalLinkModeChange: (mode: PhysicalLinkMode) => void;
  onSendSerialInput: (text: string, targetMcuId: string | null) => void;
  onSelectComponent: (id: string | null) => void;
  onSelectWire: (id: string | null) => void;
  onUpdateComponent: (id: string, patch: Partial<PlacedComponent>) => void;
  onLiveUpdateComponent?: (id: string, patch: Partial<PlacedComponent>) => void;
  onDuplicateComponent: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onUpdateWire?: (id: string, patch: Partial<WireConnection>) => void;
  onDeleteWire: (id: string) => void;
  onShowIn3D?: (targets: string[]) => void;
  onAmbientTempChange?: (tempC: number) => void;
}

export function ControlPanel({
  telemetry,
  components,
  wires,
  selectedComponentId,
  selectedWireId,
  muted,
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
  onArenaConfigChange,
  onRobotAssemblyChange,
  onToggleWorkbenchPhysics,
  onProbeAChange,
  onProbeBChange,
  onRequestProbeCapture,
  onPublishMqtt,
  onConnectMqttWs,
  onDisconnectMqttWs,
  onToggleMute,
  onToggleRun,
  onReset,
  onTimeScale,
  onClearSerial,
  onConnectPhysicalSerial,
  onConnectPhysicalBle,
  onDisconnectPhysicalLink,
  onPhysicalLinkModeChange,
  onSendSerialInput,
  onSelectComponent,
  onSelectWire,
  onUpdateComponent,
  onLiveUpdateComponent,
  onDuplicateComponent,
  onDeleteComponent,
  onUpdateWire,
  onDeleteWire,
  onShowIn3D,
  onAmbientTempChange,
}: ControlPanelProps) {
  const { locale, tr } = useI18n();
  const [activeTab, setActiveTab] = useState<PanelTab>('code');
  const liveUpdate = onLiveUpdateComponent ?? onUpdateComponent;

  const selectedComp = useMemo(
    () => components.find((c) => c.id === selectedComponentId) ?? null,
    [components, selectedComponentId],
  );
  const selectedWire = useMemo(
    () => wires.find((w) => w.id === selectedWireId) ?? null,
    [wires, selectedWireId],
  );
  const activeMcu = useMemo(
    () =>
      selectedComp && COMPONENT_CATALOG[selectedComp.type].isMcu
        ? selectedComp
        : components.find((c) => COMPONENT_CATALOG[c.type].isMcu) ?? null,
    [selectedComp, components],
  );

  const faultCount = telemetry.faults.length;
  const hasErrorFault = telemetry.faults.some((f) => f.severity === 'error');

  const [autoCompileOnRun, setAutoCompileOnRun] = useState(true);
  const [canAutoCompile, setCanAutoCompile] = useState(false);
  const [currentCodeHash, setCurrentCodeHash] = useState<string | null>(null);
  const compileNowRef = useRef<(() => Promise<boolean>) | null>(null);

  const activePresetMeta = useMemo(() => {
    const pid = activeMcu?.props?.firmwarePresetId;
    if (!pid || !activeMcu) return undefined;
    if (activeMcu.type === 'arduino_uno' || activeMcu.type === 'arduino_nano' || activeMcu.type === 'arduino_mega') {
      const p = FIRMWARE_PRESETS.find((x) => x.id === pid);
      return p ? { source: p.inoSource, binarySource: p.binarySource } : undefined;
    }
    if (activeMcu.type === 'rpi_pico' || activeMcu.type === 'rpi_pico_w') {
      const p = Object.values(RP2040_PRESETS).find((x) => x.id === pid);
      return p ? { source: p.code, binarySource: p.binarySource } : undefined;
    }
    if (activeMcu.type === 'esp32_devkit' || activeMcu.type === 'esp32_s3') {
      const p = Object.values(ESP32_PRESETS).find((x) => x.id === pid);
      return p ? { source: p.code, binarySource: p.binarySource } : undefined;
    }
    return undefined;
  }, [activeMcu]);

  useEffect(() => {
    let active = true;
    const code = activeMcu?.props?.code ?? '';
    computeSourceHash(code, activeMcu?.props?.files)
      .then((h) => {
        if (active) setCurrentCodeHash(h);
      })
      .catch(() => {
        if (active) setCurrentCodeHash(null);
      });
    return () => {
      active = false;
    };
  }, [activeMcu?.id, activeMcu?.props?.code, activeMcu?.props?.files]);

  const isCodeDirty =
    Boolean(activeMcu) &&
    activeMcu!.type !== 'rpi_sbc' &&
    isMcuCodeDirty({
      code: activeMcu!.props?.code ?? '',
      currentCodeHash,
      sourceHash: activeMcu!.props?.sourceHash,
      presetSource: activePresetMeta?.source,
    });

  const handlePlayPause = async () => {
    if (!telemetry.running && autoCompileOnRun && canAutoCompile && isCodeDirty && compileNowRef.current) {
      const ok = await compileNowRef.current();
      if (!ok) return;
    }
    onToggleRun();
  };

  const tabs: Array<TabItem<PanelTab>> = [
    { id: 'code', label: tr('Código', 'Code') },
    { id: 'lab', label: 'Lab & IoT' },
    {
      id: 'inspector',
      label: tr('Inspetor', 'Inspector'),
      badge: faultCount > 0 ? faultCount : undefined,
      badgeTone: hasErrorFault ? 'danger' : 'warning',
    },
    {
      id: 'serial',
      label: 'Serial',
      badge: telemetry.serialLogs.length > 0 ? telemetry.serialLogs.length : undefined,
      badgeTone: 'info',
    },
  ];

  return (
    <aside className="w-[344px] h-full bg-surface-base border-l border-border-subtle flex flex-col overflow-hidden shrink-0">
      {/* Fixed Header: Run Controls + Time Scale + Selected Item Card */}
      <div className="px-3.5 pt-3 pb-2.5 border-b border-border-subtle flex flex-col gap-2.5 shrink-0">
        <div className="flex gap-1.5">
          <Button
            size="md"
            variant={telemetry.running ? 'danger' : 'success'}
            onClick={handlePlayPause}
            className={`flex-1 ${isCodeDirty && !telemetry.running ? 'border-warning' : ''}`}
          >
            {telemetry.running
              ? 'Pause'
              : isCodeDirty
                ? autoCompileOnRun && canAutoCompile
                  ? tr('Play (compilar e rodar)', 'Play (compile & run)')
                  : tr('Play (código antigo)', 'Play (stale binary)')
                : 'Play'}
          </Button>
          <Button size="md" onClick={onReset} className="font-normal">
            Reset
          </Button>
          <Button
            size="md"
            onClick={onToggleMute}
            title={tr('Mutar/Ativar Buzzer', 'Mute/Unmute Buzzer')}
            className={`font-normal ${muted ? '' : 'bg-purple-950 border-purple-700'}`}
          >
            {muted ? tr('Mudo', 'Muted') : tr('Som', 'Sound')}
          </Button>
        </div>

        {isCodeDirty && (
          <div
            role="status"
            className="px-2 py-1 rounded text-[11px] bg-amber-950 border border-warning text-amber-200"
          >
            {autoCompileOnRun && canAutoCompile
              ? tr(
                  'Código editado — será compilado automaticamente ao clicar em Play.',
                  'Code edited — will auto-compile when you click Play.',
                )
              : tr('Código editado ainda não compilado.', 'Edited code has not been compiled yet.')}
          </div>
        )}

        <div className="flex items-center justify-between text-xs gap-1.5">
          <span className="text-text-muted">
            {tr('Velocidade:', 'Speed:')}
            {telemetry.running && telemetry.realTimeFactor !== null && (
              <span
                className={`ml-1.5 text-[10.5px] ${
                  telemetry.slowSimulationWarning ? 'text-amber-400' : 'text-accent'
                }`}
              >
                {telemetry.realTimeFactor.toFixed(1)}× {tr('tempo real', 'real-time')}
              </span>
            )}
          </span>
          <div className="flex gap-1.5">
            {[0.25, 1.0, 2.0].map((s) => (
              <Button
                key={s}
                size="xs"
                variant={telemetry.timeScale === s ? 'primary' : 'default'}
                onClick={() => onTimeScale(s)}
                className="px-2 py-1 text-[11px]"
              >
                {s}x
              </Button>
            ))}
          </div>
        </div>

        {telemetry.running && telemetry.slowSimulationWarning && telemetry.realTimeFactor !== null && (
          <div
            role="status"
            className="px-2 py-1.5 rounded-md bg-amber-950 border border-warning text-amber-200 text-[11px] flex items-center justify-between gap-1.5"
          >
            <span>
              {tr(
                `Simulação lenta (${telemetry.realTimeFactor.toFixed(1)}× tempo real). Reduza a velocidade${workbenchPhysics ? ' ou desligue a física da bancada.' : '.'}`,
                `Slow simulation (${telemetry.realTimeFactor.toFixed(1)}× real-time). Lower speed${workbenchPhysics ? ' or disable workbench physics.' : '.'}`,
              )}
            </span>
            {workbenchPhysics && (
              <Button size="xs" variant="warning" onClick={() => onToggleWorkbenchPhysics(false)}>
                {tr('Desligar física', 'Disable physics')}
              </Button>
            )}
          </div>
        )}

        {telemetry.stalled && telemetry.stalledMessage && (
          <div
            role="alert"
            className="p-2 rounded-md bg-red-950 border border-danger text-red-200 text-[11px] flex items-center justify-between gap-2"
          >
            <span>{localizeStalledMessage(telemetry.stalledMessage, locale)}</span>
            <Button size="xs" variant="danger" onClick={onReset} className="font-semibold">
              {tr('Reiniciar', 'Reset')}
            </Button>
          </div>
        )}

        {telemetry.error && (
          <div role="alert" className="p-2 rounded-md bg-red-950 border border-danger text-red-200 text-[11px]">
            {telemetry.error}
          </div>
        )}

        {selectedWire && (
          <SelectedWireCard
            wire={selectedWire}
            onUpdateWire={onUpdateWire}
            onDeleteWire={onDeleteWire}
          />
        )}

        {selectedComp && (
          <SelectedComponentCard
            comp={selectedComp}
            telemetry={telemetry}
            onUpdateComponent={onUpdateComponent}
            onLiveUpdate={liveUpdate}
            onDuplicateComponent={onDuplicateComponent}
            onDeleteComponent={onDeleteComponent}
          />
        )}
      </div>

      <Tabs items={tabs} value={activeTab} onChange={setActiveTab} ariaLabel={tr('Abas do painel de controle', 'Control panel tabs')} />

      {/* Scrollable Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
        <div className={activeTab === 'code' ? 'contents' : 'hidden'}>
          <CodeTab
            activeMcu={activeMcu}
            telemetry={telemetry}
            isCodeDirty={isCodeDirty}
            binarySource={activePresetMeta?.binarySource}
            autoCompileOnRun={autoCompileOnRun}
            onAutoCompileOnRunChange={setAutoCompileOnRun}
            onCompileAvailabilityChange={setCanAutoCompile}
            compileNowRef={compileNowRef}
            onUpdateComponent={onUpdateComponent}
            onLiveUpdate={liveUpdate}
          />
        </div>

        {activeTab === 'lab' && (
          <LabTab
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
            arenaConfig={arenaConfig}
            robotAssembly={robotAssembly}
            workbenchPhysics={workbenchPhysics}
            onProbeAChange={onProbeAChange}
            onProbeBChange={onProbeBChange}
            onRequestProbeCapture={onRequestProbeCapture}
            onPublishMqtt={onPublishMqtt}
            onConnectMqttWs={onConnectMqttWs}
            onDisconnectMqttWs={onDisconnectMqttWs}
            onArenaConfigChange={onArenaConfigChange}
            onRobotAssemblyChange={onRobotAssemblyChange}
            onToggleWorkbenchPhysics={onToggleWorkbenchPhysics}
          />
        )}

        {activeTab === 'inspector' && (
          <InspectorTab
            telemetry={telemetry}
            components={components}
            wires={wires}
            selectedComponentId={selectedComponentId}
            selectedWireId={selectedWireId}
            robotAssembly={robotAssembly}
            onRobotAssemblyChange={onRobotAssemblyChange}
            onSelectComponent={onSelectComponent}
            onSelectWire={onSelectWire}
            onDeleteComponent={onDeleteComponent}
            onDeleteWire={onDeleteWire}
            onShowIn3D={onShowIn3D}
            onAmbientTempChange={onAmbientTempChange}
          />
        )}

        {activeTab === 'serial' && (
          <SerialTab
            serialLogs={telemetry.serialLogs}
            activeMcu={activeMcu}
            physicalLinkStatus={telemetry.physicalLinkStatus}
            physicalLinkKind={telemetry.physicalLinkKind}
            physicalLinkError={telemetry.physicalLinkError}
            physicalLinkMode={telemetry.physicalLinkMode}
            running={telemetry.running}
            realTimeFactor={telemetry.realTimeFactor}
            onClearSerial={onClearSerial}
            onConnectSerial={(baudRate, mode) =>
              onConnectPhysicalSerial(baudRate, mode, activeMcu?.id ?? null)
            }
            onConnectBle={(mode) =>
              onConnectPhysicalBle(mode, activeMcu?.id ?? null)
            }
            onDisconnectPhysical={onDisconnectPhysicalLink}
            onPhysicalModeChange={onPhysicalLinkModeChange}
            onSendSerial={(text) => onSendSerialInput(text, activeMcu?.id ?? null)}
          />
        )}
      </div>
    </aside>
  );
}
