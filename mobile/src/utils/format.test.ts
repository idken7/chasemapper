import {
  formatAltitude,
  formatDistance,
  formatDurationS,
  formatStepDistance,
  formatVerticalRate,
  normalizeCallsign,
} from './format';

describe('formatDistance', () => {
  test('renders metric kilometers', () => {
    expect(formatDistance(14200, 'metric')).toBe('14.2\u00a0km');
  });

  test('renders imperial miles', () => {
    expect(formatDistance(1609.34, 'imperial')).toBe('1.0\u00a0mi');
  });
});

describe('large and edge values', () => {
  test('drops the decimal from 100 up', () => {
    expect(formatDistance(99_940, 'metric')).toBe('99.9\u00a0km');
    expect(formatDistance(99_960, 'metric')).toBe('100\u00a0km');
  });

  test('never rounds a short step up to 1000 m', () => {
    expect(formatStepDistance(994, 'metric')).toBe('990\u00a0m');
    expect(formatStepDistance(996, 'metric')).toBe('1.0\u00a0km');
  });

  test('renders altitude and climb rate', () => {
    expect(formatAltitude(30480, 'imperial')).toBe('100,000\u00a0ft');
    expect(formatVerticalRate(-5.2, 'metric')).toBe('-5.2\u00a0m/s');
  });

  test('never shows a negative zero climb rate', () => {
    expect(formatVerticalRate(-0.04, 'metric')).toBe('0.0\u00a0m/s');
    expect(formatVerticalRate(-0.002, 'imperial')).toBe('0\u00a0ft/min');
  });
});

describe('formatDurationS', () => {
  test('renders seconds only under a minute', () => {
    expect(formatDurationS(42)).toBe('42s');
  });

  test('renders minutes and seconds under an hour', () => {
    expect(formatDurationS(11 * 60 + 5)).toBe('11m 5s');
  });

  test('renders hours and minutes for an hour or more', () => {
    expect(formatDurationS(3661)).toBe('1h 1m');
  });

  test('clamps negative input to zero', () => {
    expect(formatDurationS(-5)).toBe('0s');
  });
});

describe('normalizeCallsign', () => {
  test('trims and uppercases', () => {
    expect(normalizeCallsign('  n7hab-11 ')).toBe('N7HAB-11');
  });
});

describe('formatStepDistance', () => {
  it('uses small units for short maneuvers', () => {
    expect(formatStepDistance(43, 'metric')).toBe('40\u00a0m');
    expect(formatStepDistance(43, 'imperial')).toBe('140\u00a0ft');
  });

  it('uses the large unit for long ones', () => {
    expect(formatStepDistance(2800, 'metric')).toBe('2.8\u00a0km');
    expect(formatStepDistance(2800, 'imperial')).toBe(formatDistance(2800, 'imperial'));
  });
});
