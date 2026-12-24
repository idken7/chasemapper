import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabIcon } from '../components/ui/TabIcon';
import { MonoText } from '../components/ui/Text';
import { Touchable } from '../components/ui/Touchable';
import { duration, easeOut, useReduceMotion } from '../components/ui/motion';
import { colors, layout, radii } from '../theme/tokens';
import type { TabKey } from './types';

const TAB_LABELS: Record<TabKey, string> = {
  TrackTab: 'Track',
  RouteTab: 'Route',
  AprsTab: 'APRS',
  LogTab: 'Log',
  SettingsTab: 'Settings',
};

export function BottomTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [rowWidth, setRowWidth] = useState(0);
  const tabWidth = rowWidth / state.routes.length;
  const position = useRef(new Animated.Value(state.index)).current;

  useEffect(() => {
    Animated.timing(position, {
      toValue: state.index,
      duration: reduceMotion ? 0 : duration.enter,
      easing: easeOut,
      useNativeDriver: true,
    }).start();
  }, [state.index, reduceMotion, position]);

  return (
    <View
      style={[
        styles.container,
        { paddingBottom: Math.max(insets.bottom, 8), height: layout.tabBarHeight + insets.bottom },
      ]}
    >
      <View style={styles.row} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
        {tabWidth > 0 && (
          <Animated.View
            style={[
              styles.indicator,
              { width: tabWidth, transform: [{ translateX: Animated.multiply(position, tabWidth) }] },
            ]}
          />
        )}
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const tabKey = route.name as TabKey;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const tint = isFocused ? colors.accent : colors.textMuted;

          return (
            <Touchable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              onPress={onPress}
              style={styles.tab}
            >
              <TabIcon tab={tabKey} color={tint} size={22} />
              <MonoText style={[styles.label, { color: tint }]}>{TAB_LABELS[tabKey]}</MonoText>
            </Touchable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: 8,
    paddingTop: 6,
  },
  row: { flex: 1, flexDirection: 'row' },
  indicator: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: radii.md,
    backgroundColor: colors.accentDim,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: {
    fontSize: 11,
  },
});
