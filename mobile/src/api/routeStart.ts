import { getDevicePosition } from '../location/devicePosition';
import type { RouteStartMode } from '../store/routeStore';
import { useTelemetryStore } from '../store/telemetryStore';

export type RouteStart = { lat: number; lon: number };

/** Where a route begins. Rejects with a message that can be shown as is. */
export async function resolveRouteStart(mode: Exclude<RouteStartMode, 'manual'>): Promise<RouteStart> {
  const { ownCar, primaryCar } = useTelemetryStore.getState();
  // ownCar is this phone's GPS, echoed back once "Share my live location" is on.
  if (mode === 'chaseCar' && ownCar) return { lat: ownCar.position[0], lon: ownCar.position[1] };
  try {
    const { latitude, longitude } = await getDevicePosition();
    return { lat: latitude, lon: longitude };
  } catch (err) {
    // primaryCar is one hardware GPS shared by everyone on the server and may be a
    // different vehicle, so it is the last resort rather than the first choice.
    if (mode === 'chaseCar' && primaryCar?.lat != null && primaryCar.lon != null) {
      return { lat: primaryCar.lat, lon: primaryCar.lon };
    }
    throw err;
  }
}
