import { parseNumber } from './numberInput';

test.each([
  ['42.28', 42.28],
  [' -83,74 ', -83.74],
  ['', null],
  ['abc', null],
  ['181', null],
])('parses %j as %p', (text, expected) => {
  expect(parseNumber(text, -180, 180)).toBe(expected);
});
