import { StyleSheet, TextInput, type TextInputProps } from 'react-native';
import { colors, fonts, fontSizes, layout, maxFontScale, radii, spacing } from '../../theme/tokens';

/** The app's text field. Set in mono, since most of what is typed is callsigns and numbers. */
export function Input({ style, ...rest }: TextInputProps) {
  return (
    <TextInput
      style={[styles.input, style]}
      maxFontSizeMultiplier={maxFontScale}
      placeholderTextColor={colors.textFaint}
      selectionColor={colors.accent}
      keyboardAppearance="dark"
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.bgControl,
    color: colors.text,
    fontFamily: fonts.monoMedium,
    fontSize: fontSizes.md,
  },
});
