import { Profiler, useState } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';
// The tab navigator's own freeze, so this also covers which react-freeze it ends up with.
import DelayedFreeze from 'react-native-screens/src/components/helpers/DelayedFreeze';

// With react-freeze 1.0.4, two frozen tabs made React commit them in turn without end, which
// locked up the app. See vendor/react-freeze.

type GlobalWithAct = typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let commits = 0;
let renders: Record<string, number> = {};
let update: Record<string, () => void> = {};
let app: ReactTestRenderer;

function Screen({ name }: { name: string }) {
  renders[name] = (renders[name] ?? 0) + 1;
  const [count, setCount] = useState(0);
  update[name] = () => setCount((n) => n + 1);
  return <Text testID={name}>{count}</Text>;
}

/** Re-rendered by its own update, as a navigator is. */
function Tab({ name, freeze }: { name: string; freeze: boolean }) {
  const [, setTick] = useState(0);
  update[`${name}Tab`] = () => setTick((n) => n + 1);
  return (
    <DelayedFreeze freeze={freeze}>
      <Screen name={name} />
    </DelayedFreeze>
  );
}

const Tabs = ({ open }: { open: string }) => (
  <Profiler id="tabs" onRender={() => commits++}>
    {['Track', 'Aprs', 'Log'].map((name) => (
      <Tab key={name} name={name} freeze={name !== open} />
    ))}
  </Profiler>
);

const shown = (name: string) => app.root.findByProps({ testID: name }).props.children;

// act() drives retries itself, so these run on React's real scheduler, as the app does.
beforeEach(async () => {
  (globalThis as GlobalWithAct).IS_REACT_ACT_ENVIRONMENT = false;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  commits = 0;
  renders = {};
  update = {};
  app = create(<Tabs open="Track" />);
  await wait(20);
});

afterEach(() => {
  app.unmount();
  (globalThis as GlobalWithAct).IS_REACT_ACT_ENVIRONMENT = true;
  jest.restoreAllMocks();
});

test('two hidden tabs settle instead of re-rendering each other forever', async () => {
  // React holds a retry back for 300 ms, so the loop takes a few rounds to start.
  for (let round = 0; round < 6; round++) {
    update.AprsTab();
    await wait(0);
    update.LogTab();
    await wait(100);
  }

  commits = 0;
  await wait(300);
  expect(commits).toBe(0);
});

test('a hidden tab skips its renders, then catches up with its state kept', async () => {
  app.update(<Tabs open="Log" />);
  await wait(20);
  update.Log();
  await wait(20);
  expect(shown('Log')).toBe(1);

  app.update(<Tabs open="Track" />);
  await wait(20);
  const before = renders.Log;
  update.Log();
  await wait(50);
  expect(renders.Log).toBe(before);

  app.update(<Tabs open="Log" />);
  await wait(50);
  expect(shown('Log')).toBe(2);
});
