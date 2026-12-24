import { useMemo } from 'react';
import type { LatLonAlt } from '../../api/types';
import { useTelemetryStore } from '../../store/telemetryStore';

/** This phone's shared position, else the server's own GPS. */
export function useCarPosition(): LatLonAlt | null {
  const ownCar = useTelemetryStore((s) => s.ownCar);
  const primaryCar = useTelemetryStore((s) => s.primaryCar);

  return useMemo(() => {
    if (ownCar) return ownCar.position;
    if (primaryCar?.lat != null && primaryCar.lon != null) return [primaryCar.lat, primaryCar.lon, primaryCar.alt ?? 0];
    return null;
  }, [ownCar, primaryCar]);
}
