import { act } from 'react';
import { Animated } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Touchable } from './Touchable';

it('lets go when it is disabled mid-press, which sends no press-out, and again when re-enabled', async () => {
  // The dip runs on the native driver, which jest doesn't have, so check what it is told.
  const timing = jest.spyOn(Animated, 'timing');
  const targets = () => timing.mock.calls.splice(0).map(([, config]) => config.toValue);

  let app!: ReactTestRenderer;
  await act(async () => {
    app = create(<Touchable />);
  });
  targets();

  await act(async () => app.root.findAll((node) => !!node.props.onPressIn)[0].props.onPressIn({}));
  expect(targets()).toEqual([1]);
  await act(async () => app.update(<Touchable disabled />));
  expect(targets()).toEqual([0]);
  await act(async () => app.update(<Touchable />));
  expect(targets()).toEqual([0]);

  act(() => app.unmount());
  timing.mockRestore();
});
