import { Platform, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, fontSizes, radii } from '../../../theme/tokens';
import type { BalloonColour } from '../../../store/telemetryStore';
import { BALLOON_ASSETS, GROUND_GLYPH_SIZE, PARACHUTE_ASSETS, PAYLOAD_ASSETS, flightPhase } from './balloonAssets';
import { MarkerGlyph } from './MarkerGlyph';

// Wide enough for any callsign, so the label centres itself under the icon.
const LABEL_ANCHOR_WIDTH = 160;
const AIRBORNE_SIZE = { width: 30, height: 55 };

type Props = {
  label?: string;
  followed?: boolean;
  colour?: BalloonColour;
  altitudeM?: number;
  velV?: number;
  onImageLoad: () => void;
};

// Same balloon/parachute/payload glyphs as the desktop Cesium map (see
// cesium-map.js's upsertBalloonEntity 'track' billboard) — ascending shows the full
// balloon, descending swaps to a parachute, and landed (below PARACHUTE_MIN_ALT_M)
// shrinks to the small ground payload icon. The callsign label underneath is a
// mobile-specific addition: with several balloons/APRS chasers on screen at once,
// identical unlabeled icons are hard to tell apart.
export function BalloonMarker({ label, followed = false, colour = 'blue', altitudeM = 0, velV = 0, onImageLoad }: Props) {
  const phase = flightPhase(altitudeM, velV);
  const source =
    phase === 'landed' ? PAYLOAD_ASSETS[colour] : phase === 'descending' ? PARACHUTE_ASSETS[colour] : BALLOON_ASSETS[colour];
  const size = phase === 'landed' ? GROUND_GLYPH_SIZE : AIRBORNE_SIZE;

  // The marker is sized to the icon alone: the map centres it on the coordinate, and a
  // label in the layout would push the balloon off its real position.
  return (
    <View style={[size, Platform.OS === 'android' && styles.labelRoom]}>
      <MarkerGlyph source={source} size={size} onLoad={onImageLoad} />
      {label && (
        <View style={[styles.labelAnchor, { top: size.height + 1, left: (size.width - LABEL_ANCHOR_WIDTH) / 2 }]}>
          <View style={styles.label}>
            <Text style={[styles.labelText, followed && styles.labelTextFollowed]} maxFontSizeMultiplier={1.2} numberOfLines={1}>
              {label}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Android crops a marker to its layout, so there the label needs room inside it. The
  // room is even on all sides, which keeps the icon centred on the coordinate.
  labelRoom: { marginVertical: 28, marginHorizontal: (LABEL_ANCHOR_WIDTH - GROUND_GLYPH_SIZE.width) / 2 },
  labelAnchor: { position: 'absolute', width: LABEL_ANCHOR_WIDTH, alignItems: 'center' },
  label: {
    backgroundColor: colors.bgCard,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  labelText: { color: colors.text, fontFamily: fonts.mono, fontSize: fontSizes.xs },
  labelTextFollowed: { color: colors.accent },
});
