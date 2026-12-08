const SPEED_OF_SOUND_MPS = 340;
const MIN_RANGE_M = 0.02;
const MAX_RANGE_M = 4.0;
const TIMEOUT_ECHO_US = 25000;

/**
 * Converts a 3D raycast distance (meters) into HC-SR04 ECHO pulse duration in AVR CPU cycles.
 */
export function distanceToEchoCycles(
  distanceMeters: number | null,
  cpuFreqHz = 16_000_000,
): number {
  if (distanceMeters === null || !Number.isFinite(distanceMeters) || distanceMeters > MAX_RANGE_M) {
    return Math.round((TIMEOUT_ECHO_US * cpuFreqHz) / 1_000_000);
  }
  const clamped = Math.max(MIN_RANGE_M, distanceMeters);
  // Round-trip time: t = 2 * d / 340
  const echoSeconds = (2 * clamped) / SPEED_OF_SOUND_MPS;
  return Math.max(1, Math.round(echoSeconds * cpuFreqHz));
}
