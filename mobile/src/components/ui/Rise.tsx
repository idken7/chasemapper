import { useEffect, useRef, type ReactNode } from 'react';
import { Animated } from 'react-native';
import { duration, easeOut, useReduceMotion } from './motion';

/** Settles content in from just below when data first arrives. */
export function Rise({ children }: { children: ReactNode }) {
  const shown = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();

  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: duration.enter, easing: easeOut, useNativeDriver: true }).start();
  }, [shown]);

  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : 12, 0] });
  return <Animated.View style={{ opacity: shown, transform: [{ translateY }] }}>{children}</Animated.View>;
}
