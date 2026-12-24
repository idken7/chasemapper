import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, fontSizes, spacing } from '../../theme/tokens';
import { HeadingText } from './Text';

/** Sentence-case heading above a group. Children sit at the trailing edge. */
export function SectionHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.row}>
      <HeadingText style={styles.title} accessibilityRole="header">
        {title}
      </HeadingText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xxl,
    paddingBottom: spacing.sm,
  },
  title: { fontSize: fontSizes.sm, color: colors.textMuted },
});
