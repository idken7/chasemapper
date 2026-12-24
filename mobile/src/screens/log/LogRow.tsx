import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MonoText } from '../../components/ui/Text';
import { Touchable } from '../../components/ui/Touchable';
import type { LogEntry } from '../../store/logStore';
import { colors, fonts, fontSizes, layout, spacing } from '../../theme/tokens';
import { formatLogTime, normalizeLevel, splitParams } from './logEntry';
import { LEVEL_COLOR, LEVEL_LABEL } from './levels';

export const LogRow = memo(function LogRow({ entry }: { entry: LogEntry }) {
  const [expanded, setExpanded] = useState(false);
  const level = normalizeLevel(entry.level);
  const { text, params } = splitParams(entry.msg);

  const content = (
    <>
      <MonoText style={styles.time}>{formatLogTime(entry.timestamp)}</MonoText>
      <View style={styles.body}>
        <MonoText style={[styles.message, level === 'debug' && styles.quiet]}>
          {/* Info is the norm; naming only the others makes them stand out without colour. */}
          {level !== 'info' && (
            <MonoText style={[styles.level, { color: LEVEL_COLOR[level] }]}>{LEVEL_LABEL[level]} </MonoText>
          )}
          {text}
        </MonoText>
        {params && (
          <MonoText style={styles.params} numberOfLines={expanded ? undefined : 1}>
            {params}
          </MonoText>
        )}
      </View>
    </>
  );

  return params ? (
    <Touchable
      style={styles.row}
      onPress={() => setExpanded((open) => !open)}
      accessibilityState={{ expanded }}
      accessibilityHint={expanded ? 'Collapses the parameters' : 'Shows all parameters'}
    >
      {content}
    </Touchable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  time: { fontSize: fontSizes.xs, lineHeight: 19, color: colors.textFaint },
  body: { flex: 1, gap: 2 },
  message: { fontSize: fontSizes.sm, lineHeight: 19 },
  quiet: { color: colors.textMuted },
  level: { fontFamily: fonts.mono },
  params: { fontSize: fontSizes.xs, lineHeight: 16, color: colors.textFaint },
});
