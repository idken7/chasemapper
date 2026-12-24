import { StyleSheet } from 'react-native';
import { Icon } from '../../components/ui/Icon';
import { BodyText } from '../../components/ui/Text';
import { Touchable } from '../../components/ui/Touchable';
import { useTelemetryStore } from '../../store/telemetryStore';
import { colors, fontSizes, layout, radii, spacing } from '../../theme/tokens';

/** Toggles whether the map follows this callsign. */
export function FollowButton({ callsign }: { callsign: string }) {
  const isFollowed = useTelemetryStore((s) => s.followedCallsign === callsign);
  const setFollowedCallsign = useTelemetryStore((s) => s.setFollowedCallsign);
  const tint = isFollowed ? colors.accent : colors.text;

  return (
    <Touchable
      style={[styles.button, isFollowed && styles.followed]}
      onPress={() => setFollowedCallsign(isFollowed ? null : callsign)}
      accessibilityLabel={isFollowed ? `Stop following ${callsign}` : `Follow ${callsign}`}
      accessibilityState={{ selected: isFollowed }}
    >
      <Icon name={isFollowed ? 'check' : 'follow'} color={tint} />
      <BodyText style={[styles.label, { color: tint }]}>{isFollowed ? 'Following' : 'Follow'}</BodyText>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.bgControl,
  },
  followed: { backgroundColor: colors.accentDim },
  label: { fontSize: fontSizes.sm },
});
