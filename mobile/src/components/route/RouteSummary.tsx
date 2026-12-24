import { StyleSheet, View } from 'react-native';
import type { PayloadTelem } from '../../api/types';
import { colors, fontSizes, spacing } from '../../theme/tokens';
import { formatAltitude, formatDistance, formatDurationS, formatVerticalRate } from '../../utils/format';
import type { UnitSystem } from '../../utils/units';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Stat } from '../ui/Stat';
import { MonoText } from '../ui/Text';

type Props = {
  callsign: string | null;
  telem: Pick<PayloadTelem, 'position' | 'vel_v'> | null;
  distanceM: number;
  driveS: number | null;
  landingS: number | null;
  units: UnitSystem;
  onStop: () => void;
};

export function RouteSummary({ callsign, telem, distanceM, driveS, landingS, units, onStop }: Props) {
  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.target}>
          <MonoText style={styles.callsign} numberOfLines={1}>
            {callsign ?? 'Balloon'}
          </MonoText>
          {telem && (
            <MonoText style={styles.telemetry} numberOfLines={1} adjustsFontSizeToFit>
              {formatAltitude(telem.position[2], units)}, {formatVerticalRate(telem.vel_v, units)}
            </MonoText>
          )}
        </View>
        <Button label="Stop" variant="danger" onPress={onStop} accessibilityHint="Ends this route" />
      </View>
      <View style={styles.stats}>
        <Stat label="Distance" value={formatDistance(distanceM, units)} style={styles.stat} />
        <Stat
          label="Drive"
          value={driveS === null ? null : formatDurationS(driveS)}
          color={colors.telemetryBlue}
          style={styles.stat}
        />
        <Stat
          label="Lands in"
          value={landingS === null ? null : formatDurationS(landingS)}
          color={colors.accent}
          style={styles.stat}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  target: { flex: 1, gap: 2 },
  callsign: { fontSize: fontSizes.lg, color: colors.accent },
  telemetry: { fontSize: fontSizes.sm, color: colors.textMuted },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1 },
});
