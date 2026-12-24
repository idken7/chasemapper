import { StyleSheet, View } from 'react-native';
import { BodyText } from '../../components/ui/Text';
import type { PayloadTelem } from '../../api/types';
import { colors, fontSizes, radii, spacing } from '../../theme/tokens';
import { formatAge, isLive, packetAgeS } from '../../utils/telemetryAge';

type Props = { telem: PayloadTelem | undefined; now: number; refreshing: boolean };

/** Filled dot while packets are arriving, hollow once they stop. Old data isn't an error. */
export function FreshnessLabel({ telem, now, refreshing }: Props) {
  const ageS = telem ? packetAgeS(telem, now) : null;
  const live = ageS !== null && isLive(ageS);

  let text = 'Waiting for first packet';
  if (refreshing) text = 'Refreshing…';
  else if (ageS !== null) text = live ? `Live, ${formatAge(ageS)} ago` : `Last heard ${formatAge(ageS)} ago`;

  return (
    <View style={styles.row}>
      <View style={[styles.dot, live && styles.dotLive]} />
      <BodyText style={styles.text}>{text}</BodyText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radii.pill, borderWidth: 1.5, borderColor: colors.textFaint },
  dotLive: { backgroundColor: colors.trackBlue, borderColor: colors.trackBlue },
  text: { flexShrink: 1, fontSize: fontSizes.sm, color: colors.textMuted },
});
