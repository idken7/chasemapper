import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, fontSizes, spacing } from '../../theme/tokens';
import { Icon, type IconName } from './Icon';
import { BodyText, HeadingText } from './Text';

type Props = {
  icon: IconName;
  title: string;
  message: string;
  /** Usually one Button that resolves the empty state. */
  children?: ReactNode;
};

export function EmptyState({ icon, title, message, children }: Props) {
  return (
    <View style={styles.container}>
      <Icon name={icon} color={colors.textFaint} size={32} />
      <HeadingText style={styles.title}>{title}</HeadingText>
      <BodyText style={styles.message}>{message}</BodyText>
      {children && <View style={styles.action}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: spacing.sm, padding: spacing.xxl },
  title: { fontSize: fontSizes.lg, textAlign: 'center' },
  message: { fontSize: fontSizes.md, lineHeight: 21, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
  action: { marginTop: spacing.sm },
});
