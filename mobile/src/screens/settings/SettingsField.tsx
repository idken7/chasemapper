import { useState } from 'react';
import { StyleSheet, View, type TextInputProps } from 'react-native';
import { ListRow } from '../../components/ui/ListRow';
import { Input } from '../../components/ui/Input';
import { BodyText, MonoText } from '../../components/ui/Text';
import { colors, fontSizes, spacing } from '../../theme/tokens';

type Props = Pick<
  TextInputProps,
  'placeholder' | 'keyboardType' | 'autoCapitalize' | 'secureTextEntry' | 'textContentType' | 'editable'
> & {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  /** Why the text can't be saved, or null. An invalid entry stays in the field, unsaved. */
  validate?: (value: string) => string | null;
  /** Shown after a short numeric field. */
  unit?: string;
  last?: boolean;
};

/** A settings row whose value is edited in place and saved when editing ends. */
export function SettingsField({ label, value, onCommit, validate, unit, last, editable = true, ...inputProps }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = () => {
    if (draft === null) return;
    const text = draft.trim();
    const problem = validate?.(text) ?? null;
    setError(problem);
    if (problem) return;
    if (text !== value) onCommit(text);
    setDraft(null);
  };

  return (
    <ListRow label={label} last={last}>
      <View style={unit ? styles.short : styles.long}>
        <View style={styles.inputRow}>
          <Input
            {...inputProps}
            style={[styles.input, unit && styles.numeric, !editable && styles.disabled, error !== null && styles.invalid]}
            value={draft ?? value}
            onChangeText={(text) => {
              setDraft(text);
              setError(null);
            }}
            onEndEditing={finish}
            editable={editable}
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            returnKeyType="done"
            accessibilityLabel={label}
          />
          {unit && <MonoText style={styles.unit}>{unit}</MonoText>}
        </View>
        {error && (
          <BodyText style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </BodyText>
        )}
      </View>
    </ListRow>
  );
}

const styles = StyleSheet.create({
  long: { width: '62%', gap: spacing.xs },
  short: { width: 112, gap: spacing.xs },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: { flex: 1, borderWidth: 1, borderColor: 'transparent', fontSize: fontSizes.sm },
  numeric: { textAlign: 'right' },
  disabled: { backgroundColor: 'transparent', color: colors.textFaint },
  invalid: { borderColor: colors.error },
  unit: { fontSize: fontSizes.sm, color: colors.textMuted },
  error: { fontSize: fontSizes.sm, color: colors.error },
});
