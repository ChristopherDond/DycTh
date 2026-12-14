import { describe, expect, it } from 'vitest';
import {
  PLOTTER_COLORS,
  computePlotterBounds,
  extractPlotterSeries,
  parsePlotterLine,
  serializePlotterCsv,
} from '../serialPlotter';

describe('serialPlotter', () => {
  it('provides at least 6 distinct palette colors', () => {
    expect(PLOTTER_COLORS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(PLOTTER_COLORS).size).toBe(PLOTTER_COLORS.length);
  });

  describe('parsePlotterLine', () => {
    it('parses comma-, tab-, and whitespace-separated key:value pairs', () => {
      expect(parsePlotterLine('temp:24.5,hum:60.2')).toEqual({ temp: 24.5, hum: 60.2 });
      expect(parsePlotterLine('ax:0.12 ay:-0.45')).toEqual({ ax: 0.12, ay: -0.45 });
      expect(parsePlotterLine('v1:3.3\tv2:5.0')).toEqual({ v1: 3.3, v2: 5 });
      expect(parsePlotterLine('Ch 1:10.5, Ch 2:20')).toEqual({ 'Ch 1': 10.5, 'Ch 2': 20 });
      expect(parsePlotterLine('temp: 24.5, hum: 60.2')).toEqual({ temp: 24.5, hum: 60.2 });
    });

    it('parses positional numeric values into Ch1..ChN', () => {
      expect(parsePlotterLine('100, 200, 300')).toEqual({ Ch1: 100, Ch2: 200, Ch3: 300 });
      expect(parsePlotterLine('1.5 2.5 -0.5')).toEqual({ Ch1: 1.5, Ch2: 2.5, Ch3: -0.5 });
      expect(parsePlotterLine('10\t20\t30')).toEqual({ Ch1: 10, Ch2: 20, Ch3: 30 });
      expect(parsePlotterLine('42')).toEqual({ Ch1: 42 });
    });

    it('strips carriage returns and handles negative and scientific notation', () => {
      expect(parsePlotterLine('cur:-1.2e-3,volt:3.3E+1\r')).toEqual({ cur: -0.0012, volt: 33 });
      expect(parsePlotterLine('-.5, +2.5e2\r')).toEqual({ Ch1: -0.5, Ch2: 250 });
    });

    it('ignores empty, banner, and non-numeric lines', () => {
      expect(parsePlotterLine('')).toBeNull();
      expect(parsePlotterLine('   \r')).toBeNull();
      expect(parsePlotterLine('[USB] READY')).toBeNull();
      expect(parsePlotterLine('Booting firmware v2.1...')).toBeNull();
      expect(parsePlotterLine('Error: sensor failed')).toBeNull();
      expect(parsePlotterLine('Step 1 complete')).toBeNull();
      expect(parsePlotterLine('Time: 12:34:56')).toBeNull();
      expect(parsePlotterLine(':10')).toBeNull();
    });

    it('rejects NaN, Infinity, and overflow values', () => {
      expect(parsePlotterLine('NaN')).toBeNull();
      expect(parsePlotterLine('Infinity, -Infinity')).toBeNull();
      expect(parsePlotterLine('temp:NaN,hum:50')).toBeNull();
      expect(parsePlotterLine('temp:24,hum:Infinity')).toBeNull();
      expect(parsePlotterLine('x:1e309')).toBeNull();
      expect(parsePlotterLine('1, NaN, 2')).toBeNull();
    });
  });

  describe('extractPlotterSeries', () => {
    it('returns safe empty defaults when no numeric samples exist', () => {
      expect(extractPlotterSeries([])).toEqual({
        channels: [],
        samples: [],
        minY: 0,
        maxY: 1,
      });
      expect(extractPlotterSeries(['[USB] READY', 'Initializing...'])).toEqual({
        channels: [],
        samples: [],
        minY: 0,
        maxY: 1,
      });
    });

    it('preserves deterministic channel discovery order and computes bounds', () => {
      const series = extractPlotterSeries([
        'Banner line',
        'temp:20,hum:50',
        'hum:55,temp:25,press:1013',
        'temp:15,hum:45',
      ]);

      expect(series.channels).toEqual(['temp', 'hum', 'press']);
      expect(series.samples).toHaveLength(3);
      expect(series.samples[0]).toEqual({ index: 0, values: { temp: 20, hum: 50 } });
      expect(series.samples[2]).toEqual({ index: 2, values: { temp: 15, hum: 45 } });
      expect(series.minY).toBe(15);
      expect(series.maxY).toBe(1013);
    });

    it('slices to the last maxSamples valid samples and guards maxSamples <= 0', () => {
      const lines = Array.from({ length: 10 }, (_, i) => `v:${i * 10}`);
      const series = extractPlotterSeries(lines, 4);
      expect(series.samples).toHaveLength(4);
      expect(series.samples.map((s) => s.values.v)).toEqual([60, 70, 80, 90]);
      expect(series.minY).toBe(60);
      expect(series.maxY).toBe(90);

      expect(extractPlotterSeries(lines, 0)).toEqual({
        channels: [],
        samples: [],
        minY: 0,
        maxY: 1,
      });
    });

    it('adds safe non-zero padding when values are flat', () => {
      const flatZero = extractPlotterSeries(['a:0', 'a:0']);
      expect(flatZero.minY).toBeLessThan(0);
      expect(flatZero.maxY).toBeGreaterThan(0);

      const flatConst = extractPlotterSeries(['a:25', 'a:25']);
      expect(flatConst.minY).toBeLessThan(25);
      expect(flatConst.maxY).toBeGreaterThan(25);
    });

    it('recomputes auto-scale bounds over a subset of visible channels', () => {
      const series = extractPlotterSeries(['a:10,b:1000', 'a:20,b:2000']);
      expect(computePlotterBounds(series.samples, new Set(['a']))).toEqual({ minY: 10, maxY: 20 });
      expect(computePlotterBounds(series.samples, new Set())).toEqual({ minY: 0, maxY: 1 });
    });
  });

  describe('serializePlotterCsv', () => {
    it('emits header and rows with empty cells for missing values', () => {
      const series = extractPlotterSeries(['temp:20,hum:50', 'temp:22']);
      const csv = serializePlotterCsv(series.channels, series.samples);
      expect(csv).toBe(['sample,temp,hum', '0,20,50', '1,22,'].join('\n'));
    });

    it('respects visibleChannels filter', () => {
      const series = extractPlotterSeries(['a:1,b:2,c:3', 'a:4,b:5,c:6']);
      const csv = serializePlotterCsv(series.channels, series.samples, new Set(['a', 'c']));
      expect(csv).toBe(['sample,a,c', '0,1,3', '1,4,6'].join('\n'));
    });

    it('escapes commas and double quotes in channel names per RFC 4180', () => {
      const csv = serializePlotterCsv(
        ['a,b', 'sensor "1"'],
        [{ index: 0, values: { 'a,b': 1.5, 'sensor "1"': 2.5 } }],
      );
      expect(csv).toBe(['sample,"a,b","sensor ""1"""', '0,1.5,2.5'].join('\n'));
    });
  });
});
