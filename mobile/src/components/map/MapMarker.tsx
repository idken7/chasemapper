import { memo, useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Callout, Marker, type LatLng, type MapMarker as NativeMarker } from 'react-native-maps';
import type { BalloonColour } from '../../store/telemetryStore';
import { colors, fonts, fontSizes, radii, spacing } from '../../theme/tokens';
import { BalloonMarker } from './markers/BalloonMarker';
import { BURST_ASSET, GROUND_GLYPH_SIZE, TARGET_ASSETS } from './markers/balloonAssets';
import { CarMarker } from './markers/CarMarker';
import { MarkerGlyph } from './markers/MarkerGlyph';

export interface MapMarkerDescriptor {
  id: string;
  coordinate: LatLng;
  kind: 'balloon' | 'ownCar' | 'chaser' | 'landing' | 'burst';
  headingDeg?: number | null;
  onPress?: () => void;
  // Balloon-only: a persistent label under the icon, so multiple tracked balloons
  // are distinguishable at a glance.
  label?: string;
  // Balloon-only: the followed balloon's label is maize, every other one neutral.
  followed?: boolean;
  // Detail revealed by a tap.
  callout?: { title: string; subtitle: string };
  // balloon/landing-only: which of the desktop's 3 rotating icon colours this
  // callsign was assigned (see telemetryStore's nextColour()).
  colour?: BalloonColour;
  // balloon-only: picks the ascending/descending/landed glyph, matching the
  // desktop Cesium map's balloon/parachute/payload billboard switch.
  altitudeM?: number;
  velV?: number;
}

// Every marker is centred on its coordinate. Apple Maps does that by itself and ignores
// this; Google Maps would otherwise stand the marker on its bottom edge.
const CENTER = { x: 0.5, y: 0.5 };

function renderContent(marker: MapMarkerDescriptor, onImageLoad: () => void) {
  switch (marker.kind) {
    case 'balloon':
      return (
        <BalloonMarker
          label={marker.label}
          followed={marker.followed}
          colour={marker.colour}
          altitudeM={marker.altitudeM}
          velV={marker.velV}
          onImageLoad={onImageLoad}
        />
      );
    case 'ownCar':
      return <CarMarker color={colors.trackBlue} headingDeg={marker.headingDeg} />;
    case 'chaser':
      return <CarMarker color={colors.chaserOther} headingDeg={marker.headingDeg} />;
    case 'landing':
      return <MarkerGlyph source={TARGET_ASSETS[marker.colour ?? 'blue']} size={GROUND_GLYPH_SIZE} onLoad={onImageLoad} />;
    case 'burst':
      return <MarkerGlyph source={BURST_ASSET} size={GROUND_GLYPH_SIZE} onLoad={onImageLoad} />;
  }
}

// Balloons stay above the burst and landing points predicted for them.
function stackingOrder({ kind, followed }: MapMarkerDescriptor): number {
  if (kind !== 'balloon') return 0;
  return followed ? 2 : 1;
}

export const MapMarker = memo(function MapMarker({ marker }: { marker: MapMarkerDescriptor }) {
  const { coordinate, onPress, callout } = marker;
  const ref = useRef<NativeMarker>(null);

  // Google Maps on Android shows a snapshot of the marker's views. Retaking it only when
  // they change is far cheaper than `tracksViewChanges`, which retakes it continuously.
  const redraw = useCallback(() => {
    if (Platform.OS === 'android') ref.current?.redraw();
  }, []);
  useEffect(redraw, [marker, redraw]);

  return (
    <Marker
      ref={ref}
      coordinate={coordinate}
      anchor={CENTER}
      onPress={onPress}
      // MapKit can open the callout without reporting a press, so selecting counts as one.
      onSelect={onPress}
      tracksViewChanges={false}
      zIndex={stackingOrder(marker)}
    >
      {renderContent(marker, redraw)}
      {callout && (
        <Callout tooltip>
          <View style={styles.callout}>
            <Text style={styles.title}>{callout.title}</Text>
            <Text style={styles.subtitle}>{callout.subtitle}</Text>
          </View>
        </Callout>
      )}
    </Marker>
  );
});

const styles = StyleSheet.create({
  callout: {
    minWidth: 150,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.xs,
  },
  title: { color: colors.text, fontFamily: fonts.mono, fontSize: fontSizes.sm },
  subtitle: { color: colors.textMuted, fontFamily: fonts.monoMedium, fontSize: fontSizes.xs },
});
