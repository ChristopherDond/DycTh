export interface PlotterSample {
  index: number;
  values: Record<string, number>;
}

export interface PlotterSeriesData {
  channels: string[];
  samples: PlotterSample[];
  minY: number;
  maxY: number;
}

export const PLOTTER_COLORS: readonly string[] = [
  '#38bdf8',
  '#22c55e',
  '#f59e0b',
  '#f472b6',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#facc15',
] as const;

const FINITE_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const KV_PAIR_RE = /([^:]+):\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?=\s|$)/g;

function parseFiniteNumber(raw: string): number | null {
  const s = raw.trim();
  if (!FINITE_NUMBER_RE.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseKeyValueChunk(chunk: string, out: Record<string, number>): boolean {
  const trimmed = chunk.trim();
  if (!trimmed) return true;

  const firstColon = trimmed.indexOf(':');
  if (firstColon === -1) return false;

  if (trimmed.indexOf(':', firstColon + 1) === -1) {
    const key = trimmed.slice(0, firstColon).trim();
    const num = parseFiniteNumber(trimmed.slice(firstColon + 1));
    if (!key || num === null) return false;
    out[key] = num;
    return true;
  }

  KV_PAIR_RE.lastIndex = 0;
  let lastEnd = 0;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = KV_PAIR_RE.exec(trimmed)) !== null) {
    if (trimmed.slice(lastEnd, match.index).trim() !== '') return false;
    const key = match[1].trim();
    const num = parseFiniteNumber(match[2]);
    if (!key || num === null) return false;
    out[key] = num;
    lastEnd = KV_PAIR_RE.lastIndex;
    count += 1;
  }
  return count > 0 && trimmed.slice(lastEnd).trim() === '';
}

export function parsePlotterLine(line: string): Record<string, number> | null {
  const cleaned = line.replace(/\r/g, '').trim();
  if (!cleaned) return null;

  if (cleaned.includes(':')) {
    const chunks = /[,\t]/.test(cleaned) ? cleaned.split(/[,\t]+/) : [cleaned];
    const out: Record<string, number> = {};
    for (const chunk of chunks) {
      if (!parseKeyValueChunk(chunk, out)) return null;
    }
    return Object.keys(out).length > 0 ? out : null;
  }

  const tokens = cleaned.replace(/,\s*$/, '').split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0) return null;

  const out: Record<string, number> = {};
  for (let i = 0; i < tokens.length; i += 1) {
    const num = parseFiniteNumber(tokens[i]);
    if (num === null) return null;
    out[`Ch${i + 1}`] = num;
  }
  return out;
}

export function computePlotterBounds(
  samples: PlotterSample[],
  visibleChannels?: ReadonlySet<string>,
): { minY: number; maxY: number } {
  let minY = Infinity;
  let maxY = -Infinity;

  for (const sample of samples) {
    for (const [ch, val] of Object.entries(sample.values)) {
      if (visibleChannels && !visibleChannels.has(ch)) continue;
      if (!Number.isFinite(val)) continue;
      if (val < minY) minY = val;
      if (val > maxY) maxY = val;
    }
  }

  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
    return { minY: 0, maxY: 1 };
  }

  if (minY === maxY) {
    const pad = minY === 0 ? 1 : Math.max(Math.abs(minY) * 0.1, 1e-6);
    return { minY: minY - pad, maxY: maxY + pad };
  }

  return { minY, maxY };
}

export function extractPlotterSeries(lines: string[], maxSamples = 200): PlotterSeriesData {
  const limit = Math.max(0, Math.floor(maxSamples));
  if (limit === 0 || lines.length === 0) {
    return { channels: [], samples: [], minY: 0, maxY: 1 };
  }

  const allSamples: PlotterSample[] = [];
  for (const line of lines) {
    const parsed = parsePlotterLine(line);
    if (parsed) {
      allSamples.push({ index: allSamples.length, values: parsed });
    }
  }

  const samples = allSamples.length > limit ? allSamples.slice(-limit) : allSamples;
  const channelSet = new Set<string>();
  for (const sample of samples) {
    for (const ch of Object.keys(sample.values)) {
      channelSet.add(ch);
    }
  }

  const { minY, maxY } = computePlotterBounds(samples);
  return {
    channels: Array.from(channelSet),
    samples,
    minY,
    maxY,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializePlotterCsv(
  channels: string[],
  samples: PlotterSample[],
  visibleChannels?: ReadonlySet<string>,
): string {
  const activeChannels = visibleChannels
    ? channels.filter((ch) => visibleChannels.has(ch))
    : channels;

  const header = ['sample', ...activeChannels].map(escapeCsvCell).join(',');
  const rows = samples.map((sample) =>
    [
      String(sample.index),
      ...activeChannels.map((ch) => {
        const val = sample.values[ch];
        return val !== undefined && Number.isFinite(val) ? String(val) : '';
      }),
    ].join(','),
  );

  return [header, ...rows].join('\n');
}
