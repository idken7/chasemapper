import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RouteStep } from '../../api/types';
import { toLatLng } from '../../components/map/coordinates';
import { MapPill } from '../../components/map/MapPill';
import { MapTopScrim } from '../../components/map/MapTopScrim';
import { useCarPosition } from '../../components/map/useCarPosition';
import { ManeuverBanner } from '../../components/route/ManeuverBanner';
import { RouteMap } from '../../components/route/RouteMap';
import { RouteNotice } from '../../components/route/RouteNotice';
import { RouteStepList } from '../../components/route/RouteStepList';
import { RouteSummary } from '../../components/route/RouteSummary';
import { routeProgress } from '../../components/route/maneuver';
import { Icon } from '../../components/ui/Icon';
import { Segmented } from '../../components/ui/Segmented';
import { BodyText } from '../../components/ui/Text';
import { useConnectionStore } from '../../store/connectionStore';
import { selectedAlternative, useRouteStore } from '../../store/routeStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTelemetryStore } from '../../store/telemetryStore';
import { stopRoute } from '../../api/stopRoute';
import { colors, fontSizes, spacing } from '../../theme/tokens';
import { formatDurationS } from '../../utils/format';
import type { LatLng } from '../../utils/routeProgress';
import { NoRoute } from './NoRoute';

export function RouteScreen() {
  const alternative = useRouteStore(selectedAlternative);
  const serverRoute = useRouteStore((s) => s.route);
  const routedCallsign = useRouteStore((s) => s.targetCallsign);
  const followedCallsign = useTelemetryStore((s) => s.followedCallsign);
  const serverTarget = useTelemetryStore((s) => s.target?.callsign);
  const firstTracked = useTelemetryStore((s) => Object.keys(s.balloons).at(0));

  // A route asked for on this phone wins over the one the server remembers for it.
  const steps = alternative?.steps ?? serverRoute?.steps;
  const distanceM = alternative?.distance_m ?? serverRoute?.distance_m;
  if (!steps?.length || distanceM == null) {
    return <NoRoute callsign={followedCallsign ?? serverTarget ?? firstTracked ?? null} />;
  }

  return (
    <ActiveRoute
      callsign={routedCallsign ?? serverTarget ?? followedCallsign ?? firstTracked ?? null}
      steps={steps}
      distanceM={distanceM}
      driveS={alternative?.duration_s ?? serverRoute?.duration_s ?? null}
      feature={alternative?.feature ?? serverRoute?.geojson ?? null}
    />
  );
}

type ActiveRouteProps = {
  callsign: string | null;
  steps: RouteStep[];
  distanceM: number;
  driveS: number | null;
  feature: GeoJSON.Feature<GeoJSON.LineString> | null;
};

function ActiveRoute({ callsign, steps, distanceM, driveS, feature }: ActiveRouteProps) {
  const insets = useSafeAreaInsets();
  const units = useSettingsStore((s) => s.units);
  const target = useTelemetryStore((s) => (s.target?.callsign === callsign ? s.target : null));
  const telem = useTelemetryStore((s) => (callsign ? s.balloons[callsign]?.telem : undefined)) ?? target?.telemetry ?? null;
  const alternatives = useRouteStore((s) => s.alternatives);
  const selectedLabel = useRouteStore((s) => s.selectedLabel);
  const selectAlternative = useRouteStore((s) => s.selectAlternative);

  const [showSteps, setShowSteps] = useState(false);
  const [followCar, setFollowCar] = useState(false);
  const [bannerBottom, setBannerBottom] = useState(0);
  const [summaryHeight, setSummaryHeight] = useState(0);

  const line = useMemo<LatLng[]>(
    () => feature?.geometry.coordinates.map(([longitude, latitude]) => ({ latitude, longitude })) ?? [],
    [feature]
  );
  const carPosition = useCarPosition();
  const car = useMemo(() => carPosition && toLatLng(carPosition), [carPosition]);
  const progress = useMemo(() => routeProgress(steps, line, car), [steps, line, car]);
  const notice = useRouteNotice();
  const cameraLabel = followCar ? 'Show full route' : 'Follow car';

  return (
    <View style={styles.screen}>
      {/* Mounted once the overlays are measured, so the first framing already clears them. */}
      {bannerBottom > 0 && summaryHeight > 0 && (
        <RouteMap
          line={line}
          car={car}
          followCar={followCar}
          mapPadding={{ top: bannerBottom, right: 0, bottom: summaryHeight + spacing.md, left: 0 }}
        />
      )}
      <MapTopScrim />

      <View
        style={[styles.overlay, { paddingTop: insets.top + spacing.sm }, showSteps && styles.overlayOpaque]}
        pointerEvents="box-none"
      >
        {notice && <RouteNotice message={notice} />}
        <ManeuverBanner
          steps={steps}
          progress={progress}
          units={units}
          stepsShown={showSteps}
          onToggleSteps={() => setShowSteps((shown) => !shown)}
        />

        {showSteps ? (
          <>
            {alternatives && alternatives.length > 1 && (
              <Segmented
                accessibilityLabel="Route preference"
                value={selectedLabel}
                options={alternatives.map(({ label, duration_s }) => ({
                  value: label,
                  label: `${label === 'fastest' ? 'Fastest' : 'Shortest'}, ${formatDurationS(duration_s)}`,
                }))}
                onChange={selectAlternative}
              />
            )}
            <RouteStepList steps={steps} progress={progress} units={units} />
          </>
        ) : (
          <View
            style={styles.mapControls}
            pointerEvents="box-none"
            onLayout={(e) => setBannerBottom(e.nativeEvent.layout.y)}
          >
            <MapPill accessibilityLabel={cameraLabel} onPress={() => setFollowCar((following) => !following)}>
              <Icon name={followCar ? 'expand' : 'follow'} color={colors.text} size={18} />
              <BodyText style={styles.cameraLabel}>{cameraLabel}</BodyText>
            </MapPill>
          </View>
        )}

        <View onLayout={(e) => setSummaryHeight(e.nativeEvent.layout.height)}>
          <RouteSummary
            callsign={callsign}
            telem={telem}
            distanceM={distanceM}
            driveS={driveS}
            landingS={target?.time_to_landing_s ?? null}
            units={units}
            onStop={stopRoute}
          />
        </View>
      </View>
    </View>
  );
}

function useRouteNotice(): string | null {
  const connection = useConnectionStore((s) => s.status);
  const routedCallsign = useRouteStore((s) => s.targetCallsign);
  const followedCallsign = useTelemetryStore((s) => s.followedCallsign);

  if (connection !== 'connected') return 'Offline. These directions may be out of date.';
  if (routedCallsign && followedCallsign && routedCallsign !== followedCallsign) {
    return `Rerouting to ${followedCallsign}. Still showing ${routedCallsign}.`;
  }
  return null;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // The map stays mounted underneath so its camera survives a look at the steps.
  overlay: { flex: 1, padding: spacing.md, gap: spacing.sm },
  overlayOpaque: { backgroundColor: colors.bg },
  mapControls: { flex: 1, alignItems: 'flex-end' },
  cameraLabel: { fontSize: fontSizes.sm },
});
