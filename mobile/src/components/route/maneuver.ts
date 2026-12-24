import type { RouteStep } from '../../api/types';
import type { IconName } from '../ui/Icon';
import { cumulativeDistances, distanceAlongRoute, type LatLng } from '../../utils/routeProgress';

type Maneuver = Pick<RouteStep, 'type' | 'modifier'>;

export function maneuverIcon({ type, modifier }: Maneuver): IconName {
  if (type === 'arrive') return 'flag';
  if (modifier?.includes('left') || modifier === 'uturn') return 'turnLeft';
  if (modifier?.includes('right')) return 'turnRight';
  return 'straight';
}

/** The action alone, e.g. "Turn left". */
export function maneuverAction({ type, modifier }: Maneuver): string {
  if (type === 'arrive') return 'Arrive near balloon (est.)';
  if (type === 'depart') return 'Head out';
  if (modifier === 'uturn') return 'Make a U-turn';
  const side = modifier?.match(/left|right/)?.[0];
  if (!side) return 'Continue';
  return `${modifier?.startsWith('slight') ? 'Bear' : 'Turn'} ${side}`;
}

/** The action and its road, e.g. "Turn left onto Main St". */
export function maneuverInstruction(step: RouteStep): string {
  const action = maneuverAction(step);
  if (!step.name || step.type === 'arrive') return action;
  const onto = maneuverIcon(step) === 'straight' || step.type === 'depart' ? 'on' : 'onto';
  return `${action} ${onto} ${step.name}`;
}

const ARRIVED_WITHIN_M = 50;

export interface RouteProgress {
  nextIndex: number;
  distanceToNextM: number;
  arrived: boolean;
}

/** Where the car is among `steps`. Without a position, it is taken to be at the start. */
export function routeProgress(steps: RouteStep[], line: LatLng[], car: LatLng | null): RouteProgress {
  const cumulative = cumulativeDistances(line);
  const carAlong = car ? (distanceAlongRoute(car, line, cumulative) ?? 0) : 0;

  // Skips the depart step: it has already happened, so it is never "next".
  let nextIndex = 0;
  let along = 0;
  for (let i = 1; i < steps.length; i++) {
    const { location } = steps[i];
    const position = location && { latitude: location[1], longitude: location[0] };
    // OSRM can omit a location; the previous step's length gets close enough.
    along = (position && distanceAlongRoute(position, line, cumulative)) ?? along + steps[i - 1].distance_m;
    nextIndex = i;
    if (along >= carAlong) break;
  }

  const distanceToNextM = Math.max(0, along - carAlong);
  return {
    nextIndex,
    distanceToNextM,
    arrived: car !== null && steps[nextIndex].type === 'arrive' && distanceToNextM < ARRIVED_WITHIN_M,
  };
}
