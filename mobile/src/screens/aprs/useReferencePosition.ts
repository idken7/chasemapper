import { useMemo } from 'react';
import { toGeoPoint } from '../../components/map/coordinates';
import { useCarPosition } from '../../components/map/useCarPosition';
import { useConfigStore } from '../../store/configStore';
import type { GeoPoint } from '../../utils/lookAngles';

/** Where ranges are measured from: the chase car, else the server's home position. */
export function useReferencePosition(): GeoPoint | null {
  const car = useCarPosition();
  const defaultLat = useConfigStore((s) => s.config?.default_lat);
  const defaultLon = useConfigStore((s) => s.config?.default_lon);

  return useMemo(() => {
    if (car) return toGeoPoint(car);
    if (typeof defaultLat === 'number' && typeof defaultLon === 'number') {
      return { lat: defaultLat, lon: defaultLon, alt: 0 };
    }
    return null;
  }, [car, defaultLat, defaultLon]);
}
