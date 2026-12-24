import { distanceUnitLabel, metersToDisplayDistance, type UnitSystem } from './units';

export function formatDistance(meters: number, units: UnitSystem): string {
  const value = metersToDisplayDistance(meters, units);
  return `${value.toFixed(1)}${distanceUnitLabel(units)}`;
}

export function formatDurationS(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function normalizeCallsign(input: string): string {
  return input.trim().toUpperCase();
}

// Turn-by-turn distances are often a few hundred metres, which would round to
// "0.0km", so switch to metres/feet below the first tenth of the large unit.
export function formatStepDistance(meters: number, units: UnitSystem): string {
  if (units === 'imperial') {
    const feet = meters * 3.28084;
    if (feet < 528) return `${Math.round(feet / 10) * 10}ft`;
  } else if (meters < 1000) {
    return `${Math.round(meters / 10) * 10}m`;
  }
  return formatDistance(meters, units);
}
