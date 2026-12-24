import { formatAge, isLive, packetAgeS } from './telemetryAge';
import type { PayloadTelem } from '../api/types';

const NOW = Date.parse('2026-04-22T17:00:00Z');

const telem = (fields: Partial<PayloadTelem>): PayloadTelem => ({
  callsign: 'N0CALL-11',
  position: [42, -83, 1000],
  vel_v: 0,
  speed: 0,
  short_time: '',
  packet_time: '',
  time_to_landing: null,
  server_time: NOW / 1000 - 30,
  max_alt: 1000,
  ...fields,
});

describe('packetAgeS', () => {
  it('uses the packet time even when the server ingested it just now', () => {
    expect(packetAgeS(telem({ packet_time: '2026-04-22T16:00:00+00:00' }), NOW)).toBe(3600);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['unparseable', 'not a time'],
  ])('falls back to server_time when the packet time is %s', (_case, packet_time) => {
    expect(packetAgeS(telem({ packet_time }), NOW)).toBe(30);
  });

  it('never goes negative when clocks disagree', () => {
    expect(packetAgeS(telem({ packet_time: '2026-04-22T17:00:05Z' }), NOW)).toBe(0);
  });
});

it('counts a packet as live for a minute', () => {
  expect(isLive(60)).toBe(true);
  expect(isLive(61)).toBe(false);
});

describe('formatAge', () => {
  it.each([
    [59.9, '59s'],
    [60, '1m'],
    [3600, '1h'],
    [47.9 * 3600, '47h'],
    [48 * 3600, '2d'],
  ])('formats %s seconds as %s', (ageS, label) => {
    expect(formatAge(ageS)).toBe(label);
  });
});
