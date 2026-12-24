import type { PayloadTelem } from '../../api/types';
import type { BalloonTrack } from '../../store/telemetryStore';
import { buildFlightLines, buildMarkers } from './trackMapLayers';

function track(callsign: string, overrides: Partial<BalloonTrack> = {}): BalloonTrack {
  const telem: PayloadTelem = {
    callsign,
    position: [42, -83, 1000],
    vel_v: 5,
    speed: 10,
    short_time: '',
    packet_time: '',
    time_to_landing: null,
    server_time: 0,
    max_alt: 1000,
  };
  return {
    telem,
    colour: 'blue',
    path: [telem.position],
    predPath: [],
    predLanding: null,
    burst: null,
    abortPath: [],
    abortLanding: null,
    predictorUpdatedAt: null,
    ...overrides,
  };
}

test('flight lines start at the balloon, skip empty paths and dim balloons that are not followed', () => {
  const balloons = {
    A: track('A', { predPath: [[43, -82, 0]] }),
    B: track('B', { path: [[41, -84, 0], [42, -83, 1000]] }),
  };

  expect(buildFlightLines(balloons, 'A')).toEqual([
    {
      id: 'predicted-A',
      kind: 'predicted',
      dimmed: false,
      coordinates: [
        { latitude: 42, longitude: -83 },
        { latitude: 43, longitude: -82 },
      ],
    },
    expect.objectContaining({ id: 'path-B', dimmed: true }),
  ]);
});

test('the shared hardware car is shown only without a car of our own', () => {
  const sources = {
    balloons: { A: track('A') },
    followedCallsign: 'A',
    ownCar: null,
    primaryCar: { lat: 1, lon: 2, alt: 0, speed: 0, heading: 90, heading_valid: false, last_update: null },
    otherCars: {},
    units: 'metric' as const,
    onFollow: () => {},
  };

  const markers = buildMarkers(sources);
  expect(markers.map((m) => m.id)).toEqual(['balloon-A', 'own-car']);
  expect(markers[0].followed).toBe(true);
  expect(markers[1]).toMatchObject({ coordinate: { latitude: 1, longitude: 2 }, headingDeg: null });
});
