jest.mock('./client', () => ({ postRoute: jest.fn(), deleteRoute: jest.fn(() => Promise.resolve({ status: 'ok' })) }));
jest.mock('expo-location', () => ({}));
jest.mock('expo-secure-store', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));

import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { deleteRoute, postRoute } from './client';
import { ROUTE_AUTO_REFRESH_MS } from './constants';
import { stopRoute } from './stopRoute';
import type { PayloadTelem, RouteAlternative, RouteResponse } from './types';
import { useRouteAutoRefresh } from './useRouteAutoRefresh';
import { useRouteStore } from '../store/routeStore';
import { useSettingsStore } from '../store/settingsStore';
import { useTelemetryStore } from '../store/telemetryStore';

const post = jest.mocked(postRoute);
const del = jest.mocked(deleteRoute);

const alternatives = (distance_m: number) => [{ label: 'fastest', distance_m }] as RouteAlternative[];
const response = (distance_m: number) => ({ alternatives: alternatives(distance_m) }) as RouteResponse;

const telem = (callsign: string, lat: number): PayloadTelem => ({
  callsign,
  position: [lat, -83, 1000],
  vel_v: 0,
  speed: 0,
  short_time: '',
  packet_time: '',
  time_to_landing: null,
  server_time: 0,
  max_alt: 1000,
});

function Harness() {
  useRouteAutoRefresh();
  return null;
}

const advance = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

let app: ReactTestRenderer;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  post.mockReset();
  del.mockClear();
  useRouteStore.setState(useRouteStore.getInitialState(), true);
  useTelemetryStore.setState(useTelemetryStore.getInitialState(), true);
  useSettingsStore.setState({ isHydrated: true, serverUrl: 'http://server', apiKey: null, clientId: 'phone' });
  useTelemetryStore.getState().handleTelemetryEvent(telem('A', 42), 'phone');
  useTelemetryStore.getState().handleTelemetryEvent(telem('B', 43), 'phone');
  useRouteStore.getState().startRoute({
    alternatives: alternatives(1),
    selectedLabel: 'fastest',
    targetCallsign: 'A',
    startMode: 'manual',
    manualStart: { lat: 41, lon: -83 },
  });
  await act(async () => {
    app = create(createElement(Harness));
  });
});

afterEach(() => {
  act(() => app.unmount());
  jest.useRealTimers();
});

it('recomputes the active route on its cadence', async () => {
  post.mockResolvedValue(response(2));
  await advance(ROUTE_AUTO_REFRESH_MS - 1);
  expect(post).not.toHaveBeenCalled();
  await advance(1);
  expect(useRouteStore.getState().alternatives).toEqual(alternatives(2));
});

it('retargets at once when another callsign is followed', async () => {
  post.mockResolvedValue(response(3));
  act(() => useTelemetryStore.getState().setFollowedCallsign('B'));
  await advance(0);
  expect(post.mock.calls[0][2]).toMatchObject({ end_lat: 43, client_id: 'phone' });
  expect(useRouteStore.getState()).toMatchObject({ targetCallsign: 'B', alternatives: alternatives(3) });
});

it('keeps the last route and tries again after the server finds no road', async () => {
  post.mockRejectedValueOnce(new Error('no road route to that point')).mockResolvedValue(response(4));
  await advance(ROUTE_AUTO_REFRESH_MS);
  expect(useRouteStore.getState().alternatives).toEqual(alternatives(1));
  await advance(ROUTE_AUTO_REFRESH_MS);
  expect(useRouteStore.getState().alternatives).toEqual(alternatives(4));
});

it('a refresh that finishes after Stop neither revives the route nor leaves it on the server', async () => {
  let finish!: (value: RouteResponse) => void;
  post.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await advance(ROUTE_AUTO_REFRESH_MS);
  act(() => stopRoute());
  expect(del).toHaveBeenCalledTimes(1);

  await act(async () => finish(response(5)));
  expect(useRouteStore.getState().alternatives).toBeNull();
  expect(del).toHaveBeenCalledTimes(2);

  await advance(ROUTE_AUTO_REFRESH_MS * 2);
  expect(post).toHaveBeenCalledTimes(1);
});
