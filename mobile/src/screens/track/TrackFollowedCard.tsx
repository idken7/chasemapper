import { StyleSheet, View } from 'react-native';
import { Card } from '../../components/ui/Card';
import { Stat } from '../../components/ui/Stat';
import { BodyText, MonoText } from '../../components/ui/Text';
import { colors, fonts, fontSizes, spacing } from '../../theme/tokens';
import { formatAltitude, formatDistance, formatDurationS, formatVerticalRate } from '../../utils/format';
import { formatAge, isLive, packetAgeS } from '../../utils/telemetryAge';
import type { UnitSystem } from '../../utils/units';
import { useNow } from '../../utils/useNow';
import type { PayloadTelem } from '../../api/types';

const AGE_TICK_MS = 1000;

type Props = {
  telem: PayloadTelem;
  distanceM: number | null;
  timeToLandingS: number | null;
  units: UnitSystem;
};

// A rate of exactly zero is what a payload with a single packet reports, so it says nothing.
function flightStatus(telem: PayloadTelem): string | null {
  if (telem.time_to_landing === 'LANDED') return 'Landed';
  if (telem.vel_v === 0) return null;
  return telem.vel_v < 0 ? 'Descending' : 'Ascending';
}

export function TrackFollowedCard({ telem, distanceM, timeToLandingS, units }: Props) {
  const ageS = packetAgeS(telem, useNow(AGE_TICK_MS));
  const live = isLive(ageS);
  const status = flightStatus(telem);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <MonoText style={styles.callsign} numberOfLines={1}>
          {telem.callsign}
        </MonoText>
        {status && <BodyText style={styles.status}>{status}</BodyText>}
        <BodyText style={[styles.age, !live && styles.ageStale]}>
          {live ? `${formatAge(ageS)} ago` : `Last heard ${formatAge(ageS)} ago`}
        </BodyText>
      </View>
      <View style={styles.stats}>
        <Stat style={styles.stat} label="Altitude" value={formatAltitude(telem.position[2], units)} />
        <Stat style={styles.stat} label="Vertical rate" value={formatVerticalRate(telem.vel_v, units)} />
        <Stat style={styles.stat} label="Distance" value={distanceM === null ? null : formatDistance(distanceM, units)} />
        <Stat
          style={styles.stat}
          label="Landing in"
          value={timeToLandingS === null ? null : formatDurationS(timeToLandingS)}
          color={colors.telemetryBlue}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  // Wraps at large text sizes rather than squeezing out the callsign.
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  callsign: { flexShrink: 1, fontFamily: fonts.mono, fontSize: fontSizes.lg, color: colors.accent },
  status: { fontSize: fontSizes.sm },
  age: { marginLeft: 'auto', fontSize: fontSizes.sm, color: colors.textMuted },
  ageStale: { color: colors.warn },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  stat: { width: '50%' },
});
