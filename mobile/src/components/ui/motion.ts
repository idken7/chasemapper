import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Easing } from 'react-native';

// Same vocabulary as the web deck: arrive on a long ease-out, leave faster.
export const easeOut = Easing.bezier(0.2, 0.8, 0.2, 1);
export const easeIn = Easing.bezier(0.5, 0, 0.75, 0);
export const duration = { press: 120, exit: 140, enter: 200 } as const;

// Read once for the whole app: every button uses this, and asking per component would
// also start each one's first animation before the answer arrives.
let reduceMotion = false;
const listeners = new Set<() => void>();

function update(reduce: boolean) {
  reduceMotion = reduce;
  listeners.forEach((listener) => listener());
}

AccessibilityInfo.isReduceMotionEnabled().then(update, () => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', update);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, () => reduceMotion);
}
