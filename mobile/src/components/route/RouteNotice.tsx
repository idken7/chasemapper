import { StyleSheet, View } from 'react-native';
import { colors, fontSizes, radii, spacing } from '../../theme/tokens';
import { Icon } from '../ui/Icon';
import { BodyText } from '../ui/Text';

/** Says why the directions on screen may no longer be right. */
export function RouteNotice({ message }: { message: string }) {
  return (
    <View style={styles.notice} accessible accessibilityRole="alert">
      <Icon name="warning" color={colors.warn} size={18} />
      <BodyText style={styles.message}>{message}</BodyText>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  message: { flex: 1, fontSize: fontSizes.sm, color: colors.warn },
});
