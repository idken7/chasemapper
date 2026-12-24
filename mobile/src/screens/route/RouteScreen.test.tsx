jest.mock('../../components/route/RouteMap', () => ({ RouteMap: () => null }));
jest.mock('../../api/stopRoute', () => ({ stopRoute: jest.fn() }));
jest.mock('expo-secure-store', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import type { RouteAlternative, TargetState } from '../../api/types';
import { RouteMap } from '../../components/route/RouteMap';
import { RouteSummary } from '../../components/route/RouteSummary';
import { useRouteStore } from '../../store/routeStore';
import { useTelemetryStore } from '../../store/telemetryStore';
import { RouteScreen } from './RouteScreen';

const target = (callsign: string) =>
  ({ callsign, telemetry: { position: [42, -83, 1000], vel_v: -5 }, time_to_landing_s: 600 }) as unknown as TargetState;

let app: ReactTestRenderer;

beforeEach(async () => {
  useTelemetryStore.setState(useTelemetryStore.getInitialState(), true);
  useRouteStore.setState(useRouteStore.getInitialState(), true);
  useRouteStore.getState().startRoute({
    alternatives: [
      { label: 'fastest', distance_m: 100, duration_s: 60, steps: [{ type: 'arrive', modifier: null, name: '', distance_m: 0 }] },
    ] as unknown as RouteAlternative[],
    selectedLabel: 'fastest',
    targetCallsign: 'A',
    startMode: 'myGps',
    manualStart: null,
  });
  await act(async () => {
    app = create(<RouteScreen />);
  });
});
afterEach(() => act(() => app.unmount()));

it("shows a landing time only when it is the routed balloon's own", () => {
  const landingS = () => app.root.findByType(RouteSummary).props.landingS;
  act(() => useTelemetryStore.getState().setTarget(target('B')));
  expect(landingS()).toBeNull();
  act(() => useTelemetryStore.getState().setTarget(target('A')));
  expect(landingS()).toBe(600);
});

it('frames the route clear of the banner and the summary card', () => {
  expect(app.root.findAllByType(RouteMap)).toHaveLength(0);

  const layout = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 390, height } } });
  const measured = app.root.findAll((node) => typeof node.type === 'string' && !!node.props.onLayout);
  act(() => measured.forEach((node, i) => node.props.onLayout(i === 0 ? layout(180, 300) : layout(480, 200))));

  const { mapPadding } = app.root.findByType(RouteMap).props;
  expect(mapPadding.top).toBe(180);
  expect(mapPadding.bottom).toBeGreaterThanOrEqual(200);
});
