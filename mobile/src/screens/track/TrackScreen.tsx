import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChaseMap, type MapPolylineDescriptor } from '../../components/map/ChaseMap';
import { MAP_PILL_HEIGHT, MapPill } from '../../components/map/MapPill';
import { MapTopScrim } from '../../components/map/MapTopScrim';
import { toGeoPoint } from '../../components/map/coordinates';
import { useCarPosition } from '../../components/map/useCarPosition';
import { DoaCollapsedBadge } from '../../components/doa/DoaCollapsedBadge';
import { Icon } from '../../components/ui/Icon';
import { Rise } from '../../components/ui/Rise';
import { BodyText } from '../../components/ui/Text';
import { ConnectionPill } from './ConnectionPill';
import { TrackFollowedCard } from './TrackFollowedCard';
import { TrackWaitingCard } from './TrackWaitingCard';
import { buildFlightLines, buildMarkers } from './trackMapLayers';
import { useChaseCamera, type ChasePart } from './useChaseCamera';
import { useTelemetryStore } from '../../store/telemetryStore';
import { useSettingsStore } from '../../store/settingsStore';
import { selectedAlternative, useRouteStore } from '../../store/routeStore';
import { useMobileStatePolling } from '../../api/useMobileState';
import { calculateLookAngles } from '../../utils/lookAngles';
import { colors, fontSizes, spacing } from '../../theme/tokens';

export function TrackScreen() {
  useMobileStatePolling();

  const insets = useSafeAreaInsets();
  const units = useSettingsStore((s) => s.units);
  const balloons = useTelemetryStore((s) => s.balloons);
  const target = useTelemetryStore((s) => s.target);
  const primaryCar = useTelemetryStore((s) => s.primaryCar);
  const ownCar = useTelemetryStore((s) => s.ownCar);
  const otherCars = useTelemetryStore((s) => s.otherCars);
  const manuallyFollowed = useTelemetryStore((s) => s.followedCallsign);
  const setFollowedCallsign = useTelemetryStore((s) => s.setFollowedCallsign);
  const route = useRouteStore((s) => s.route);
  const alternative = useRouteStore(selectedAlternative);
  const [cardHeight, setCardHeight] = useState(0);

  const followedCallsign = manuallyFollowed ?? target?.callsign ?? Object.keys(balloons)[0] ?? null;
  const followedTrack = followedCallsign ? balloons[followedCallsign] : undefined;
  const followedTelem = followedTrack?.telem ?? (followedCallsign === target?.callsign ? target?.telemetry : null) ?? null;

  const carPosition = useCarPosition();

  const distanceM =
    carPosition && followedTelem
      ? calculateLookAngles(toGeoPoint(carPosition), toGeoPoint(followedTelem.position)).range
      : null;

  const timeToLandingS = followedCallsign === target?.callsign ? (target?.time_to_landing_s ?? null) : null;

  const markers = useMemo(
    () => buildMarkers({ balloons, followedCallsign, ownCar, primaryCar, otherCars, units, onFollow: setFollowedCallsign }),
    [balloons, followedCallsign, ownCar, primaryCar, otherCars, units, setFollowedCallsign]
  );

  // The drive-to-recover route also shows here, not only on the Route tab: it is what
  // gets a chaser to the payload, while the predicted line is only a wind-drift forecast.
  const routeLines = useMemo<MapPolylineDescriptor[]>(() => {
    const coordinates = (alternative?.feature ?? route?.geojson)?.geometry.coordinates ?? [];
    if (coordinates.length < 2) return [];
    return [
      {
        id: 'active-route',
        kind: 'route',
        coordinates: coordinates.map(([longitude, latitude]) => ({ latitude, longitude })),
      },
    ];
  }, [route, alternative]);

  const flightLines = useMemo(() => buildFlightLines(balloons, followedCallsign), [balloons, followedCallsign]);
  const polylines = useMemo(() => [...flightLines, ...routeLines], [flightLines, routeLines]);

  const chaseParts: ChasePart[] = [];
  if (followedCallsign && followedTelem) chaseParts.push({ name: followedCallsign, position: followedTelem.position });
  if (followedTrack?.predLanding) chaseParts.push({ name: 'landing', position: followedTrack.predLanding });
  if (carPosition) chaseParts.push({ name: 'car', position: carPosition });
  for (const { telem } of Object.values(balloons)) {
    if (telem.callsign !== followedCallsign) chaseParts.push({ name: telem.callsign, position: telem.position });
  }

  const mapPadding = {
    top: insets.top + spacing.xs + MAP_PILL_HEIGHT,
    right: 0,
    bottom: cardHeight + spacing.md,
    left: 0,
  };
  const { mapRef, onMapReady, onPanDrag, recenter } = useChaseCamera({ parts: chaseParts, mapPadding });

  return (
    <View style={styles.container}>
      <ChaseMap
        ref={mapRef}
        markers={markers}
        polylines={polylines}
        onMapReady={onMapReady}
        onPanDrag={onPanDrag}
        mapPadding={mapPadding}
      />
      <MapTopScrim />
      <View style={[styles.pillRow, { top: insets.top + spacing.xs }]} pointerEvents="box-none">
        <ConnectionPill />
        <DoaCollapsedBadge />
      </View>
      <View style={styles.panel} pointerEvents="box-none">
        {chaseParts.length > 0 && (
          <View style={styles.recenter}>
            <MapPill onPress={recenter} accessibilityLabel="Recenter map on the chase">
              <Icon name="corners" color={colors.text} />
              <BodyText style={styles.recenterLabel}>Recenter</BodyText>
            </MapPill>
          </View>
        )}
        <View onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}>
          {followedTelem ? (
            <Rise>
              <TrackFollowedCard telem={followedTelem} distanceM={distanceM} timeToLandingS={timeToLandingS} units={units} />
            </Rise>
          ) : (
            <TrackWaitingCard />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  pillRow: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  panel: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, gap: spacing.sm },
  recenter: { alignSelf: 'flex-end' },
  recenterLabel: { fontSize: fontSizes.sm },
});
