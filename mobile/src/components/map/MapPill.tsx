import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radii, spacing } from '../../theme/tokens';
import { Touchable } from '../ui/Touchable';

export const MAP_PILL_HEIGHT = 36;

type Props = {
  children: ReactNode;
  accessibilityLabel: string;
  onPress?: () => void;
};

/** Small floating chip over the map: a button when it has an onPress, otherwise a status. */
export function MapPill({ children, accessibilityLabel, onPress }: Props) {
  if (onPress) {
    return (
      <Touchable style={styles.pill} onPress={onPress} accessibilityLabel={accessibilityLabel} hitSlop={spacing.xs}>
        {children}
      </Touchable>
    );
  }
  return (
    <View style={styles.pill} accessible accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: MAP_PILL_HEIGHT,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
  },
});
