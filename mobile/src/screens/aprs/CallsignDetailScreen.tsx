import { memo } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ChaseMap, type MapMarkerDescriptor, type MapPolylineDescriptor } from '../../components/map/ChaseMap';
import { formatLatLon, toGeoPoint, toLatLng } from '../../components/map/coordinates';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListRow } from '../../components/ui/ListRow';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { Stat } from '../../components/ui/Stat';
import { emitAprsCallsignRemove, emitAprsRefreshRequest } from '../../api/socket';
import type { LatLonAlt } from '../../api/types';
import type { AprsStackParamList } from '../../navigation/types';
import { useAprsStore } from '../../store/aprsStore';
import { useBottomSheetStore } from '../../store/bottomSheetStore';
import { useConfigStore } from '../../store/configStore';
import { useConnectionStore } from '../../store/connectionStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTelemetryStore, type BalloonTrack } from '../../store/telemetryStore';
import { colors, layout, spacing } from '../../theme/tokens';
import { formatAltitude, formatDistance, formatDurationS, formatSpeed, formatVerticalRate } from '../../utils/format';
import { calculateLookAngles } from '../../utils/lookAngles';
import { formatAge } from '../../utils/telemetryAge';
import { useNow } from '../../utils/useNow';
import { FollowButton } from './FollowButton';
import { FreshnessLabel } from './FreshnessLabel';
import { useReferencePosition } from './useReferencePosition';

type Props = NativeStackScreenProps<AprsStackParamList, 'CallsignDetail'>;

const AGE_TICK_MS = 1000;
const UNKNOWN = '—';

const latLonOrUnknown = (position: LatLonAlt | null) => (position ? formatLatLon(position) : UNKNOWN);

// Memoised because the screen re-renders every second, and a path can hold thousands of points.
const TrackMap = memo(function TrackMap({ track }: { track: BalloonTrack }) {
  const { position, vel_v } = track.telem;
  const coordinate = toLatLng(position);
  const markers: MapMarkerDescriptor[] = [
    {
      id: 'balloon',
      coordinate,
      kind: 'balloon',
      colour: track.colour,
      altitudeM: position[2],
      velV: vel_v,
    },
  ];
  const polylines: MapPolylineDescriptor[] =
    track.path.length > 1 ? [{ id: 'path', coordinates: track.path.map(toLatLng), kind: 'path' }] : [];

  return (
    <View style={styles.map}>
      <ChaseMap
        initialRegion={{ ...coordinate, latitudeDelta: 0.15, longitudeDelta: 0.15 }}
        markers={markers}
        polylines={polylines}
      />
    </View>
  );
});

