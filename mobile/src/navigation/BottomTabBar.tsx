import { StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabIcon } from '../components/ui/TabIcon';
import { BodyText } from '../components/ui/Text';
import { Touchable } from '../components/ui/Touchable';
import { colors, fontSizes, layout } from '../theme/tokens';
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

  return (
    <View style={[styles.bar, { height: layout.tabBarHeight + insets.bottom, paddingBottom: insets.bottom }]}>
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
            <TabIcon tab={tabKey} color={tint} size={24} />
            <BodyText style={[styles.label, { color: tint }]} maxFontSizeMultiplier={1.2}>
              {TAB_LABELS[tabKey]}
            </BodyText>
          </Touchable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  label: { fontSize: fontSizes.xs },
});
