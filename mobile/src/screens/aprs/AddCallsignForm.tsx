import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { BodyText } from '../../components/ui/Text';
import { emitAprsCallsignAdd } from '../../api/socket';
import { colors, fontSizes, layout, spacing } from '../../theme/tokens';
import { normalizeCallsign } from '../../utils/format';

type Props = { tracked: string[]; connected: boolean; onAdded: () => void };

export function AddCallsignForm({ tracked, connected, onAdded }: Props) {
  const [input, setInput] = useState('');
  const callsign = normalizeCallsign(input);

  let problem: string | null = null;
  if (!connected) problem = 'Connect to the server to add a callsign.';
  else if (tracked.includes(callsign)) problem = `${callsign} is already tracked.`;
  const canAdd = callsign !== '' && problem === null;

  const add = () => {
    if (!canAdd) return;
    emitAprsCallsignAdd(callsign);
    onAdded();
  };

  return (
    <View style={styles.form}>
      <View style={styles.row}>
        <Input
          style={styles.input}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={add}
          placeholder="N0CALL-11"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          returnKeyType="done"
          submitBehavior={canAdd ? 'blurAndSubmit' : 'submit'}
          autoFocus
          accessibilityLabel="Callsign to track"
        />
        <Button label="Add" variant="primary" onPress={add} disabled={!canAdd} />
      </View>
      {problem && (
        <BodyText style={styles.problem} accessibilityLiveRegion="polite">
          {problem}
        </BodyText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  input: { flex: 1 },
  problem: { fontSize: fontSizes.sm, color: colors.textMuted },
});
