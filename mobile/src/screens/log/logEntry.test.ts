import { normalizeLevel, splitParams } from './logEntry';

describe('normalizeLevel', () => {
  it.each([
    ['WARNING', 'warn'],
    ['ERROR', 'error'],
    ['DEBUG', 'debug'],
    ['INFO', 'info'],
    [undefined, 'info'],
  ])('buckets %s as %s', (raw, level) => {
    expect(normalizeLevel(raw)).toBe(level);
  });
});

describe('splitParams', () => {
  it('separates a run of parameters from the message', () => {
    expect(splitParams('Tawhiri params: callsign=N0CALL-11 time=now lat=42.1')).toEqual({
      text: 'Tawhiri params',
      params: 'callsign=N0CALL-11 time=now lat=42.1',
    });
  });

  it('leaves a message with a single parameter whole', () => {
    const msg = 'Rejected client_car_clear for client_id=abc from 10.0.0.2';
    expect(splitParams(msg)).toEqual({ text: msg, params: null });
  });
});
