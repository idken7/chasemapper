import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../../theme/tokens';

/** Keeps the status bar readable over map labels on full-bleed map screens. */
export function MapTopScrim() {
  const insets = useSafeAreaInsets();
  return (
    <Svg style={styles.scrim} width="100%" height={insets.top + 32} pointerEvents="none">
      <Defs>
        <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={0.94} />
          <Stop offset="0.6" stopColor={colors.bg} stopOpacity={0.8} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#scrim)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0 },
});
