import type { MapMarkerDescriptor, MapPolylineDescriptor } from '../../components/map/ChaseMap';
import { formatLatLon, toLatLng } from '../../components/map/coordinates';
import type { CarState, TelemetryEventCar } from '../../api/types';
import type { BalloonTrack } from '../../store/telemetryStore';
import { formatAltitude, formatSpeed, formatVerticalRate } from '../../utils/format';
import type { UnitSystem } from '../../utils/units';

function balloonMarkers(
  { telem, colour, predLanding, burst }: BalloonTrack,
  followed: boolean,
  units: UnitSystem,
  onFollow: (callsign: string) => void
): MapMarkerDescriptor[] {
  const { callsign, position, speed, vel_v } = telem;
  const list: MapMarkerDescriptor[] = [
    {
      id: `balloon-${callsign}`,
      coordinate: toLatLng(position),
      kind: 'balloon',
      label: callsign,
      followed,
      colour,
      altitudeM: position[2],
      velV: vel_v,
      onPress: () => onFollow(callsign),
      callout: {
        title: callsign,
        subtitle: [
          formatAltitude(position[2], units),
          formatSpeed(speed, units),
          formatVerticalRate(vel_v, units),
        ].join('\n'),
      },
    },
  ];
  if (predLanding) {
    list.push({
      id: `landing-${callsign}`,
      coordinate: toLatLng(predLanding),
      kind: 'landing',
      colour,
      callout: { title: 'Predicted landing', subtitle: `${callsign}\n${formatLatLon(predLanding)}` },
    });
  }
  if (burst) {
    list.push({
      id: `burst-${callsign}`,
      coordinate: toLatLng(burst),
      kind: 'burst',
      callout: { title: 'Predicted burst', subtitle: `${callsign}\n${formatAltitude(burst[2], units)}` },
    });
  }
  return list;
}

type MarkerSources = {
  balloons: Record<string, BalloonTrack>;
  followedCallsign: string | null;
  ownCar: TelemetryEventCar | null;
  primaryCar: CarState | null;
  otherCars: Record<string, TelemetryEventCar>;
  units: UnitSystem;
  onFollow: (callsign: string) => void;
};

export function buildMarkers({
  balloons,
  followedCallsign,
  ownCar,
  primaryCar,
  otherCars,
  units,
  onFollow,
}: MarkerSources): MapMarkerDescriptor[] {
  const list = Object.values(balloons).flatMap((track) =>
    balloonMarkers(track, track.telem.callsign === followedCallsign, units, onFollow)
  );

  if (ownCar) {
    list.push({
      id: 'own-car',
      coordinate: toLatLng(ownCar.position),
      kind: 'ownCar',
      headingDeg: ownCar.heading_valid ? ownCar.heading : null,
    });
  } else if (primaryCar?.lat != null && primaryCar.lon != null) {
    list.push({
      id: 'own-car',
      coordinate: { latitude: primaryCar.lat, longitude: primaryCar.lon },
      kind: 'ownCar',
      headingDeg: primaryCar.heading_valid ? primaryCar.heading : null,
    });
  }

  for (const [carId, car] of Object.entries(otherCars)) {
    list.push({
      id: `chaser-${carId}`,
      coordinate: toLatLng(car.position),
      kind: 'chaser',
      headingDeg: car.heading_valid ? car.heading : null,
    });
  }
  return list;
}

type FlightLine = Pick<MapPolylineDescriptor, 'id' | 'kind' | 'coordinates'>;

// The store replaces a track whenever it changes. Reusing the lines of the others keeps one
// balloon's packet from converting, and redrawing, thousands of points for all of them.
const linesByTrack = new WeakMap<BalloonTrack, FlightLine[]>();

function flightLines(track: BalloonTrack): FlightLine[] {
  const known = linesByTrack.get(track);
  if (known) return known;

  const { telem, path, predPath, abortPath } = track;
  const { callsign, position } = telem;
  // The predictor runs on whatever position it last had, which can lag the live
  // telemetry. Starting its lines at the marker keeps them attached to it.
  const all: FlightLine[] = [
    { id: `path-${callsign}`, kind: 'path', coordinates: path.map(toLatLng) },
    { id: `abort-${callsign}`, kind: 'abort', coordinates: [position, ...abortPath].map(toLatLng) },
    { id: `predicted-${callsign}`, kind: 'predicted', coordinates: [position, ...predPath].map(toLatLng) },
  ];
  const lines = all.filter((line) => line.coordinates.length > 1);
  linesByTrack.set(track, lines);
  return lines;
}

export function buildFlightLines(
  balloons: Record<string, BalloonTrack>,
  followedCallsign: string | null
): MapPolylineDescriptor[] {
  return Object.values(balloons).flatMap((track) => {
    const dimmed = track.telem.callsign !== followedCallsign;
    return flightLines(track).map((line) => ({ ...line, dimmed }));
  });
}
