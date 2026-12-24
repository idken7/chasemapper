import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { Input } from '../ui/Input';
import { BodyText } from '../ui/Text';
import { colors, fonts, fontSizes, spacing } from '../../theme/tokens';

type FieldProps = {
  label: string;
  error?: string | null;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A labelled control in a sheet, with its own error underneath. */
export function SheetField({ label, error, style, children }: FieldProps) {
  return (
    <View style={[styles.field, style]}>
      <BodyText style={styles.label}>{label}</BodyText>
      {children}
      {error && (
        <BodyText style={styles.error} accessibilityRole="alert">
          {error}
        </BodyText>
      )}
    </View>
  );
}

type InputProps = Omit<TextInputProps, 'style'> & Omit<FieldProps, 'children'> & { prose?: boolean };

/** Numbers and coordinates are set in mono; `prose` is for sentences. */
export function SheetInput({ label, error, style, prose = false, ...input }: InputProps) {
  return (
    <SheetField label={label} error={error} style={style}>
      <Input
        accessibilityLabel={label}
        style={[styles.input, prose && styles.prose, !!error && styles.invalid]}
        {...input}
      />
    </SheetField>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  label: { fontSize: fontSizes.sm, color: colors.textMuted },
  error: { fontSize: fontSizes.sm, color: colors.error },
  input: { paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.border, fontSize: fontSizes.lg },
  prose: { minHeight: 88, fontFamily: fonts.headingMedium, fontSize: fontSizes.md, textAlignVertical: 'top' },
  invalid: { borderColor: colors.error },
});
