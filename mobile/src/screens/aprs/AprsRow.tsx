import { useEffect, useState } from 'react';
import { Touchable } from '../../components/ui/Touchable';
import { StyleSheet, View } from 'react-native';
import { Icon } from '../../components/ui/Icon';
import { MonoText, BodyText } from '../../components/ui/Text';
import { colors, radii, spacing } from '../../theme/tokens';
import { calculateLookAngles } from '../../utils/lookAngles';
import { formatDistance } from '../../utils/format';
import type { UnitSystem } from '../../utils/units';
import type { BalloonTrack } from '../../store/telemetryStore';
import type { GeoPoint } from '../../utils/lookAngles';

type Props = {
  callsign: string;
  track: BalloonTrack | undefined;
  referencePosition: GeoPoint | null;
  units: UnitSystem;
  isFollowed: boolean;
  isRefreshing: boolean;
  onPress: () => void;
  onFollow: () => void;
  onSettings: () => void;
  onRefresh: () => void;
  onRemove: () => void;
};

const STALE_THRESHOLD_S = 60;
const VERY_STALE_THRESHOLD_S = 240;

// M3's four dot states: the followed row is always maize; otherwise fresh/stale/
// very-stale (faded), matching desktop's getBearingLineColour-adjacent freshness
// tiers rather than mobile's earlier 3-color scheme.
function freshnessColor(telem: BalloonTrack['telem'] | undefined, isFollowed: boolean): string {
  if (isFollowed) return colors.accent;
  if (!telem) return colors.danger;
  const ageS = Date.now() / 1000 - telem.server_time;
  if (ageS <= STALE_THRESHOLD_S) return colors.trackBlue;
  if (ageS <= VERY_STALE_THRESHOLD_S) return '#d0d4dc';
  return colors.danger;
}

function agoLabel(telem: BalloonTrack['telem'] | undefined): string {
  if (!telem) return '—';
  const ageS = Math.round(Date.now() / 1000 - telem.server_time);
  if (ageS < 60) return `${ageS}s`;
  if (ageS < 3600) return `${Math.round(ageS / 60)}m`;
  return `${Math.round(ageS / 3600)}h`;
}

export function AprsRow({
  callsign,
  track,
  referencePosition,
  units,
  isFollowed,
  isRefreshing,
  onPress,
  onFollow,
}: Props) {
  // Freshness/ago are derived from `Date.now()` at render time, so without a tick
  // they'd only refresh when the store itself changes (e.g. this callsign's own next
  // packet) and would otherwise sit frozen on-screen even as the real elapsed time
  // keeps growing.
  const [, forceTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => forceTick((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, []);

  const telem = track?.telem;
  const lookAngles =
    telem && referencePosition
      ? calculateLookAngles(referencePosition, { lat: telem.position[0], lon: telem.position[1], alt: telem.position[2] })
      : null;

  if (!isFollowed) {
    return (
      <View style={styles.plainRow}>
        <Touchable style={styles.plainRowMain} onPress={onPress}>
          <View style={[styles.dot, { backgroundColor: freshnessColor(telem, false) }]} />
          <BodyText style={styles.plainCallsign}>{callsign}</BodyText>
          <MonoText style={styles.plainAgo}>{isRefreshing ? '…' : agoLabel(telem)}</MonoText>
        </Touchable>
        <Touchable style={styles.followButton} onPress={onFollow} hitSlop={8} accessibilityLabel={`Follow ${callsign}`}>
          <Icon name="arrowRight" color={colors.text} />
        </Touchable>
      </View>
    );
  }

  const detailBits = [
    isRefreshing ? 'refreshing…' : `${agoLabel(telem)} ago`,
    telem ? `alt ${telem.position[2].toFixed(0)}m` : null,
    lookAngles ? `${formatDistance(lookAngles.range, units)} away` : null,
  ].filter(Boolean);

  return (
    <Touchable style={styles.followedRow} onPress={onPress}>
      <View style={styles.followedHeader}>
        <View style={styles.followedHeaderLeft}>
          <View style={[styles.dot, { backgroundColor: colors.accent }]} />
          <BodyText style={styles.followedCallsign}>{callsign}</BodyText>
        </View>
        <View style={styles.followedIcons}>
          <Touchable style={styles.followedIconAccent} onPress={onFollow} hitSlop={6} accessibilityLabel={`Stop following ${callsign}`}>
            <Icon name="arrowRight" color={colors.accentText} />
          </Touchable>
          <Touchable style={styles.followedIcon} onPress={onPress} hitSlop={6} accessibilityLabel={`${callsign} details`}>
            <Icon name="more" color={colors.text} />
          </Touchable>
        </View>
      </View>
      <MonoText style={styles.followedDetail}>{detailBits.join(' · ')}</MonoText>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  plainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: radii.md,
  },
  plainRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
  },
  plainCallsign: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  plainAgo: {
    fontSize: 12,
    color: colors.textFaint,
  },
  followButton: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  followedRow: {
    borderRadius: radii.lg,
    backgroundColor: 'rgba(255,203,5,0.09)',
    borderWidth: 1,
    borderColor: colors.borderAccent,
    padding: spacing.md,
    marginBottom: spacing.xs,
  },
  followedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  followedHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  followedCallsign: {
    fontSize: 15,
    fontWeight: '700',
  },
  followedIcons: {
    flexDirection: 'row',
    gap: 5,
  },
  followedIconAccent: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followedIcon: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  followedDetail: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