function Readings({ track, now }: { track: BalloonTrack; now: number }) {
  const { telem, predLanding, predictorUpdatedAt } = track;
  const units = useSettingsStore((s) => s.units);
  const target = useTelemetryStore((s) => s.target);
  const config = useConfigStore((s) => s.config);
  const openPredictionSettings = useBottomSheetStore((s) => s.openPredictionSettings);
  const referencePosition = useReferencePosition();

  const lookTo = (position: LatLonAlt | null) =>
    referencePosition && position ? calculateLookAngles(referencePosition, toGeoPoint(position)) : null;
  const look = lookTo(telem.position);
  const landingLook = lookTo(predLanding);

  // The server integrates the whole descent for its chosen target, so prefer its figure
  // and fall back to altitude over descent rate for any other falling balloon.
  const descentRate = config?.aprs_prediction_overrides?.[telem.callsign]?.pred_desc_rate ?? config?.pred_desc_rate;
  let landingInS: number | null = null;
  if (target?.callsign === telem.callsign && target.time_to_landing_s != null) landingInS = target.time_to_landing_s;
  else if (telem.vel_v < 0 && descentRate) landingInS = telem.position[2] / Math.abs(descentRate);

  return (
    <>
      <SectionHeader title="Telemetry" />
      <Card style={styles.stats}>
        <Stat style={styles.stat} label="Altitude" value={formatAltitude(telem.position[2], units)} />
        <Stat
          style={styles.stat}
          label={telem.vel_v < 0 ? 'Descent' : 'Ascent'}
          value={formatVerticalRate(telem.vel_v, units)}
        />
        <Stat
          style={styles.stat}
          label="Speed"
          value={formatSpeed(telem.speed, units)}
        />
        <Stat style={styles.stat} label="Range" value={look && formatDistance(look.range, units)} />
        <Stat style={styles.stat} label="Azimuth" value={look && `${look.azimuth.toFixed(0)}°`} />
        <Stat style={styles.stat} label="Elevation" value={look && `${look.elevation.toFixed(0)}°`} />
      </Card>
      <Card style={styles.group}>
        <ListRow label="Position" value={formatLatLon(telem.position)} />
        <ListRow label="Max altitude" value={formatAltitude(telem.max_alt, units)} last />
      </Card>

      <SectionHeader title="Landing" />
      <Card style={styles.group}>
        <ListRow label="Time to landing" value={landingInS === null ? UNKNOWN : formatDurationS(landingInS)} />
        <ListRow label="Descent countdown" value={telem.time_to_landing || UNKNOWN} />
        <ListRow label="Distance" value={landingLook ? formatDistance(landingLook.range, units) : UNKNOWN} />
        <ListRow label="Predicted landing" value={latLonOrUnknown(predLanding)} />
        <ListRow label="Predicted burst" value={latLonOrUnknown(track.burst)} />
        <ListRow label="Landing if aborted" value={latLonOrUnknown(track.abortLanding)} last />
      </Card>

      <SectionHeader title="Prediction" />
      <Card style={styles.group}>
        <ListRow
          label="Updated"
          value={predictorUpdatedAt ? `${formatAge(Math.max(0, now - predictorUpdatedAt) / 1000)} ago` : UNKNOWN}
        />
        <ListRow label="Path points" value={String(track.predPath.length)} />
        <ListRow label="Prediction settings" onPress={() => openPredictionSettings(telem.callsign)} last />
      </Card>
    </>
  );
}

export function CallsignDetailScreen({ route, navigation }: Props) {
  const { callsign } = route.params;
  const now = useNow(AGE_TICK_MS);
  const track = useTelemetryStore((s) => s.balloons[callsign]);
  const connected = useConnectionStore((s) => s.status === 'connected');
  const refreshing = useAprsStore((s) => !!s.refreshingCallsigns[callsign]) && connected;
  const startRefreshing = useAprsStore((s) => s.startRefreshing);
  const openMarkRecovered = useBottomSheetStore((s) => s.openMarkRecovered);

  const refresh = () => {
    startRefreshing(callsign);
    emitAprsRefreshRequest(callsign);
  };

  const confirmRemove = () =>
    Alert.alert(`Stop tracking ${callsign}?`, 'It will be removed for everyone on this server.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          emitAprsCallsignRemove(callsign);
          navigation.goBack();
        },
      },
    ]);

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.content}>
        {track && <TrackMap track={track} />}
        <View style={styles.summary}>
          <View style={styles.freshness}>
            <FreshnessLabel telem={track?.telem} now={now} refreshing={refreshing} />
          </View>
          <FollowButton callsign={callsign} />
        </View>
        <View style={styles.body}>
          {track ? (
            <Readings track={track} now={now} />
          ) : (
            <EmptyState
              icon="aprs"
              title="No packets yet"
              message="Position and prediction appear here after the server hears this callsign."
            />
          )}
          <View style={styles.actions}>
            <Button style={styles.action} label="Refresh" icon="refresh" onPress={refresh} busy={refreshing} disabled={!connected} />
            {track && (
              <Button style={styles.action} label="Mark recovered" variant="primary" onPress={() => openMarkRecovered(callsign)} />
            )}
          </View>
          <Button style={styles.remove} label="Remove callsign" variant="danger" onPress={confirmRemove} disabled={!connected} />
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  map: { height: 180, overflow: 'hidden', backgroundColor: colors.bg },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.md,
  },
  freshness: { flex: 1 },
  body: { paddingHorizontal: layout.screenPadding },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.lg, marginBottom: spacing.md },
  stat: { width: '33.33%', paddingRight: spacing.sm },
  group: { paddingVertical: 0 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xxl },
  action: { flex: 1 },
  remove: { marginTop: spacing.xxl },
});
