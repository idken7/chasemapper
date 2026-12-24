import { useEffect, useMemo, useRef } from 'react';
import type MapView from 'react-native-maps';
import type { EdgePadding } from 'react-native-maps';
import type { LatLng } from '../../utils/routeProgress';
import { ChaseMap, type MapMarkerDescriptor, type MapPolylineDescriptor } from '../map/ChaseMap';

// Tight enough to read like a normal turn-by-turn view.
const FOLLOW_DELTA = 0.008;

// Added to the map's own padding. Room for the marker at each end of the route.
const FRAME_PADDING: EdgePadding = { top: 48, right: 48, bottom: 48, left: 48 };

type Props = {
  line: LatLng[];
  car: LatLng | null;
  /** Keep the camera on the car instead of framing the whole route. */
  followCar: boolean;
  /** Area of the map covered by the banner and the summary card. */
  mapPadding: EdgePadding;
};

export function RouteMap({ line, car, followCar, mapPadding }: Props) {
  const mapRef = useRef<MapView>(null);

  useEffect(() => {
    if (followCar || line.length < 2) return;
    mapRef.current?.fitToCoordinates(line, { edgePadding: FRAME_PADDING, animated: true });
  }, [followCar, line]);

  // Without a car fix yet, the start of the route is the next best place to look.
  const center = car ?? line.at(0);
  useEffect(() => {
    if (!followCar || !center) return;
    mapRef.current?.animateToRegion({ ...center, latitudeDelta: FOLLOW_DELTA, longitudeDelta: FOLLOW_DELTA }, 450);
  }, [followCar, center]);

  const markers = useMemo<MapMarkerDescriptor[]>(
    () =>
      line.length < 2
        ? []
        : [
            { id: 'route-start', coordinate: line[0], kind: 'ownCar' },
            { id: 'route-end', coordinate: line[line.length - 1], kind: 'balloon' },
          ],
    [line]
  );
  const polylines = useMemo<MapPolylineDescriptor[]>(
    () => (line.length < 2 ? [] : [{ id: 'route-line', coordinates: line, kind: 'route' }]),
    [line]
  );

  return <ChaseMap ref={mapRef} markers={markers} polylines={polylines} mapPadding={mapPadding} />;
}
