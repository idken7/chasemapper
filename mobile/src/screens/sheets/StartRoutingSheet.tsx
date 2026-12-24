import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SheetField, SheetInput } from '../../components/sheets/SheetField';
import { SheetLayout } from '../../components/sheets/SheetLayout';
import { parseNumber } from '../../components/sheets/numberInput';
import { Segmented } from '../../components/ui/Segmented';
import { useTelemetryStore } from '../../store/telemetryStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useRouteStore, type RouteStartMode } from '../../store/routeStore';
import { ApiError, postRoute } from '../../api/client';
import { resolveRouteStart } from '../../api/routeStart';
import { stopRoute } from '../../api/stopRoute';
import type { RouteAlternative } from '../../api/types';
import { spacing } from '../../theme/tokens';

type Preference = RouteAlternative['label'];

const START_POINTS: { value: RouteStartMode; label: string }[] = [
  { value: 'chaseCar', label: 'Chase car' },
  { value: 'myGps', label: 'My GPS' },
  { value: 'manual', label: 'Manual' },
];

const PREFERENCES: { value: Preference; label: string }[] = [
  { value: 'fastest', label: 'Fastest' },
  { value: 'shortest', label: 'Shortest' },
];

function failureMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return err instanceof Error ? err.message : "Couldn't calculate a route";
  // Status 0 is the client's own network, timeout or back-off failure.
  if (err.status === 0) return "Can't reach the server. Check your signal and try again.";
  if (err.status === 401) return 'The server refused the API key. Check it in Settings.';
  if (err.status === 422) return 'No road leads to the predicted landing. It may be over water.';
  if (err.status === 429) return `Too many requests. Try again in ${err.retryAfterS ?? 60} seconds.`;
  return `Couldn't calculate a route: ${err.message}`;
}

type Props = {
  targetCallsign: string;
  onDone: () => void;
};

// M12 — sheet, start routing.
export function StartRoutingSheet({ targetCallsign, onDone }: Props) {
  const target = useTelemetryStore((s) => s.balloons[targetCallsign]);
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const clientId = useSettingsStore((s) => s.clientId);
  const startRoute = useRouteStore((s) => s.startRoute);

  const [startPoint, setStartPoint] = useState<RouteStartMode>('chaseCar');
  const [preference, setPreference] = useState<Preference>('fastest');
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Closing the sheet abandons a route that is still being calculated.
  const abandoned = useRef(false);
  useEffect(() => {
    abandoned.current = false;
    return () => {
      abandoned.current = true;
    };
  }, []);

  const lat = parseNumber(manualLat, -90, 90);
  const lon = parseNumber(manualLon, -180, 180);
  const manualStart = lat !== null && lon !== null ? { lat, lon } : null;

  const handleStart = async () => {
    setSubmitted(true);
    setError(null);
    if (!target) return setError(`No position received from ${targetCallsign} yet`);
    if (!clientId) return setError('Still starting up. Try again in a moment.');

    // The fields already point out invalid coordinates.
    if (startPoint === 'manual' && !manualStart) return;

    setBusy(true);
    try {
      const start = startPoint === 'manual' ? manualStart : await resolveRouteStart(startPoint);
      if (!start || abandoned.current) return;
      // While airborne the balloon's own position is unreachable by road, so route to
      // the predicted landing and use the live position only if there is none yet.
      const end = target.predLanding ?? target.telem.position;
      const response = await postRoute(serverUrl, apiKey, {
        start_lat: start.lat,
        start_lon: start.lon,
        end_lat: end[0],
        end_lon: end[1],
        client_id: clientId,
      });
      if (abandoned.current) {
        // The server has stored this route and would restore it after an app restart.
        const { route, alternatives } = useRouteStore.getState();
        if (!route?.geojson && !alternatives) stopRoute();
        return;
      }
      startRoute({
        alternatives: response.alternatives,
        selectedLabel: preference,
        targetCallsign,
        startMode: startPoint,
        manualStart,
      });
      onDone();
    } catch (err) {
      setError(failureMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetLayout
      title="Start routing"
      subtitle={`To ${targetCallsign}, ${target?.predLanding ? 'predicted landing' : 'live balloon position'}`}
      error={error}
      action={{ label: busy ? 'Calculating route' : 'Start routing', onPress: handleStart, busy }}
    >
      <SheetField label="Start point">
        <Segmented
          accessibilityLabel="Start point"
          value={startPoint}
          options={START_POINTS}
          onChange={setStartPoint}
        />
      </SheetField>

      {startPoint === 'manual' && (
        <View style={styles.coordinates}>
          <SheetInput
            label="Latitude"
            style={styles.coordinate}
            value={manualLat}
            onChangeText={setManualLat}
            placeholder="42.2808"
            keyboardType="numbers-and-punctuation"
            error={submitted && lat === null ? 'From -90 to 90' : null}
          />
          <SheetInput
            label="Longitude"
            style={styles.coordinate}
            value={manualLon}
            onChangeText={setManualLon}
            placeholder="-83.7430"
            keyboardType="numbers-and-punctuation"
            error={submitted && lon === null ? 'From -180 to 180' : null}
          />
        </View>
      )}

      <SheetField label="Route preference">
        <Segmented
          accessibilityLabel="Route preference"
          value={preference}
          options={PREFERENCES}
          onChange={setPreference}
        />
      </SheetField>
    </SheetLayout>
  );
}

const styles = StyleSheet.create({
  coordinates: { flexDirection: 'row', gap: spacing.md },
  coordinate: { flex: 1 },
});
