import { useEffect } from 'react';
import { postRoute } from './client';
import { resolveRouteStart } from './routeStart';
import { forgetServerRoute } from './stopRoute';
import { useSettingsStore } from '../store/settingsStore';
import { useRouteStore } from '../store/routeStore';
import { useTelemetryStore } from '../store/telemetryStore';
import { ROUTE_AUTO_REFRESH_MS } from './constants';

/**
 * Keeps an active route pointed at the followed callsign's predicted landing (or its
 * live position until a prediction arrives, as in StartRoutingSheet). The server
 * computes a route only when asked, so without this the drawn route goes stale.
 *
 * Following a different callsign retargets the route at once, and a failed attempt is
 * retried on the normal cadence. With no route running, following never starts one.
 */
export function useRouteAutoRefresh() {
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const clientId = useSettingsStore((s) => s.clientId);
  const isHydrated = useSettingsStore((s) => s.isHydrated);
  const routedCallsign = useRouteStore((s) => s.targetCallsign);
  const followedCallsign = useTelemetryStore((s) => s.followedCallsign);
  const wantedCallsign = routedCallsign && (followedCallsign ?? routedCallsign);

  useEffect(() => {
    if (!isHydrated || !serverUrl || !clientId || !routedCallsign || !wantedCallsign) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const refresh = async () => {
      try {
        const target = useTelemetryStore.getState().balloons[wantedCallsign];
        if (!target) return;
        const { startMode, manualStart } = useRouteStore.getState();
        const start = startMode === 'manual' ? manualStart : await resolveRouteStart(startMode ?? 'chaseCar');
        if (cancelled || !start) return;

        const end = target.predLanding ?? target.telem.position;
        const { alternatives } = await postRoute(serverUrl, apiKey, {
          start_lat: start.lat,
          start_lon: start.lon,
          end_lat: end[0],
          end_lon: end[1],
          client_id: clientId,
        });
        // Stopping or retargeting while the request was in flight cancels this effect.
        if (!cancelled) {
          useRouteStore.getState().updateAlternatives(alternatives, wantedCallsign);
        } else if (!useRouteStore.getState().targetCallsign) {
          // The server stored this route after Stop had told it to forget the last one.
          forgetServerRoute();
        }
      } catch {
        // The last-known route stays displayed until a retry succeeds.
      } finally {
        if (!cancelled) timer = setTimeout(refresh, ROUTE_AUTO_REFRESH_MS);
      }
    };

    timer = setTimeout(refresh, wantedCallsign === routedCallsign ? ROUTE_AUTO_REFRESH_MS : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isHydrated, serverUrl, apiKey, clientId, routedCallsign, wantedCallsign]);
}
