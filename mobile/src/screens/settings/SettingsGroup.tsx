import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card } from '../../components/ui/Card';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { BodyText } from '../../components/ui/Text';
import { colors, fontSizes, spacing } from '../../theme/tokens';

type Props = {
  title: string;
  /** Explanation under the group. */
  footer?: string | null;
  footerIsError?: boolean;
  children: ReactNode;
};

export function SettingsGroup({ title, footer, footerIsError = false, children }: Props) {
  return (
    <View>
      <SectionHeader title={title} />
      <Card style={styles.card}>{children}</Card>
      {footer && <BodyText style={[styles.footer, footerIsError && styles.footerError]}>{footer}</BodyText>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 0 },
  footer: { marginTop: spacing.sm, fontSize: fontSizes.sm, color: colors.textMuted },
  footerError: { color: colors.error },
});
