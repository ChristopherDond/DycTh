import { useState } from 'react';
import { useI18n } from '../i18n';
import {
  DEFAULT_WORKBENCH_REALISM,
  resolveWorkbenchRealism,
  type WorkbenchRealismConfig,
} from '../sim/workbenchRealism';
import { Badge, Button, Panel } from '../ui';

export interface WorkbenchEnvironmentValues {
  ambientTempC: number;
  lux: number;
  gasPpm: number;
  soilMoisturePct: number;
  showHandProxy: boolean;
}

interface EnvironmentBarProps {
  values: WorkbenchEnvironmentValues;
  workbenchRealism?: WorkbenchRealismConfig;
  onChangeEnvironment: (patch: Partial<WorkbenchEnvironmentValues>) => void;
  onChangeRealism: (next: WorkbenchRealismConfig) => void;
}

export function EnvironmentBar({
  values,
  workbenchRealism,
  onChangeEnvironment,
  onChangeRealism,
}: EnvironmentBarProps) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const realism = resolveWorkbenchRealism(workbenchRealism);

  const patchRealism = (patch: Partial<WorkbenchRealismConfig>) => {
    onChangeRealism({
      ...DEFAULT_WORKBENCH_REALISM,
      ...workbenchRealism,
      ...patch,
    });
  };

  return (
    <div className="absolute top-2.5 left-2.5 z-20 flex flex-col items-start gap-1.5">
      <div className="flex items-center gap-1.5">
        <Button
          size="xs"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={tr('Abrir painel de ambiente em tempo real', 'Open real-time environment panel')}
          className="bg-surface-deep/90 backdrop-blur border-border-strong shadow-md text-[11px] font-medium"
        >
          🌡️ {values.ambientTempC.toFixed(0)}°C · {tr('Ambiente', 'Environment')} {open ? '▴' : '▾'}
        </Button>
        {realism.enabled && (
          <Badge tone="warning" className="shadow-md">
            ⚡ {tr('Modo Caos', 'Chaos Mode')}
          </Badge>
        )}
      </div>

      {open && (
        <Panel className="w-[276px] p-2.5 bg-surface-deep/95 backdrop-blur border border-border-strong shadow-xl flex flex-col gap-2 text-[11px]">
          <div className="flex items-center justify-between">
            <strong className="text-accent text-[11.5px]">
              {tr('Ambiente em Tempo Real', 'Real-Time Environment')}
            </strong>
            <Button
              size="xs"
              onClick={() =>
                onChangeEnvironment({
                  ambientTempC: 25,
                  lux: 500,
                  gasPpm: 80,
                  soilMoisturePct: 45,
                })
              }
              className="text-[10px]"
            >
              {tr('Padrão', 'Reset')}
            </Button>
          </div>

          <label className="flex flex-col gap-0.5 text-text-secondary">
            <span className="flex justify-between">
              <span>{tr('Temperatura ambiente', 'Ambient temperature')}</span>
              <strong className="text-text-primary">{values.ambientTempC.toFixed(0)} °C</strong>
            </span>
            <input
              type="range"
              min={-10}
              max={60}
              step={1}
              value={values.ambientTempC}
              onChange={(e) => onChangeEnvironment({ ambientTempC: Number(e.target.value) })}
              aria-label={tr('Temperatura ambiente em graus Celsius', 'Ambient temperature in Celsius')}
            />
          </label>

          <label className="flex flex-col gap-0.5 text-text-secondary">
            <span className="flex justify-between">
              <span>{tr('Luminosidade (LDR)', 'Luminosity (LDR)')}</span>
              <strong className="text-text-primary">{Math.round(values.lux)} lux</strong>
            </span>
            <input
              type="range"
              min={0}
              max={1000}
              step={10}
              value={values.lux}
              onChange={(e) => onChangeEnvironment({ lux: Number(e.target.value) })}
              aria-label={tr('Luminosidade ambiente em lux', 'Ambient luminosity in lux')}
            />
          </label>

          <label className="flex flex-col gap-0.5 text-text-secondary">
            <span className="flex justify-between">
              <span>{tr('Gás / Fumaça (MQ-2)', 'Gas / Smoke (MQ-2)')}</span>
              <strong className="text-text-primary">{Math.round(values.gasPpm)} ppm</strong>
            </span>
            <input
              type="range"
              min={0}
              max={1000}
              step={10}
              value={values.gasPpm}
              onChange={(e) => onChangeEnvironment({ gasPpm: Number(e.target.value) })}
              aria-label={tr('Nível de gás em ppm', 'Gas level in ppm')}
            />
          </label>

          <label className="flex flex-col gap-0.5 text-text-secondary">
            <span className="flex justify-between">
              <span>{tr('Umidade do solo', 'Soil moisture')}</span>
              <strong className="text-text-primary">{Math.round(values.soilMoisturePct)}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={values.soilMoisturePct}
              onChange={(e) => onChangeEnvironment({ soilMoisturePct: Number(e.target.value) })}
              aria-label={tr('Umidade do solo em porcentagem', 'Soil moisture percentage')}
            />
          </label>

          <label className="flex items-center justify-between px-2 py-1 rounded bg-surface-base border border-border-subtle cursor-pointer">
            <span className="text-text-secondary">
              ✋ {tr('Mão / Obstáculo 3D (HC-SR04 / PIR)', '3D Hand / Obstacle (HC-SR04 / PIR)')}
            </span>
            <input
              type="checkbox"
              checked={values.showHandProxy}
              onChange={(e) => onChangeEnvironment({ showHandProxy: e.target.checked })}
            />
          </label>

          {/* Chaos / Fault Mode (C1) */}
          <div className="pt-1.5 border-t border-border-subtle flex flex-col gap-1.5">
            <label className="flex items-center justify-between cursor-pointer font-medium text-amber-300">
              <span>⚡ {tr('Modo Caos / Imperfeições (Opt-in)', 'Chaos / Fault Mode (Opt-in)')}</span>
              <input
                type="checkbox"
                checked={realism.enabled}
                onChange={(e) => patchRealism({ enabled: e.target.checked })}
              />
            </label>
            {realism.enabled && (
              <div className="flex flex-col gap-1.5 pl-1 text-[10.5px] text-text-secondary">
                <label className="flex flex-col gap-0.5">
                  <span className="flex justify-between">
                    <span>{tr('Bounce em botões/chaves', 'Button/switch bounce')}</span>
                    <strong className="text-text-primary">{realism.buttonBounceMs} ms</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={2}
                    value={realism.buttonBounceMs}
                    onChange={(e) => patchRealism({ buttonBounceMs: Number(e.target.value) })}
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="flex justify-between">
                    <span>{tr('Ruído ADC (Gaussiano)', 'ADC Noise (Gaussian)')}</span>
                    <strong className="text-text-primary">{realism.adcNoiseMv} mV</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={150}
                    step={5}
                    value={realism.adcNoiseMv}
                    onChange={(e) => patchRealism({ adcNoiseMv: Number(e.target.value) })}
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="flex justify-between">
                    <span>{tr('Offset ADC', 'ADC Offset')}</span>
                    <strong className="text-text-primary">
                      {realism.adcOffsetMv >= 0 ? `+${realism.adcOffsetMv}` : realism.adcOffsetMv} mV
                    </strong>
                  </span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={realism.adcOffsetMv}
                    onChange={(e) => patchRealism({ adcOffsetMv: Number(e.target.value) })}
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="flex justify-between">
                    <span>{tr('Deriva Giroscópio MPU6050', 'MPU6050 Gyro Drift')}</span>
                    <strong className="text-text-primary">{realism.gyroDriftDegPerSec.toFixed(2)} °/s²</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={realism.gyroDriftDegPerSec}
                    onChange={(e) => patchRealism({ gyroDriftDegPerSec: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
