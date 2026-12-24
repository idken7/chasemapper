import {
  altitudeUnitLabel,
  distanceUnitLabel,
  metersToDisplayAltitude,
  metersToDisplayDistance,
  speedToDisplay,
  speedUnitLabel,
  verticalRateToDisplay,
  verticalRateUnitLabel,
  type UnitSystem,
} from './units';

// Non-breaking, so a value never wraps away from its unit.
const withUnit = (value: string, unit: string) => `${value}\u00a0${unit}`;

// 27586 -> "27,586"
const groupThousands = (value: number) => value.toFixed(0).replace(/\B(?=(\d{3})+$)/g, ',');

export function formatDistance(meters: number, units: UnitSystem): string {
  const value = metersToDisplayDistance(meters, units);
  return withUnit(value < 99.95 ? value.toFixed(1) : groupThousands(value), distanceUnitLabel(units));
}

export function formatAltitude(meters: number, units: UnitSystem): string {
  return withUnit(groupThousands(metersToDisplayAltitude(meters, units)), altitudeUnitLabel(units));
}

export function formatVerticalRate(metersPerSecond: number, units: UnitSystem): string {
  const value = verticalRateToDisplay(metersPerSecond, units);
  // A slow sink rounds to "-0.0"; show it as plain zero.
  const text = value.toFixed(units === 'imperial' ? 0 : 1).replace(/^-(?=[0.]+$)/, '');
  return withUnit(text, verticalRateUnitLabel(units));
}

export function formatSpeed(metersPerSecond: number, units: UnitSystem): string {
  return withUnit(speedToDisplay(metersPerSecond, units).toFixed(0), speedUnitLabel(units));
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
// "0.0 km", so switch to metres/feet below the first tenth of the large unit.
export function formatStepDistance(meters: number, units: UnitSystem): string {
  const smallUnits = metersToDisplayAltitude(meters, units);
  if (smallUnits >= (units === 'imperial' ? 525 : 995)) return formatDistance(meters, units);
  return withUnit(`${Math.round(smallUnits / 10) * 10}`, altitudeUnitLabel(units));
}
