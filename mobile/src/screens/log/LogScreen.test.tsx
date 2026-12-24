jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

import { act } from 'react';
import { FlatList } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { LogScreen } from './LogScreen';

it('does not hold the scroll position, which froze the app when the tab was left at once', async () => {
  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(<LogScreen />);
  });
  // The freeze was in native layout, which jest doesn't run, so this guards its cause.
  expect(app.root.findByType(FlatList).props.maintainVisibleContentPosition).toBeUndefined();
  act(() => app.unmount());
});
