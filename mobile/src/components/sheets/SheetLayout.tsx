import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { BodyText, HeadingText } from '../ui/Text';
import { Touchable } from '../ui/Touchable';
import { colors, fontSizes, layout, radii, spacing } from '../../theme/tokens';
import { useSheet } from './SimpleSheet';

type Props = {
  title: string;
  subtitle: string;
  /** The sheet's one main action, pinned above the keyboard. */
  action?: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };
  /** Why the action failed or can't run, shown next to it. */
  error?: string | null;
  children: ReactNode;
};

/** The frame every sheet shares: a draggable header, a scrolling body and a pinned action. */
export function SheetLayout({ title, subtitle, action, error, children }: Props) {
  const insets = useSafeAreaInsets();
  const { requestClose, dragHandlers } = useSheet();
  const bottomPadding = { paddingBottom: Math.max(insets.bottom, spacing.xs) + spacing.md };

  return (
    <>
      <View {...dragHandlers}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <View style={styles.titles}>
            <HeadingText style={styles.title} accessibilityRole="header">
              {title}
            </HeadingText>
            <BodyText style={styles.subtitle}>{subtitle}</BodyText>
          </View>
          <Touchable style={styles.close} onPress={requestClose} accessibilityLabel="Close">
            <Icon name="close" color={colors.textMuted} size={20} />
          </Touchable>
        </View>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={[styles.bodyContent, !action && bottomPadding]}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
      >
        {children}
      </ScrollView>

      {action && (
        <View style={[styles.footer, bottomPadding]}>
          {error && (
            <BodyText style={styles.error} accessibilityRole="alert">
              {error}
            </BodyText>
          )}
          <Button variant="primary" {...action} />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    marginTop: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
  },
  titles: { flex: 1, gap: 2 },
  title: { fontSize: fontSizes.xl },
  subtitle: { fontSize: fontSizes.sm, color: colors.textMuted },
  close: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, gap: spacing.md },
  error: { fontSize: fontSizes.sm, color: colors.error },
});
