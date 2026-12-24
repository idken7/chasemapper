import { StyleSheet, View } from 'react-native';
import { colors, fontSizes, layout, radii, spacing } from '../../theme/tokens';
import { BodyText } from './Text';
import { Touchable } from './Touchable';

type Props<T extends string> = {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  accessibilityLabel: string;
};

/** Picks one of a few short options that all fit on one line. */
export function Segmented<T extends string>({ value, options, onChange, accessibilityLabel }: Props<T>) {
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Touchable
            key={option.value}
            style={[styles.segment, selected && styles.segmentSelected]}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
          >
            <BodyText style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
              {option.label}
            </BodyText>
          </Touchable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: colors.bgControl,
    borderRadius: radii.md,
  },
  segment: {
    flex: 1,
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: { backgroundColor: colors.accentDim },
  label: { fontSize: fontSizes.sm, color: colors.textMuted },
  labelSelected: { color: colors.accent },
});
