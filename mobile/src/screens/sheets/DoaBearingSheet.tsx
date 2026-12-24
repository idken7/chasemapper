import { StyleSheet, View } from 'react-native';
import { DoaCompass } from '../../components/doa/DoaCompass';
import { SheetLayout } from '../../components/sheets/SheetLayout';
import { Stat } from '../../components/ui/Stat';
import { BodyText, MonoText } from '../../components/ui/Text';
import { doaColorForIndex, getActiveBearings, useBearingStore } from '../../store/bearingStore';
import { colors, fontSizes, radii, spacing } from '../../theme/tokens';
import { useNow } from '../../utils/useNow';

const formatBearing = (degrees: number) => `${Math.round(degrees)}°`;

// M11 — DOA panel expanded sheet.
export function DoaBearingSheet() {
  const bySource = useBearingStore((s) => s.bySource);
  const active = getActiveBearings(bySource, useNow(5000) / 1000);
  const latest = active.at(0);
  // By name, so sources keep their colour and place however their reports interleave.
  const sources = [...active].sort((a, b) => a.source.localeCompare(b.source));

  return (
    <SheetLayout
      title="DOA bearing"
      subtitle={latest ? `Latest from ${latest.source}` : 'No bearings in the last 2 minutes'}
    >
      <View style={styles.compass}>
        <DoaCompass
          sources={sources.map((b, i) => ({ key: b.source, color: doaColorForIndex(i), bearingDeg: b.true_bearing }))}
          size={220}
        />
      </View>

      {latest ? (
        <View style={styles.stats}>
          <Stat label="Bearing" value={formatBearing(latest.true_bearing)} color={colors.accent} style={styles.stat} />
          <Stat label="Confidence" value={`${latest.confidence.toFixed(0)}%`} style={styles.stat} />
          <Stat label="Power" value={`${latest.power.toFixed(0)}\u00a0dBm`} style={styles.stat} />
        </View>
      ) : (
        <BodyText style={styles.empty}>Bearings appear here as soon as a direction finder reports one.</BodyText>
      )}

      {sources.length > 1 && (
        <View>
          {sources.map((b, i) => (
            <View key={b.source} style={styles.source}>
              <View style={[styles.swatch, { backgroundColor: doaColorForIndex(i) }]} />
              <BodyText style={styles.sourceName} numberOfLines={1}>
                {b.source}
              </BodyText>
              <MonoText style={styles.sourceBearing}>{formatBearing(b.true_bearing)}</MonoText>
            </View>
          ))}
        </View>
      )}
    </SheetLayout>
  );
}

const styles = StyleSheet.create({
  compass: { alignItems: 'center' },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1 },
  empty: { fontSize: fontSizes.md, color: colors.textMuted, textAlign: 'center' },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 36 },
  swatch: { width: 10, height: 10, borderRadius: radii.pill },
  sourceName: { flex: 1, fontSize: fontSizes.md },
  sourceBearing: { fontSize: fontSizes.md },
});
