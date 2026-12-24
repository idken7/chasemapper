import type { RouteStep } from '../../api/types';
import { maneuverIcon, maneuverInstruction, routeProgress } from './maneuver';

function step(overrides: Partial<RouteStep>): RouteStep {
  return { type: 'turn', modifier: null, name: '', distance_m: 0, location: null, ...overrides };
}

describe('maneuverInstruction', () => {
  test.each([
    [step({ type: 'depart', modifier: 'left', name: 'Main St' }), 'Head out on Main St'],
    [step({ modifier: 'sharp left', name: 'Oak Ave' }), 'Turn left onto Oak Ave'],
    [step({ modifier: 'slight right', name: 'I-94' }), 'Bear right onto I-94'],
    [step({ type: 'continue', modifier: 'uturn' }), 'Make a U-turn'],
    [step({ type: 'new name', modifier: 'straight', name: 'M-14' }), 'Continue on M-14'],
    [step({ type: 'arrive', name: 'Rd 12' }), 'Arrive near balloon (est.)'],
  ])('describes %j', (input, expected) => {
    expect(maneuverInstruction(input)).toBe(expected);
  });

  test('flags the arrival', () => {
    expect(maneuverIcon(step({ type: 'arrive', modifier: 'left' }))).toBe('flag');
  });
});

describe('routeProgress', () => {
  // Due north, about 1.1 km between vertices.
  const line = [42.0, 42.01, 42.02, 42.03].map((latitude) => ({ latitude, longitude: -83 }));
  const steps = [
    step({ type: 'depart', distance_m: 1112, location: [-83, 42.0] }),
    step({ modifier: 'left', distance_m: 2224, location: [-83, 42.01] }),
    step({ type: 'arrive', location: [-83, 42.03] }),
  ];

  test('starts at the first turn when the car position is unknown', () => {
    const progress = routeProgress(steps, line, null);
    expect(progress.nextIndex).toBe(1);
    expect(progress.distanceToNextM).toBeCloseTo(1112, -1);
    expect(progress.arrived).toBe(false);
  });

  test('moves on once a turn is behind the car', () => {
    const progress = routeProgress(steps, line, line[2]);
    expect(progress.nextIndex).toBe(2);
    expect(progress.distanceToNextM).toBeCloseTo(1112, -1);
  });

  test('arrives at the end', () => {
    expect(routeProgress(steps, line, line[3])).toEqual({ nextIndex: 2, distanceToNextM: 0, arrived: true });
  });

  test('estimates a missing location from the previous step', () => {
    const unlocated = steps.map((s) => ({ ...s, location: null }));
    expect(routeProgress(unlocated, line, null)).toMatchObject({ nextIndex: 1, distanceToNextM: 1112 });
  });
});
