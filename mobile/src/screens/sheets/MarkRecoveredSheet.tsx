import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { formatLatLon } from '../../components/map/coordinates';
import { SheetField, SheetInput } from '../../components/sheets/SheetField';
import { SheetLayout } from '../../components/sheets/SheetLayout';
import { useSheet } from '../../components/sheets/SimpleSheet';
import { Button } from '../../components/ui/Button';
import { ListRow } from '../../components/ui/ListRow';
import { MonoText } from '../../components/ui/Text';
import { useConnectionStore } from '../../store/connectionStore';
import { useTelemetryStore } from '../../store/telemetryStore';
import { useSettingsStore } from '../../store/settingsStore';
import { emitMarkRecovered } from '../../api/socket';
import { colors, fontSizes, spacing } from '../../theme/tokens';
import type { LatLonAlt } from '../../api/types';
import { getDevicePosition } from '../../location/devicePosition';
import { NOT_CONNECTED } from './messages';

type Props = {
  callsign: string;
  onDone: () => void;
};

// M8 — sheet, mark recovered.
export function MarkRecoveredSheet({ callsign, onDone }: Props) {
  const lastPosition = useTelemetryStore((s) => s.balloons[callsign]?.telem.position);
  const chaserName = useSettingsStore((s) => s.chaserName);
  const connected = useConnectionStore((s) => s.status === 'connected');
  const { setUnsaved } = useSheet();

  const [recovered, setRecovered] = useState(true);
  // Starts at the balloon's last position and stays put while the form is open.
  const [position, setPosition] = useState<LatLonAlt | null>(lastPosition ?? null);
  const [notes, setNotes] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasNotes = notes.trim() !== '';
  useEffect(() => {
    setUnsaved(hasNotes ? 'your notes' : null);
    return () => setUnsaved(null);
  }, [hasNotes, setUnsaved]);

  const fillMyPosition = async () => {
    setLocating(true);
    setLocationError(null);
    try {
      const { latitude, longitude, altitude } = await getDevicePosition();
      setPosition([latitude, longitude, altitude ?? 0]);
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : String(err));
    } finally {
      setLocating(false);
    }
  };

  const handleConfirm = () => {
    if (!position) return setError('Add a position first');
    if (!connected) return setError(NOT_CONNECTED);
    emitMarkRecovered({
      payload_call: callsign,
      my_call: chaserName || 'unknown',
      last_pos: position,
      message: notes,
      recovered,
    });
    onDone();
  };

  return (
    <SheetLayout
      title="Mark recovered"
      subtitle={callsign}
      error={error}
      action={{ label: recovered ? 'Confirm recovery' : 'Report not recovered', onPress: handleConfirm }}
    >
      <ListRow label="Recovery successful" last>
        <Switch
          value={recovered}
          onValueChange={setRecovered}
          trackColor={{ true: colors.accent }}
          accessibilityLabel="Recovery successful"
        />
      </ListRow>

      <SheetField label="Position" error={locationError}>
        <View style={styles.positionRow}>
          <MonoText style={styles.position} numberOfLines={1} adjustsFontSizeToFit>
            {position ? formatLatLon(position) : 'Unknown'}
          </MonoText>
          <Button label="Use mine" icon="follow" onPress={fillMyPosition} busy={locating} />
        </View>
      </SheetField>

      <SheetInput
        label="Notes"
        prose
        multiline
        value={notes}
        onChangeText={setNotes}
        placeholder="Landed in open field, easy access from Rd 12"
      />
    </SheetLayout>
  );
}

const styles = StyleSheet.create({
  positionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  position: { flex: 1, fontSize: fontSizes.md },
});
