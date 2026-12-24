import { useEffect, useRef, useState } from 'react';
import type MapView from 'react-native-maps';
import type { EdgePadding, LatLng } from 'react-native-maps';
import type { LatLonAlt } from '../../api/types';
import { useReduceMotion } from '../../components/ui/motion';
import { calculateLookAngles } from '../../utils/lookAngles';
import { toGeoPoint, toLatLng } from '../../components/map/coordinates';

// Half the smallest span worth showing, so a lone balloon isn't zoomed to street level.
const MIN_HALF_SPAN_DEG = 0.05;

function withMinimumSpan({ latitude, longitude }: LatLng): LatLng[] {
  return [
    { latitude: latitude - MIN_HALF_SPAN_DEG, longitude: longitude - MIN_HALF_SPAN_DEG },
    { latitude: latitude + MIN_HALF_SPAN_DEG, longitude: longitude + MIN_HALF_SPAN_DEG },
  ];
}

// A stale balloon's drift can be predicted oceans away. Framing that would hide the chase.
const FRAME_RADIUS_M = 200_000;

// Added to the map's own padding. Room for a marker and its callsign label at the edge.
const FRAME_PADDING: EdgePadding = { top: 40, right: 56, bottom: 56, left: 56 };

export interface ChasePart {
  /** Identifies the part across fixes. */
  name: string;
  position: LatLonAlt;
}

type Options = {
  /** What to keep in frame, most important first. Parts far from the first are left out. */
  parts: ChasePart[];
  /** Area of the map covered by overlays, the same value the map is given. */
  mapPadding: EdgePadding;
};

/** Frames the chase as its parts appear, until the user moves the map themselves. */
export function useChaseCamera({ parts, mapPadding }: Options) {
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  const userMoved = useRef(false);
  const reduceMotion = useReduceMotion();

  const framed = parts.filter(
    ({ position }) => calculateLookAngles(toGeoPoint(parts[0].position), toGeoPoint(position)).range < FRAME_RADIUS_M
  );
  // Reframe when a part comes or goes, not on every fix.
  const frameKey = framed.map((part) => part.name).join();

  const fit = () => {
    const [subject, ...rest] = framed.map((part) => toLatLng(part.position));
    if (!subject) return;
    mapRef.current?.fitToCoordinates([...withMinimumSpan(subject), ...rest], { edgePadding: FRAME_PADDING, animated: !reduceMotion });
  };

  useEffect(() => {
    if (mapReady && !userMoved.current) fit();
  }, [mapReady, frameKey, mapPadding.top, mapPadding.bottom]);

  return {
    mapRef,
    onMapReady: () => setMapReady(true),
    onPanDrag: () => {
      userMoved.current = true;
    },
    recenter: () => {
      userMoved.current = false;
      fit();
    },
  };
}
