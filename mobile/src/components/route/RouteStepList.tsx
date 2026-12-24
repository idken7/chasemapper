import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import type { RouteStep } from '../../api/types';
import { colors, fontSizes, layout, radii, spacing } from '../../theme/tokens';
import { formatStepDistance } from '../../utils/format';
import type { UnitSystem } from '../../utils/units';
import { Icon } from '../ui/Icon';
import { BodyText, MonoText } from '../ui/Text';
import { Touchable } from '../ui/Touchable';
import { maneuverIcon, maneuverInstruction, type RouteProgress } from './maneuver';

type Props = {
  steps: RouteStep[];
  progress: RouteProgress;
  units: UnitSystem;
};

/** Every step, each with how far to drive before making it. */
export function RouteStepList({ steps, progress, units }: Props) {
  const [showPassed, setShowPassed] = useState(false);
  const { nextIndex, distanceToNextM } = progress;
  const firstShown = showPassed ? 0 : nextIndex;

  const renderStep = (step: RouteStep, index: number) => {
    const isNext = index === nextIndex;
    const tint = isNext ? colors.accent : index < nextIndex ? colors.textFaint : colors.text;
    const driveM = isNext ? distanceToNextM : steps[index - 1]?.distance_m;
    return (
      <View style={[styles.row, isNext && styles.rowNext]}>
        <Icon name={maneuverIcon(step)} color={tint} size={22} strokeWidth={2} />
        <BodyText style={[styles.instruction, { color: isNext ? colors.white : tint }]} numberOfLines={2}>
          {maneuverInstruction(step)}
        </BodyText>
        {driveM !== undefined && (
          <MonoText style={[styles.distance, { color: tint }]}>{formatStepDistance(driveM, units)}</MonoText>
        )}
      </View>
    );
  };

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={steps.slice(firstShown)}
      keyExtractor={(_, offset) => String(firstShown + offset)}
      renderItem={({ item, index: offset }) => renderStep(item, firstShown + offset)}
      ListHeaderComponent={
        nextIndex > 0 ? (
          <Touchable
            style={styles.row}
            onPress={() => setShowPassed((shown) => !shown)}
            accessibilityState={{ expanded: showPassed }}
          >
            <BodyText style={[styles.instruction, styles.muted]}>
              {nextIndex} {nextIndex === 1 ? 'step' : 'steps'} done
            </BodyText>
            <Icon name={showPassed ? 'chevronUp' : 'chevronDown'} color={colors.textMuted} size={18} />
          </Touchable>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { gap: spacing.xs },
  row: {
    minHeight: layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  rowNext: { backgroundColor: colors.accentDim },
  instruction: { flex: 1, fontSize: fontSizes.md },
  muted: { color: colors.textMuted },
  distance: { fontSize: fontSizes.md, textAlign: 'right' },
});
