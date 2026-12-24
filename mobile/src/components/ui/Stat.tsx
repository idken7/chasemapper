import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fontSizes } from '../../theme/tokens';
import { BodyText, MonoText } from './Text';

type Props = {
  label: string;
  /** Formatted value with its unit, or null while it is unknown. */
  value: string | null;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/** A labelled readout. */
export function Stat({ label, value, color = colors.text, style }: Props) {
  return (
    <View style={style} accessible accessibilityLabel={`${label}: ${value ?? 'unknown'}`}>
      <BodyText style={styles.label}>{label}</BodyText>
      <MonoText style={[styles.value, { color: value === null ? colors.textFaint : color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value ?? '—'}
      </MonoText>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: fontSizes.sm, color: colors.textMuted },
  value: { fontSize: fontSizes.xl },
});
