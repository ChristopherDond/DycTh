import { useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import {
  PLOTTER_COLORS,
  computePlotterBounds,
  extractPlotterSeries,
  serializePlotterCsv,
} from '../../sim/serialPlotter';
import { Badge, Button, cn } from '../../ui';

export interface SerialPlotterViewProps {
  serialLogs: string[];
  onClear: () => void;
}

const VIEW_W = 320;
const VIEW_H = 160;
const PAD_LEFT = 44;
const PAD_RIGHT = 8;
const PAD_TOP = 10;
const PAD_BOTTOM = 10;
const PLOT_W = VIEW_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = VIEW_H - PAD_TOP - PAD_BOTTOM;

function formatPlotNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs >= 1e5 || abs < 1e-3) return n.toExponential(2);
  if (abs < 1) return Number(n.toFixed(3)).toString();
  return Number(n.toFixed(2)).toString();
}

export function SerialPlotterView({ serialLogs, onClear }: SerialPlotterViewProps) {
  const { tr } = useI18n();
  const [frozenLogs, setFrozenLogs] = useState<string[] | null>(null);
  const [hiddenChannels, setHiddenChannels] = useState<ReadonlySet<string>>(() => new Set());

  const isFrozen = frozenLogs !== null;
  const activeLogs = frozenLogs ?? serialLogs;

  const series = useMemo(() => extractPlotterSeries(activeLogs), [activeLogs]);

  const visibleChannels = useMemo(() => {
    const visible = new Set<string>();
    for (const ch of series.channels) {
      if (!hiddenChannels.has(ch)) visible.add(ch);
    }
    return visible;
  }, [series.channels, hiddenChannels]);

  const { minY, maxY } = useMemo(
    () => computePlotterBounds(series.samples, visibleChannels),
    [series.samples, visibleChannels],
  );
  const midY = (minY + maxY) / 2;

  const latestValues = useMemo(() => {
    const latest: Record<string, number | undefined> = {};
    for (let i = series.samples.length - 1; i >= 0; i -= 1) {
      const vals = series.samples[i].values;
      for (const ch of series.channels) {
        if (latest[ch] === undefined && vals[ch] !== undefined) {
          latest[ch] = vals[ch];
        }
      }
    }
    return latest;
  }, [series.channels, series.samples]);

  const traces = useMemo(() => {
    const n = series.samples.length;
    if (n === 0) return [];
    const spanY = maxY - minY;
    const safeSpanY = spanY > 0 && Number.isFinite(spanY) ? spanY : 1;

    return series.channels
      .map((channel, chIdx) => {
        if (!visibleChannels.has(channel)) return null;
        const color = PLOTTER_COLORS[chIdx % PLOTTER_COLORS.length];
        const coords: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < n; i += 1) {
          const val = series.samples[i].values[channel];
          if (val === undefined || !Number.isFinite(val)) continue;
          const x = n === 1 ? PAD_LEFT + PLOT_W / 2 : PAD_LEFT + (i / (n - 1)) * PLOT_W;
          const y = PAD_TOP + ((maxY - val) / safeSpanY) * PLOT_H;
          if (Number.isFinite(x) && Number.isFinite(y)) {
            coords.push({ x, y });
          }
        }
        return {
          channel,
          color,
          coords,
          points: coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
        };
      })
      .filter((t): t is NonNullable<typeof t> => t !== null && t.coords.length > 0);
  }, [series.channels, series.samples, visibleChannels, minY, maxY]);

  const handleToggleFreeze = () => {
    setFrozenLogs((prev) => (prev === null ? [...serialLogs] : null));
  };

  const handleToggleChannel = (channel: string) => {
    setHiddenChannels((prev) => {
      const next = new Set(prev);
      if (next.has(channel)) next.delete(channel);
      else next.add(channel);
      return next;
    });
  };

  const handleExportCsv = () => {
    if (series.samples.length === 0 || visibleChannels.size === 0) return;
    const csv = serializePlotterCsv(series.channels, series.samples, visibleChannels);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'serial-plotter.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClear = () => {
    setFrozenLogs(null);
    setHiddenChannels(new Set());
    onClear();
  };

  return (
    <div className="flex flex-col flex-1 min-h-[200px] gap-2">
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Badge tone={isFrozen ? 'warning' : 'info'}>
            {isFrozen
              ? tr('Pausado', 'Frozen')
              : tr(`${series.samples.length} amostras`, `${series.samples.length} samples`)}
          </Badge>
        </div>

        <div className="flex items-center gap-1">
          <Button
            size="xs"
            variant={isFrozen ? 'warning' : 'default'}
            aria-pressed={isFrozen}
            onClick={handleToggleFreeze}
          >
            {isFrozen ? tr('Retomar', 'Resume') : tr('Pausar', 'Freeze')}
          </Button>
          <Button
            size="xs"
            disabled={series.samples.length === 0 || visibleChannels.size === 0}
            aria-label={tr('Exportar dados do plotter em CSV', 'Export plotter data as CSV')}
            onClick={handleExportCsv}
          >
            {tr('Exportar CSV', 'Export CSV')}
          </Button>
          <Button size="xs" variant="ghost" onClick={handleClear}>
            {tr('Limpar', 'Clear')}
          </Button>
        </div>
      </div>

      {series.samples.length === 0 ? (
        <div className="flex-1 min-h-[150px] p-3 rounded-md bg-surface-deep border border-border-subtle flex flex-col items-center justify-center text-center gap-1.5">
          <p className="m-0 text-xs text-text-secondary">
            {tr('Nenhum dado numérico recebido na serial ainda.', 'No numeric serial data received yet.')}
          </p>
          <p className="m-0 text-[10.5px] text-text-muted leading-snug">
            {tr('Exemplo no Arduino:', 'Arduino example:')}{' '}
            <code className="px-1 py-0.5 rounded bg-surface-panel text-accent font-mono text-[10.5px]">
              Serial.println(&quot;temp:24.5,hum:60&quot;)
            </code>
          </p>
        </div>
      ) : (
        <>
          <div className="rounded-md bg-surface-deep border border-border-subtle p-1.5">
            <svg
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              role="img"
              aria-label={tr('Gráfico serial em tempo real', 'Real-time serial plotter chart')}
              className="w-full h-[160px] block select-none"
            >
              {[0, 0.5, 1].map((frac) => {
                const y = PAD_TOP + frac * PLOT_H;
                const labelVal = frac === 0 ? maxY : frac === 0.5 ? midY : minY;
                return (
                  <g key={frac}>
                    <line
                      x1={PAD_LEFT}
                      y1={y}
                      x2={VIEW_W - PAD_RIGHT}
                      y2={y}
                      stroke="#334155"
                      strokeWidth={0.75}
                      strokeDasharray={frac === 0.5 ? '3 3' : undefined}
                    />
                    <text
                      x={PAD_LEFT - 4}
                      y={y + 3}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize="8.5"
                      fontFamily="monospace"
                    >
                      {formatPlotNumber(labelVal)}
                    </text>
                  </g>
                );
              })}

              {traces.map((trace) =>
                trace.coords.length === 1 ? (
                  <circle
                    key={trace.channel}
                    cx={trace.coords[0].x}
                    cy={trace.coords[0].y}
                    r={2.5}
                    fill={trace.color}
                  />
                ) : (
                  <polyline
                    key={trace.channel}
                    fill="none"
                    stroke={trace.color}
                    strokeWidth={1.75}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={trace.points}
                  />
                ),
              )}
            </svg>
          </div>

          <div
            role="group"
            aria-label={tr('Canais do plotter', 'Plotter channels')}
            className="flex flex-wrap gap-1"
          >
            {series.channels.map((ch, idx) => {
              const color = PLOTTER_COLORS[idx % PLOTTER_COLORS.length];
              const isVisible = visibleChannels.has(ch);
              const latest = latestValues[ch];
              return (
                <button
                  key={ch}
                  type="button"
                  aria-pressed={isVisible}
                  onClick={() => handleToggleChannel(ch)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded border text-[10.5px] font-mono cursor-pointer transition-opacity focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
                    isVisible
                      ? 'bg-surface-elevated border-border-strong text-text-primary'
                      : 'bg-surface-deep border-border-subtle text-text-muted opacity-50 line-through',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span>{ch}</span>
                  {latest !== undefined && (
                    <span className="text-text-secondary">{formatPlotNumber(latest)}</span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
