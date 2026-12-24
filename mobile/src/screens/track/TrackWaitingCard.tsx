import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { StyleSheet } from 'react-native';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { BodyText, HeadingText } from '../../components/ui/Text';
import type { BottomTabParamList } from '../../navigation/types';
import { useConnectionStore } from '../../store/connectionStore';
import { useSettingsStore } from '../../store/settingsStore';
import { colors, fontSizes, spacing } from '../../theme/tokens';
import { summarizeConnection } from '../../utils/connectionSummary';

/** Takes the followed card's place until there is a balloon to follow. */
export function TrackWaitingCard() {
  const navigation = useNavigation<NavigationProp<BottomTabParamList>>();
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const status = useConnectionStore((s) => s.status);
  const lastError = useConnectionStore((s) => s.lastError);

  const connection = summarizeConnection(serverUrl, status, lastError);
  const title = connection.tone === 'ok' ? 'Waiting for telemetry' : connection.label;
  const message =
    connection.tone === 'ok'
      ? 'Balloons appear on the map when the server hears from them.'
      : (connection.help ?? `Reaching ${serverUrl}`);

  return (
    <Card style={styles.card}>
      <HeadingText style={styles.title}>{title}</HeadingText>
      <BodyText style={styles.message}>{message}</BodyText>
      {!serverUrl && (
        <Button
          variant="primary"
          label="Open settings"
          style={styles.action}
          onPress={() => navigation.navigate('SettingsTab', { screen: 'Settings' })}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  title: { fontSize: fontSizes.lg },
  message: { fontSize: fontSizes.md, lineHeight: 21, color: colors.textMuted },
  action: { marginTop: spacing.md },
});
