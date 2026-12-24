import { ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fontSizes, layout, radii, spacing } from '../../theme/tokens';
import { Icon, type IconName } from './Icon';
import { BodyText } from './Text';
import { Touchable } from './Touchable';

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

type Props = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  /** Shows a spinner and blocks presses while work is in flight. */
  busy?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

const VARIANTS: Record<ButtonVariant, { background: string; foreground: string }> = {
  primary: { background: colors.accent, foreground: colors.accentText },
  secondary: { background: colors.bgControl, foreground: colors.text },
  quiet: { background: 'transparent', foreground: colors.textMuted },
  danger: { background: colors.dangerDim, foreground: colors.error },
};

export function Button({
  label,
  onPress,
  variant = 'secondary',
  icon,
  busy = false,
  disabled = false,
  accessibilityHint,
  style,
}: Props) {
  const { background, foreground } = VARIANTS[variant];
  return (
    <Touchable
      style={[styles.button, { backgroundColor: background }, disabled && styles.disabled, style]}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || busy, busy }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={foreground} />
      ) : (
        icon && <Icon name={icon} color={foreground} size={18} />
      )}
      <BodyText style={[styles.label, { color: foreground }]} numberOfLines={1}>
        {label}
      </BodyText>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  disabled: { opacity: 0.45 },
  label: { fontSize: fontSizes.md, flexShrink: 1 },
});
