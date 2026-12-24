import { useEffect, useRef } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { duration, easeOut, useReduceMotion } from './motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> };

/** A button that answers the finger: dips and dims while held. */
export function Touchable({ style, onPressIn, onPressOut, disabled, ...rest }: Props) {
  const held = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();

  const to = (toValue: number) =>
    Animated.timing(held, { toValue, duration: duration.press, easing: easeOut, useNativeDriver: true }).start();

  // A button disabled mid-press gets no onPressOut, so let go of it here. Again when it is
  // re-enabled: that rebuilds the animated style, which stops a release still in progress.
  useEffect(() => to(0), [disabled]);

  return (
    <AnimatedPressable
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={(e) => {
        to(1);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(0);
        onPressOut?.(e);
      }}
      style={[
        style,
        // Disabled buttons set their own opacity.
        !disabled && { opacity: held.interpolate({ inputRange: [0, 1], outputRange: [1, 0.75] }) },
        { transform: [{ scale: held.interpolate({ inputRange: [0, 1], outputRange: [1, reduce ? 1 : 0.96] }) }] },
      ]}
      {...rest}
    />
  );
}
