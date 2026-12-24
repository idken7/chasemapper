import { StyleSheet, View } from 'react-native';
import { MapPill } from '../../components/map/MapPill';
import { BodyText } from '../../components/ui/Text';
import { useConnectionStore, type ConnectionStatus } from '../../store/connectionStore';
import { colors, fontSizes } from '../../theme/tokens';
import { isKeyRefused } from '../../utils/connectionSummary';

const KEY_REFUSED = { label: 'API key refused', dot: colors.danger };

// Retries alternate between 'error' and 'reconnecting', so both read the same.
const STATUS: Record<ConnectionStatus, { label: string; dot: string }> = {
  connected: { label: 'Live', dot: colors.trackBlue },
  connecting: { label: 'Connecting', dot: colors.warn },
  reconnecting: { label: 'Reconnecting', dot: colors.warn },
  error: { label: 'Reconnecting', dot: colors.warn },
  disconnected: { label: 'Offline', dot: colors.danger },
};

export function ConnectionPill() {
  const { label, dot } = useConnectionStore((s) => (isKeyRefused(s.status, s.lastError) ? KEY_REFUSED : STATUS[s.status]));
  return (
    <MapPill accessibilityLabel={`Server connection: ${label}`}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <BodyText style={styles.label}>{label}</BodyText>
    </MapPill>
  );
}

const styles = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: fontSizes.sm },
});
