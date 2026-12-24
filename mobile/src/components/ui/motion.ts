import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing } from 'react-native';

// Same vocabulary as the web deck: arrive on a long ease-out, leave faster.
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
export const easeIn = Easing.bezier(0.5, 0, 0.75, 0);
export const duration = { press: 120, exit: 180, enter: 320 } as const;

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}
