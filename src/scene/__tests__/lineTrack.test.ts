import { describe, expect, it } from 'vitest';
import { sampleTrackReflectance } from '../lineTrack';

describe('sampleTrackReflectance', () => {
  it('detects black line (0.0) at (0, 0) and along the straight leg', () => {
    expect(sampleTrackReflectance(0, 0)).toBe(0);
    expect(sampleTrackReflectance(0, 0.6)).toBe(0);
    expect(sampleTrackReflectance(-1.6, 0)).toBe(0);
  });

  it('detects white floor (1.0) off the track', () => {
    expect(sampleTrackReflectance(-0.8, 0)).toBe(1);
    expect(sampleTrackReflectance(0.5, 0)).toBe(1);
  });

  it('returns 1.0 outside arena bounds', () => {
    expect(sampleTrackReflectance(4.0, 0)).toBe(1);
    expect(sampleTrackReflectance(0, -4.0)).toBe(1);
  });
});
