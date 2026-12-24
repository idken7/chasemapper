import { StyleSheet, View } from 'react-native';
import { Icon } from '../../components/ui/Icon';
import { MonoText } from '../../components/ui/Text';
import { Touchable } from '../../components/ui/Touchable';
import type { PayloadTelem } from '../../api/types';
import { colors, fonts, fontSizes, layout, spacing } from '../../theme/tokens';
import { formatAltitude, formatDistance } from '../../utils/format';
import { calculateLookAngles, type GeoPoint } from '../../utils/lookAngles';
import type { UnitSystem } from '../../utils/units';
import { toGeoPoint } from '../../components/map/coordinates';
import { FollowButton } from './FollowButton';
import { FreshnessLabel } from './FreshnessLabel';

type Props = {
  callsign: string;
  telem: PayloadTelem | undefined;
  referencePosition: GeoPoint | null;
  units: UnitSystem;
  now: number;
  refreshing: boolean;
  last: boolean;
  onOpen: () => void;
};

export function AprsRow({ callsign, telem, referencePosition, units, now, refreshing, last, onOpen }: Props) {
  const readings: string[] = [];
  if (telem) {
    readings.push(formatAltitude(telem.position[2], units));
    if (referencePosition) {
      const { range } = calculateLookAngles(referencePosition, toGeoPoint(telem.position));
      readings.push(`${formatDistance(range, units)} away`);
    }
  }

  return (
    <View style={[styles.row, !last && styles.separator]}>
      <Touchable style={styles.main} onPress={onOpen} accessibilityHint="Opens details">
        <MonoText style={styles.callsign} numberOfLines={1}>
          {callsign}
        </MonoText>
        {readings.length > 0 && <MonoText style={styles.readings}>{readings.join(' · ')}</MonoText>}
        <FreshnessLabel telem={telem} now={now} refreshing={refreshing} />
      </Touchable>
      <FollowButton callsign={callsign} />
      {/* Same action as the row body, so assistive tech skips this copy. */}
      <Touchable
        style={styles.chevron}
        onPress={onOpen}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Icon name="chevronRight" color={colors.textFaint} />
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg },
  separator: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  main: { flex: 1, paddingVertical: spacing.md, paddingRight: spacing.sm, gap: spacing.xs },
  callsign: { fontFamily: fonts.mono, fontSize: fontSizes.lg },
  readings: { fontSize: fontSizes.sm },
  chevron: { width: layout.minTouchTarget, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
});
