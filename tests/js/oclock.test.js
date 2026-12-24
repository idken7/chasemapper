const $ = require('jquery');
const { loadScript } = require('./helpers/loadScript');

beforeAll(() => {
  // oclock.js starts its page on DOM ready; only its functions are under test.
  window.$ = () => {};
  loadScript('utils.js');
  loadScript('oclock.js');
  window.$ = $;
});

describe('getActiveFox', () => {
  const sequence = {
    time_seq_enabled: true, time_seq_active: 25, time_seq_cycle: 120, time_seq_times: [0, 1000000, 1030000, 0],
  };

  test('finds the transmitter on air and its remaining time', () => {
    expect(getActiveFox(sequence, 1000000 + 125000)).toEqual({ index: 1, remaining: 20 });
    expect(getActiveFox(sequence, 1030000)).toEqual({ index: 2, remaining: 25 });
  });

  test('is null between transmissions and when disabled', () => {
    expect(getActiveFox(sequence, 1000000 + 60000)).toBeNull();
    expect(getActiveFox({ ...sequence, time_seq_enabled: false }, 1000000)).toBeNull();
  });
});

test('buildOclockRing places twelve buttons, 12 dead ahead', () => {
  document.body.innerHTML = '<fieldset id="bpSendControls"></fieldset>';
  buildOclockRing();
  const $buttons = $('.oclock-btn');
  expect($buttons).toHaveLength(12);
  expect($buttons.last().attr('data-bearing')).toBe('0');
  expect($buttons.eq(2).attr('data-bearing')).toBe('90');
});
