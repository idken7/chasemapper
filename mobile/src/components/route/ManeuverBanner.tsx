import { StyleSheet, View } from 'react-native';
import type { RouteStep } from '../../api/types';
import { colors, fontSizes, radii, spacing } from '../../theme/tokens';
import { formatStepDistance } from '../../utils/format';
import type { UnitSystem } from '../../utils/units';
import { Icon } from '../ui/Icon';
import { BodyText, HeadingText, MonoText } from '../ui/Text';
import { Touchable } from '../ui/Touchable';
import { maneuverAction, maneuverIcon, maneuverInstruction, type RouteProgress } from './maneuver';

type Props = {
  steps: RouteStep[];
  progress: RouteProgress;
  units: UnitSystem;
  stepsShown: boolean;
  onToggleSteps: () => void;
};

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The next turn, sized to be read at arm's length. Tapping it opens the step list. */
export function ManeuverBanner({ steps, progress, units, stepsShown, onToggleSteps }: Props) {
  const next = steps[progress.nextIndex];
  const following = steps.at(progress.nextIndex + 1);
  const distance = progress.arrived ? 'Arrived' : formatStepDistance(progress.distanceToNextM, units);
  const instruction = progress.arrived ? 'You are at the end of the route' : maneuverInstruction(next);

  return (
    <Touchable
      style={styles.banner}
      onPress={onToggleSteps}
      accessibilityLabel={`${distance}, ${instruction}`}
      accessibilityHint={stepsShown ? 'Hides the step list' : 'Shows the step list'}
      accessibilityState={{ expanded: stepsShown }}
    >
      <View style={styles.icon}>
        <Icon name={maneuverIcon(next)} color={colors.accentText} size={40} strokeWidth={2.4} />
      </View>
      <View style={styles.text}>
        <MonoText style={styles.distance} numberOfLines={1} adjustsFontSizeToFit>
          {distance}
        </MonoText>
        <HeadingText style={styles.instruction} numberOfLines={2}>
          {instruction}
        </HeadingText>
        {following && (
          <BodyText style={styles.following} numberOfLines={1}>
            Then {lowerFirst(maneuverAction(following))}
          </BodyText>
        )}
      </View>
      <Icon name={stepsShown ? 'chevronUp' : 'chevronDown'} color={colors.textMuted} size={20} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  icon: {
    width: 64,
    height: 64,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  distance: { fontSize: 38, lineHeight: 44, color: colors.white },
  instruction: { fontSize: fontSizes.xl, lineHeight: 25 },
  following: { marginTop: spacing.xs, fontSize: fontSizes.md, color: colors.textMuted },
});
