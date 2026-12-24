import { useRouteStore } from './routeStore';
import type { RouteState } from '../api/types';

const route = { distance_m: 1200 } as RouteState;
const newerRoute = { distance_m: 900 } as RouteState;

const initialState = useRouteStore.getInitialState();
const store = () => useRouteStore.getState();

beforeEach(() => useRouteStore.setState(initialState, true));

describe('routeStore', () => {
  it("restores the server's copy after an app restart", () => {
    store().restoreRoute(route);
    expect(store().route).toBe(route);
  });

  it('keeps a stopped route stopped when polls still return it', () => {
    store().restoreRoute(route);
    store().clearRoute();
    store().restoreRoute(route);
    expect(store().route).toBeNull();
  });

  it('keeps a restarted route stopped too, once it is stopped again', () => {
    store().clearRoute();
    store().startRoute({ alternatives: [], selectedLabel: 'fastest', targetCallsign: 'KF6RFX-2', startMode: 'chaseCar', manualStart: null });
    store().restoreRoute(route);
    store().clearRoute();
    store().restoreRoute(route);
    expect(store().route).toBeNull();
    expect(store().targetCallsign).toBeNull();
  });

  it('ignores a route the server stored for a request the user abandoned', () => {
    store().restoreRoute({ distance_m: null } as RouteState);
    store().restoreRoute(newerRoute);
    expect(store().route?.distance_m).toBeNull();
  });

  it('drops the restored route when a new one starts', () => {
    store().restoreRoute(route);
    store().startRoute({ alternatives: [], selectedLabel: 'fastest', targetCallsign: 'KF6RFX-2', startMode: 'chaseCar', manualStart: null });
    expect(store().route).toBeNull();
  });
});
