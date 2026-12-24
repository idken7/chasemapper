jest.mock('../../components/sheets/SimpleSheet', () => ({
  useSheet: () => ({ requestClose: jest.fn(), setUnsaved: mockSetUnsaved, dragHandlers: {} }),
}));
jest.mock('../../api/socket', () => ({ emitAprsPredictionOverrideUpdate: jest.fn(), emitMarkRecovered: jest.fn() }));
jest.mock('../../api/client', () => ({ ...jest.requireActual('../../api/client'), postRoute: jest.fn() }));
jest.mock('../../api/stopRoute', () => ({ stopRoute: jest.fn() }));
jest.mock('../../location/devicePosition', () => ({ getDevicePosition: jest.fn() }));
jest.mock('expo-secure-store', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

const mockSetUnsaved = jest.fn();

import { act, type ReactElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { ApiError, postRoute } from '../../api/client';
import { emitAprsPredictionOverrideUpdate, emitMarkRecovered } from '../../api/socket';
import { stopRoute } from '../../api/stopRoute';
import type { PayloadTelem, RouteResponse } from '../../api/types';
import { SheetInput } from '../../components/sheets/SheetField';
import { SheetLayout } from '../../components/sheets/SheetLayout';
import { useConnectionStore } from '../../store/connectionStore';
import { useRouteStore } from '../../store/routeStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTelemetryStore } from '../../store/telemetryStore';
import { MarkRecoveredSheet } from './MarkRecoveredSheet';
import { NOT_CONNECTED } from './messages';
import { PredictionSettingsSheet } from './PredictionSettingsSheet';
import { StartRoutingSheet } from './StartRoutingSheet';

const post = jest.mocked(postRoute);
const onDone = jest.fn();
let app: ReactTestRenderer;

const open = (sheet: ReactElement) =>
  act(async () => {
    app = create(sheet);
  });
const layout = () => app.root.findByType(SheetLayout).props;
const submit = () =>
  act(async () => {
    void layout().action.onPress();
  });
const type = (label: string, text: string) =>
  act(async () => app.root.findAllByType(SheetInput).find((input) => input.props.label === label)!.props.onChangeText(text));

beforeEach(() => {
  jest.clearAllMocks();
  useConnectionStore.setState({ status: 'connected' });
  useSettingsStore.setState({ serverUrl: 'http://server', apiKey: null, clientId: 'phone' });
  useRouteStore.setState(useRouteStore.getInitialState(), true);
  useTelemetryStore.setState(useTelemetryStore.getInitialState(), true);
  useTelemetryStore.getState().handleTelemetryEvent({ callsign: 'A', position: [42, -83, 1000] } as PayloadTelem, 'phone');
});
afterEach(() => act(() => app.unmount()));

describe('start routing', () => {
  const fromManualStart = async () => {
    await open(<StartRoutingSheet targetCallsign="A" onDone={onDone} />);
    await act(async () => app.root.findByProps({ accessibilityLabel: 'Start point' }).props.onChange('manual'));
    await type('Latitude', '41');
    await type('Longitude', '-83');
  };

  it.each([
    [422, 'No road leads to the predicted landing. It may be over water.'],
    [0, "Can't reach the server. Check your signal and try again."],
  ])('explains a %i failure and can be tried again', async (status, message) => {
    post.mockRejectedValue(new ApiError(status, 'nope'));
    await fromManualStart();
    await submit();
    expect(layout()).toMatchObject({ error: message, action: { label: 'Start routing', busy: false } });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('forgets a route that arrives after the sheet was closed', async () => {
    let arrive!: (response: RouteResponse) => void;
    post.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    await fromManualStart();
    await submit();
    act(() => app.unmount());
    await act(async () => arrive({ alternatives: [] } as unknown as RouteResponse));
    expect(stopRoute).toHaveBeenCalled();
    expect(useRouteStore.getState().alternatives).toBeNull();
  });
});

describe('without a connection', () => {
  beforeEach(() => useConnectionStore.setState({ status: 'reconnecting' }));

  it('prediction settings are kept in the form instead of lost', async () => {
    await open(<PredictionSettingsSheet callsign="A" onDone={onDone} />);
    await type('Burst altitude (m)', '30000');
    await type('Descent rate (m/s)', '5');
    await submit();
    expect(layout().error).toBe(NOT_CONNECTED);
    expect(emitAprsPredictionOverrideUpdate).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('a recovery report is kept in the form instead of lost', async () => {
    await open(<MarkRecoveredSheet callsign="A" onDone={onDone} />);
    await submit();
    expect(layout().error).toBe(NOT_CONNECTED);
    expect(emitMarkRecovered).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});

it('a recovery report needs a position', async () => {
  await open(<MarkRecoveredSheet callsign="UNSEEN" onDone={onDone} />);
  await submit();
  expect(layout().error).toBe('Add a position first');
  expect(emitMarkRecovered).not.toHaveBeenCalled();
});
