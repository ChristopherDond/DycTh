import { describe, expect, it, vi } from 'vitest';
import { ADVANCED_PROJECTS, BLANK_PROJECT, STARTER_PROJECTS } from '../projectStore';
import {
  computeCoverCrop,
  createProjectPlaceholderThumbnail,
  getPrimaryBoardInfo,
  isValidThumbnailDataUrl,
  resizeCanvasToThumbnail,
  THUMBNAIL_HEIGHT,
  THUMBNAIL_WIDTH,
} from '../thumbnail';

describe('thumbnail utilities', () => {
  it('computes centered cover crop for wider and taller source canvases', () => {
    // Source wider than 320x200 (16:10): 1920x1000 -> crops horizontally
    const wide = computeCoverCrop(1920, 1000, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT);
    expect(wide.sh).toBe(1000);
    expect(wide.sw).toBeCloseTo(1600, 4);
    expect(wide.sx).toBeCloseTo(160, 4);
    expect(wide.sy).toBe(0);

    // Source taller than 16:10: 640x640 -> crops vertically
    const tall = computeCoverCrop(640, 640, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT);
    expect(tall.sw).toBe(640);
    expect(tall.sh).toBeCloseTo(400, 4);
    expect(tall.sx).toBe(0);
    expect(tall.sy).toBeCloseTo(120, 4);
  });

  it('validates raster base64 thumbnail data URLs strictly', () => {
    expect(isValidThumbnailDataUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true);
    expect(isValidThumbnailDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
    expect(isValidThumbnailDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isValidThumbnailDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isValidThumbnailDataUrl('https://evil.example/a.webp')).toBe(false);
    expect(isValidThumbnailDataUrl(null)).toBe(false);
  });

  it('identifies primary MCU board and multi-board counts from catalog', () => {
    expect(getPrimaryBoardInfo(BLANK_PROJECT)).toEqual({
      label: 'Sem placa',
      count: 0,
      type: null,
    });
    expect(getPrimaryBoardInfo(STARTER_PROJECTS[0]).label).toBe('Arduino Uno');
    expect(getPrimaryBoardInfo(STARTER_PROJECTS[0]).count).toBe(1);

    const multi = getPrimaryBoardInfo(ADVANCED_PROJECTS[0]);
    expect(multi.count).toBeGreaterThan(1);
    expect(multi.label).toContain(`(+${multi.count - 1})`);
  });

  it('generates deterministic escaped SVG placeholder thumbnails', () => {
    const url = createProjectPlaceholderThumbnail(STARTER_PROJECTS[0]);
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    const decoded = decodeURIComponent(url.slice('data:image/svg+xml;charset=utf-8,'.length));
    expect(decoded).toContain('width="320"');
    expect(decoded).toContain('height="200"');
    expect(decoded).toContain('Arduino Uno');
    expect(decoded).toContain('Bancada 3D');
  });

  it('downscales canvas to WebP and falls back to JPEG when WebP is unavailable', () => {
    const drawImage = vi.fn();
    const fillRect = vi.fn();
    const toDataURL = vi.fn((mime: string): string =>
      mime === 'image/webp' ? 'data:image/png;base64,FALLBACK' : 'data:image/jpeg;base64,QUJD',
    );
    const fakeOutCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', fillRect, drawImage }),
      toDataURL,
    };

    const origDocument = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => fakeOutCanvas },
    });
    try {
      const source = { width: 800, height: 600 } as HTMLCanvasElement;
      const result = resizeCanvasToThumbnail(source);
      expect(fakeOutCanvas.width).toBe(THUMBNAIL_WIDTH);
      expect(fakeOutCanvas.height).toBe(THUMBNAIL_HEIGHT);
      expect(drawImage).toHaveBeenCalledTimes(1);
      expect(result).toBe('data:image/jpeg;base64,QUJD');

      // When WebP is supported, returns WebP immediately without JPEG call
      toDataURL.mockReset();
      toDataURL.mockImplementation(() => 'data:image/webp;base64,V0VCUA==');
      expect(resizeCanvasToThumbnail(source)).toBe('data:image/webp;base64,V0VCUA==');
      expect(toDataURL).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: origDocument,
      });
    }
  });
});
