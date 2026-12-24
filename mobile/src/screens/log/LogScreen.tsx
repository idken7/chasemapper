import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { BodyText } from '../../components/ui/Text';
import { Touchable } from '../../components/ui/Touchable';
import { useLogStore } from '../../store/logStore';
import { colors, fontSizes, layout, radii, spacing } from '../../theme/tokens';
import { LEVEL_COLOR, LEVEL_LABEL, LEVELS } from './levels';
import { normalizeLevel, type Level } from './logEntry';
import { LogRow } from './LogRow';

function LevelToggle({ level, on, onToggle }: { level: Level; on: boolean; onToggle: () => void }) {
  return (
    <Touchable
      style={[styles.toggle, on && styles.toggleOn]}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${LEVEL_LABEL[level]} messages`}
    >
      {on && <Icon name="check" color={LEVEL_COLOR[level]} size={14} strokeWidth={2.4} />}
      <BodyText style={[styles.toggleLabel, on && styles.toggleLabelOn]}>{LEVEL_LABEL[level]}</BodyText>
    </Touchable>
  );
}

export function LogScreen() {
  const entries = useLogStore((s) => s.entries);
  const [shownLevels, setShownLevels] = useState<readonly Level[]>(LEVELS);

  const toggleLevel = (level: Level) =>
    setShownLevels((shown) => (shown.includes(level) ? shown.filter((l) => l !== level) : [...shown, level]));

  const visible = useMemo(
    () => entries.filter((entry) => shownLevels.includes(normalizeLevel(entry.level))),
    [entries, shownLevels]
  );

  return (
    <ScreenContainer>
      <ScreenHeader title="Log" />
      <View style={styles.toggles}>
        {LEVELS.map((level) => (
          <LevelToggle key={level} level={level} on={shownLevels.includes(level)} onToggle={() => toggleLevel(level)} />
        ))}
      </View>
      <FlatList
        data={visible}
        keyExtractor={(entry) => String(entry.id)}
        renderItem={({ item }) => <LogRow entry={item} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          entries.length === 0 ? (
            <EmptyState icon="log" title="No messages yet" message="Server activity appears here while you’re connected." />
          ) : (
            <EmptyState icon="log" title="Nothing to show" message="No messages match the levels turned on above.">
              <Button label="Show all levels" onPress={() => setShownLevels(LEVELS)} />
            </EmptyState>
          )
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  toggles: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  toggle: {
    flex: 1,
    minHeight: layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toggleOn: { backgroundColor: colors.bgControl, borderColor: 'transparent' },
  toggleLabel: { fontSize: fontSizes.sm, color: colors.textFaint },
  toggleLabelOn: { color: colors.text },
  list: { paddingBottom: spacing.xl },
});
