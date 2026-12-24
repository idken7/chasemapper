import { forwardRef } from 'react';
import { Platform, StyleSheet } from 'react-native';
import MapView, { Polyline, type EdgePadding, type LatLng, type Region } from 'react-native-maps';
import { colors } from '../../theme/tokens';
import { darkMapStyle } from './darkMapStyle';
import { MapMarker, type MapMarkerDescriptor } from './MapMarker';

export type { MapMarkerDescriptor };

type MapPolylineKind = 'path' | 'predicted' | 'abort' | 'route';

export interface MapPolylineDescriptor {
  id: string;
  coordinates: LatLng[];
  kind: MapPolylineKind;
  // Recedes behind the followed balloon's lines.
  dimmed?: boolean;
}

// Ann Arbor, MI: home base for UM's balloon program, shown until there is something to frame.
const HOME_REGION: Region = {
  latitude: 42.2808,
  longitude: -83.743,
  latitudeDelta: 0.5,
  longitudeDelta: 0.5,
};

// Appended to a #rrggbb line colour.
const DIMMED_ALPHA = '66';

const POLYLINE_STYLE: Record<MapPolylineKind, { color: string; width: number; dash?: number[] }> = {
  path: { color: colors.trackBlue, width: 2.5 },
  predicted: { color: colors.accent, width: 2, dash: [10, 6] },
  abort: { color: colors.danger, width: 1.5, dash: [2, 6] },
  // Distinct from the (dashed, yellow) predicted flight path — this is the actual
  // road-following drive route, and sharing a color with the through-the-air
  // prediction made the two easy to mistake for each other on the same map.
  route: { color: colors.chaserOther, width: 4 },
};

interface ChaseMapProps {
  markers: MapMarkerDescriptor[];
  polylines?: MapPolylineDescriptor[];
  initialRegion?: Region;
  // Camera moves requested before this are dropped.
  onMapReady?: () => void;
  // Fires while the user drags the map, never for camera moves made in code.
  onPanDrag?: () => void;
  // Area covered by overlays. Keeps the Apple Maps logo and Legal link clear of them.
  mapPadding?: EdgePadding;
}

export const ChaseMap = forwardRef<MapView, ChaseMapProps>(function ChaseMap(
  { markers, polylines = [], initialRegion = HOME_REGION, onMapReady, onPanDrag, mapPadding },
  ref
) {
  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      initialRegion={initialRegion}
      customMapStyle={darkMapStyle}
      mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'}
      showsPointsOfInterests={false}
      userInterfaceStyle="dark"
      showsCompass={false}
      // The phone's own position, there as soon as permission is granted. The ownCar marker
      // appears only once a fix has been to the server and back.
      showsUserLocation
      showsMyLocationButton={false}
      onMapReady={onMapReady}
      onPanDrag={onPanDrag}
      mapPadding={mapPadding}
    >
      {polylines.map((line) => {
        const lineStyle = POLYLINE_STYLE[line.kind];
        return (
          <Polyline
            key={line.id}
            coordinates={line.coordinates}
            strokeColor={line.dimmed ? lineStyle.color + DIMMED_ALPHA : lineStyle.color}
            strokeWidth={lineStyle.width}
            lineDashPattern={lineStyle.dash}
          />
        );
      })}
      {markers.map((marker) => (
        <MapMarker key={marker.id} marker={marker} />
      ))}
    </MapView>
  );
});
