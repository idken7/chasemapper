import { Suspense, use, useState, type ReactNode } from 'react';

// Stands in for react-freeze 1.0.4, which react-native-screens uses to stop hidden tabs from
// rendering. That version suspends by throwing a promise. React 19 then schedules another try
// on every commit, and with two tabs hidden each one's commit sets off the other's, forever:
// the CPU pins and the app stops responding. React waits quietly on a promise given to use().
//
// Delete this folder, and its two entries in package.json, once a release has the fix:
// https://github.com/software-mansion/react-freeze/issues/44

type SuspenderProps = { freeze: boolean; children: ReactNode; frozen: Promise<never> };

function Suspender({ freeze, children, frozen }: SuspenderProps) {
  if (freeze) use(frozen);
  return children;
}

type Props = { freeze: boolean; children: ReactNode; placeholder?: ReactNode };

/** While `freeze` is set, hides `children` and skips their renders, keeping their state. */
export function Freeze({ freeze, children, placeholder = null }: Props) {
  // Never resolves: thawing is a new `freeze` prop. One per screen, so that what React
  // attaches to it is released with the screen.
  const [frozen] = useState(() => new Promise<never>(() => {}));
  return (
    <Suspense fallback={placeholder}>
      <Suspender freeze={freeze} frozen={frozen}>
        {children}
      </Suspender>
    </Suspense>
  );
}
