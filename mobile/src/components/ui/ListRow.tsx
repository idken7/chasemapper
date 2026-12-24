import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, fontSizes, spacing } from '../../theme/tokens';
import { Icon } from './Icon';
import { BodyText, MonoText } from './Text';
import { Touchable } from './Touchable';

type Props = {
  label: string;
  /** Explanation shown under the label. */
  detail?: string;
  value?: string;
  /** Makes the row a button and adds a chevron. */
  onPress?: () => void;
  /** Hides the separator under the last row of a group. */
  last?: boolean;
  /** Trailing control, such as a switch. */
  children?: ReactNode;
};

export function ListRow({ label, detail, value, onPress, last = false, children }: Props) {
  const rowStyle = [styles.row, !last && styles.separator];
  const content = (
    <>
      <View style={styles.text}>
        <BodyText style={styles.label}>{label}</BodyText>
        {detail && <BodyText style={styles.detail}>{detail}</BodyText>}
      </View>
      {value && (
        <MonoText style={styles.value} numberOfLines={1} ellipsizeMode="middle">
          {value}
        </MonoText>
      )}
      {children}
      {onPress && <Icon name="chevronRight" color={colors.textFaint} />}
    </>
  );

  return onPress ? (
    <Touchable style={rowStyle} onPress={onPress}>
      {content}
    </Touchable>
  ) : (
    <View style={rowStyle}>{content}</View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 52,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  separator: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  text: { flexGrow: 1, flexShrink: 1, gap: 2 },
  label: { fontSize: fontSizes.md },
  detail: { fontSize: fontSizes.sm, color: colors.textMuted },
  value: { flexShrink: 1, fontSize: fontSizes.sm, color: colors.textMuted },
});
